import {InputType2, Input2, ModalDialogType2, NavTab2, Select2, type SelectOption2, Textarea2, VtsSchemaForm2} from 'bambooo';
import {
    EntryBreakpoint,
    EntryOnError,
    type EntrySettings,
    type PlacementHint,
    type RecordCredentialRef
} from '@stefanwerfling/flowtree/schemas';
import {type CredentialEntry, type EntryParamFlow, type EntryTypeInfo, type PortParams, Right} from 'flowtree-node-schemas';
import {Credential as CredentialApi} from '../Api/Credential';
import {FormDialog} from '../Dialogs/FormDialog';
import {Session} from '../Session';
import {Html} from '../Utils/Html';
import {JsonText} from '../Utils/JsonText';
import {ConditionConfigForm} from './Config/ConditionConfigForm';
import {StartConfigForm} from './Config/StartConfigForm';
import {UserTaskConfigForm} from './Config/UserTaskConfigForm';
import type {EntryNodeData} from './EntryNodeMeta';
import {ParamList} from './ParamList';
import {ParamWidgets} from './ParamWidgets';
import {I18n} from '../I18n/I18n';

/**
 * Save handler of the entry dialog: label + entry data. Return false to keep the dialog open.
 */
export type EntryDialogSaveFn = (label: string, data: EntryNodeData) => Promise<boolean>;

/**
 * What the dialog knows about the workflow around the entry.
 */
export type EntryDialogContext = {

    /**
     * Design-time params of the entry (workflow/params of the current draft).
     */
    params?: Promise<EntryParamFlow | null>;

    /**
     * Name of an entry id.
     */
    entryName?: (id: string) => string;
};

/**
 * Parameter dialog of an entry: config form (from configSchema), settings, credential references.
 */
export class EntryDialog {

    /**
     * Credentials (loaded once per page view).
     * @protected
     */
    protected static _credentials: Promise<CredentialEntry[]> | null = null;

    /**
     * Forget the cached credential list.
     */
    public static resetCredentials(): void {
        EntryDialog._credentials = null;
    }

    /**
     * Open the dialog.
     * @param {string} entryId
     * @param {string} label
     * @param {EntryNodeData} data
     * @param {EntryTypeInfo|undefined} info
     * @param {boolean} readOnly
     * @param {EntryDialogSaveFn} onSave
     */
    public static async open(
        entryId: string,
        label: string,
        data: EntryNodeData,
        info: EntryTypeInfo | undefined,
        readOnly: boolean,
        onSave: EntryDialogSaveFn,
        context: EntryDialogContext = {}
    ): Promise<void> {
        const credentials = await EntryDialog._loadCredentials(info);
        const title = jQuery('<span/>').append(Html.icon('fa-sliders'), ' ', Html.text(label === '' ? data.type : label), ' ', Html.muted(`(${data.type})`));
        const dialog = new FormDialog({title: title, size: ModalDialogType2.xlarge, readOnly: readOnly});
        const body = dialog.getBody();

        const head = jQuery('<div class="mb-3"/>').appendTo(body);
        head.append(Html.muted(`${I18n.t('Entry id')}: `), Html.code(entryId));

        if (info === undefined) {
            head.append(jQuery('<div class="alert alert-warning mt-2"/>').text(I18n.t('The entry type "%s" is not available on this node: config and ports are not checked here.', data.type)));
        } else if (info.description !== undefined) {
            head.append(jQuery('<div class="form-text"/>').text(info.description));
        }

        const tabs = new NavTab2();
        tabs.appendTo(body);

        // parameters ---------------------------------------------------------------------------------------------
        const paramTab = tabs.addTab(I18n.t('Parameters'));
        let configForm: {getElement(): JQuery; getValue(): Record<string, unknown>;};

        const widgets = new ParamWidgets(context.params, context.entryName);

        if (data.type === UserTaskConfigForm.TYPE) {
            configForm = new UserTaskConfigForm(data.config, readOnly, widgets);
        } else if (data.type === ConditionConfigForm.TYPE) {
            configForm = new ConditionConfigForm(data.config, readOnly, widgets);
        } else if (data.type === StartConfigForm.TYPE) {
            configForm = new StartConfigForm(data.config, readOnly);
        } else {
            configForm = new VtsSchemaForm2({
                schema: info?.configSchema,
                value: data.config,
                readOnly: readOnly,
                fieldFactory: widgets.fieldFactory(info?.configHints ?? []),
                texts: {noSchema: I18n.t('This entry type has no config form, edit the config as JSON.'), noFields: I18n.t('This entry type has no parameters.')}
            });
        }

        paramTab.body.append(configForm.getElement());

        // available values (design-time params) ------------------------------------------------------------------
        if (context.params !== undefined) {
            const valuesTab = tabs.addTab(I18n.t('Available values'));

            EntryDialog._values(valuesTab.body, entryId, context);
        }

        // general / settings -------------------------------------------------------------------------------------
        const settingsTab = tabs.addTab(I18n.t('Settings'));
        const settings: EntrySettings = data.settings ?? {};
        const nameInput = new Input2({value: label, placeholder: data.type, readOnly: readOnly});
        const versionSelect = EntryDialog._versionSelect(data, info, readOnly);
        const onError = EntryDialog._enumSelect(Object.values(EntryOnError), settings.onError, I18n.t('default (stop)'), readOnly);
        const breakpoint = EntryDialog._enumSelect(Object.values(EntryBreakpoint), settings.breakpoint ?? undefined, I18n.t('none'), readOnly);
        const timeout = EntryDialog._numberInput(settings.timeout, I18n.t('ms per execution'), readOnly);
        const deadline = EntryDialog._numberInput(settings.deadline, I18n.t('unix seconds'), readOnly);
        const retryMax = EntryDialog._numberInput(settings.retry?.max, I18n.t('retries (0 = off)'), readOnly);
        const retryDelay = EntryDialog._numberInput(settings.retry?.delay, I18n.t('ms before the first retry'), readOnly);
        const retryBackoff = EntryDialog._numberInput(settings.retry?.backoff, I18n.t('factor per retry (>= 1)'), readOnly);
        const placement = new Textarea2({rows: 3, value: JsonText.format(settings.placement), readOnly: readOnly, class: 'ft-mono', placeholder: '{"mode": "prefer-local"}'});
        const entryMeta = new Textarea2({rows: 3, value: JsonText.format(data.meta), readOnly: readOnly, class: 'ft-mono'});

        const row = (labelText: string, content: JQuery, help?: string): void => {
            const group = jQuery('<div class="mb-3"/>').appendTo(settingsTab.body);
            group.append(jQuery('<label class="form-label"/>').text(labelText), content);

            if (help !== undefined) {
                group.append(jQuery('<div class="form-text"/>').text(help));
            }
        };

        row(I18n.t('Label'), nameInput.getElement());
        row(I18n.t('Handler version'), versionSelect.getElement(), I18n.t('Version of the entry handler the config is written for.'));
        row(I18n.t('On error'), onError.getElement(), I18n.t('"port": an error leaves through the error port instead of stopping the token.'));
        row(I18n.t('Timeout (ms)'), timeout.getElement());
        row(I18n.t('Deadline (unix seconds)'), deadline.getElement());
        row(I18n.t('Retry max'), retryMax.getElement());
        row(I18n.t('Retry delay (ms)'), retryDelay.getElement());
        row(I18n.t('Retry backoff'), retryBackoff.getElement());
        row(I18n.t('Breakpoint'), breakpoint.getElement());
        row(I18n.t('Placement (JSON)'), placement.getElement(), I18n.t('Router hint: mode local-only | prefer-local | least-loaded | any | pinned | label, node, labels.'));
        row(I18n.t('Entry meta (JSON)'), entryMeta.getElement());

        // credentials --------------------------------------------------------------------------------------------
        const credSelects = new Map<string, {type: string; get: () => string;}>();
        const slots = info?.credentials ?? [];

        if (slots.length > 0 || (data.credentials !== undefined && Object.keys(data.credentials).length > 0)) {
            const credTab = tabs.addTab(I18n.t('Credentials'));
            const names = new Set<string>([...slots.map((s): string => s.name), ...Object.keys(data.credentials ?? {})]);

            for (const name of names) {
                const slot = slots.find((s): boolean => s.name === name);
                const type = slot?.type ?? data.credentials?.[name]?.type ?? '';
                const current = data.credentials?.[name]?.id ?? '';
                const group = jQuery('<div class="mb-3"/>').appendTo(credTab.body);
                const labelEl = jQuery('<label class="form-label"/>').text(`${name} (${type})`).appendTo(group);

                if (slot?.required === true) {
                    labelEl.append(jQuery('<span class="text-danger"/>').text(' *'));
                }

                if (credentials === null) {
                    const input = new Input2({value: current, placeholder: I18n.t('credential id'), readOnly: readOnly});
                    group.append(input.getElement());
                    credSelects.set(name, {type: type, get: (): string => input.getValue().trim()});
                } else {
                    const select = EntryDialog._credentialSelect(credentials, type, current, readOnly);
                    group.append(select.getElement());
                    credSelects.set(name, {type: type, get: (): string => select.getSelectedValue()});
                }

                if (slot === undefined) {
                    group.append(jQuery('<div class="form-text text-warning"/>').text(I18n.t('This slot is not declared by the entry type.')));
                }
            }
        }

        dialog.setOnSave(async(): Promise<boolean> => {
            const result: EntryNodeData = {
                ...structuredClone(data),
                typeVersion: Number(versionSelect.getSelectedValue()),
                config: configForm.getValue()
            };

            const newSettings: EntrySettings = {...structuredClone(settings)};
            EntryDialog._setOrDelete(newSettings, 'onError', onError.getSelectedValue() === '' ? undefined : onError.getSelectedValue() as EntryOnError);
            EntryDialog._setOrDelete(newSettings, 'breakpoint', breakpoint.getSelectedValue() === '' ? undefined : breakpoint.getSelectedValue() as EntryBreakpoint);
            EntryDialog._setOrDelete(newSettings, 'timeout', EntryDialog._readNumber(timeout, I18n.t('timeout')));
            EntryDialog._setOrDelete(newSettings, 'deadline', EntryDialog._readNumber(deadline, I18n.t('deadline')));

            const max = EntryDialog._readNumber(retryMax, I18n.t('retry max'));
            const delay = EntryDialog._readNumber(retryDelay, I18n.t('retry delay'));
            const backoff = EntryDialog._readNumber(retryBackoff, I18n.t('retry backoff'));

            if (max === undefined && delay === undefined && backoff === undefined) {
                delete newSettings.retry;
            } else {
                newSettings.retry = {max: max ?? 0, delay: delay ?? 0};

                if (backoff !== undefined) {
                    newSettings.retry.backoff = backoff;
                }
            }

            const placementText = placement.getValue().trim();
            EntryDialog._setOrDelete(newSettings, 'placement', placementText === '' ? undefined : JsonText.parseObject(placementText, I18n.t('placement')) as PlacementHint);

            if (Object.keys(newSettings).length > 0) {
                result.settings = newSettings;
            } else {
                delete result.settings;
            }

            const metaText = entryMeta.getValue().trim();

            if (metaText === '') {
                delete result.meta;
            } else {
                result.meta = JsonText.parseObject(metaText, I18n.t('entry meta'));
            }

            const refs: RecordCredentialRef = {};

            for (const [name, sel] of credSelects) {
                const id = sel.get();

                if (id !== '') {
                    refs[name] = {id: id, type: sel.type};
                }
            }

            if (Object.keys(refs).length > 0) {
                result.credentials = refs;
            } else {
                delete result.credentials;
            }

            return onSave(nameInput.getValue().trim(), result);
        });

        dialog.open();
    }

    /**
     * Fill the values tab: params arriving at the entry and params it adds (per port when they differ).
     * @param {JQuery} body
     * @param {string} entryId
     * @param {EntryDialogContext} context
     * @protected
     */
    protected static _values(body: JQuery, entryId: string, context: EntryDialogContext): void {
        const loading = jQuery('<div class="text-body-secondary py-3"/>')
        .append(jQuery('<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"/>'), document.createTextNode(I18n.t('Loading…')))
        .appendTo(body);
        const section = (title: string, hint: string): JQuery => {
            const box = jQuery('<section class="mb-4"/>').appendTo(body);

            jQuery('<h6 class="mb-1"/>').text(title).appendTo(box);
            jQuery('<div class="form-text mt-0 mb-2"/>').text(hint).appendTo(box);

            return box;
        };

        context.params?.then((flow: EntryParamFlow | null): void => {
            loading.remove();

            if (flow === null) {
                jQuery('<div class="text-body-secondary"/>').text(I18n.t('No values known here.')).appendTo(body);
                return;
            }

            section(I18n.t('Arriving here'), I18n.t('Values the process carries when it reaches this entry. Click one to copy its placeholder, e.g. for a text field.'))
            .append(new ParamList({params: flow.input, entryName: context.entryName, empty: I18n.t('Nothing arrives here yet: connect the entry or add a start form.')}).getElement());

            const added = flow.outputs
            .map((p: PortParams): PortParams => ({port: p.port, params: p.params.filter((s): boolean => s.source === entryId)}))
            .filter((p: PortParams): boolean => p.params.length > 0);

            if (added.length === 0) {
                return;
            }

            const box = section(I18n.t('Added by this entry'), I18n.t('Values this entry passes on to the next entries.'));
            const same = added.every((p: PortParams): boolean => JSON.stringify(p.params) === JSON.stringify(added[0].params));

            for (const port of same ? [added[0]] : added) {
                if (!same) {
                    jQuery('<div class="small fw-semibold mt-2 mb-1"/>').text(I18n.t('Output %s', port.port)).appendTo(box);
                }

                box.append(new ParamList({params: port.params, entryName: context.entryName}).getElement());
            }
        }).catch((e: unknown): void => {
            console.error(e);
            loading.text(I18n.t('The values could not be loaded.'));
        });
    }

    /**
     * Credentials when the user may read them, else null (id input).
     * @param {EntryTypeInfo|undefined} info
     * @returns {Promise<CredentialEntry[]|null>}
     * @protected
     */
    protected static async _loadCredentials(info: EntryTypeInfo | undefined): Promise<CredentialEntry[] | null> {
        if (!Session.hasRight(Right.credential_read) || (info !== undefined && info.credentials.length === 0)) {
            return null;
        }

        EntryDialog._credentials ??= CredentialApi.list();

        try {
            return await EntryDialog._credentials;
        } catch (e) {
            console.error(e);
            EntryDialog._credentials = null;

            return null;
        }
    }

    /**
     * Credential select (filtered by type).
     * @param {CredentialEntry[]} list
     * @param {string} type
     * @param {string} current
     * @param {boolean} readOnly
     * @returns {Select2}
     * @protected
     */
    protected static _credentialSelect(list: CredentialEntry[], type: string, current: string, readOnly: boolean): Select2 {
        const options: SelectOption2[] = [{key: '', value: `- ${I18n.t('none')} -`}];

        for (const cred of list) {
            if (type === '' || cred.type === type) {
                options.push({key: cred.id, value: `${cred.name} (${cred.id})`});
            }
        }

        if (current !== '' && !options.some((o): boolean => o.key === current)) {
            options.push({key: current, value: `${current} (${I18n.t('missing or other type')})`});
        }

        const select = new Select2({values: options, readOnly: readOnly});
        select.setSelectedValue(current);

        return select;
    }

    /**
     * Handler version select.
     * @param {EntryNodeData} data
     * @param {EntryTypeInfo|undefined} info
     * @param {boolean} readOnly
     * @returns {Select2}
     * @protected
     */
    protected static _versionSelect(data: EntryNodeData, info: EntryTypeInfo | undefined, readOnly: boolean): Select2 {
        const versions = new Set<number>([...info?.versions ?? [], data.typeVersion]);
        const options = [...versions].sort((a, b): number => a - b).map((v: number): SelectOption2 => ({
            key: `${v}`,
            value: v === info?.version ? `${v} (${I18n.t('latest')})` : `${v}`
        }));
        const select = new Select2({values: options, readOnly: readOnly});
        select.setSelectedValue(`${data.typeVersion}`);

        return select;
    }

    /**
     * Select of enum values with an empty choice.
     * @param {string[]} values
     * @param {string|undefined} current
     * @param {string} emptyLabel
     * @param {boolean} readOnly
     * @returns {Select2}
     * @protected
     */
    protected static _enumSelect(values: string[], current: string | undefined, emptyLabel: string, readOnly: boolean): Select2 {
        const select = new Select2({
            values: [{key: '', value: emptyLabel}, ...values.map((v: string): SelectOption2 => ({key: v, value: v}))],
            readOnly: readOnly
        });

        select.setSelectedValue(current ?? '');

        return select;
    }

    /**
     * Number input.
     * @param {number|undefined|null} value
     * @param {string} placeholder
     * @param {boolean} readOnly
     * @returns {Input2}
     * @protected
     */
    protected static _numberInput(value: number | undefined | null, placeholder: string, readOnly: boolean): Input2 {
        return new Input2({
            type: InputType2.number,
            value: value === undefined || value === null ? '' : `${value}`,
            placeholder: placeholder,
            readOnly: readOnly
        });
    }

    /**
     * Read a number input (empty: undefined).
     * @param {Input2} input
     * @param {string} field
     * @returns {number|undefined}
     * @protected
     */
    protected static _readNumber(input: Input2, field: string): number | undefined {
        const text = input.getValue().trim();

        if (text === '') {
            return undefined;
        }

        const num = Number(text);

        if (Number.isNaN(num)) {
            throw new Error(I18n.t('%s: "%s" is not a number', field, text));
        }

        return num;
    }

    /**
     * Set a key or delete it for undefined.
     * @param {EntrySettings} target
     * @param {K} key
     * @param {EntrySettings[K]|undefined} value
     * @protected
     */
    protected static _setOrDelete<K extends keyof EntrySettings>(target: EntrySettings, key: K, value: EntrySettings[K] | undefined): void {
        if (value === undefined) {
            delete target[key];
        } else {
            target[key] = value;
        }
    }

}