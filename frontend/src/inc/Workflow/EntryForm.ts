import {
    DurationInput2,
    Input2,
    InputType2,
    KeyValueInput2,
    MarkdownText2,
    NavTab2,
    Select2,
    type SelectOption2,
    Textarea2,
    ValueTable2,
    VtsSchemaForm2
} from 'bambooo';
import {
    type ConfigFieldHint,
    EntryBreakpoint,
    EntryOnError,
    type EntrySettings,
    type PlacementHint,
    PlacementMode,
    type RecordCredentialRef
} from '@stefanwerfling/flowtree/schemas';
import {type CredentialEntry, type EntryParamFlow, type EntrySample, type EntryTypeInfo, type PortInfo, type PortParams, Right} from 'flowtree-node-schemas';
import {Credential as CredentialApi} from '../Api/Credential';
import {I18n} from '../I18n/I18n';
import {Session} from '../Session';
import {Html} from '../Utils/Html';
import {Toast} from '../Utils/Toast';
import {JsonText} from '../Utils/JsonText';
import {ConditionConfigForm} from './Config/ConditionConfigForm';
import {CodeConfigForm} from './Config/CodeConfigForm';
import {FilterConfigForm} from './Config/FilterConfigForm';
import {NotifyConfigForm} from './Config/NotifyConfigForm';
import {ScheduleConfigForm} from './Config/ScheduleConfigForm';
import {SortConfigForm} from './Config/SortConfigForm';
import {StartConfigForm} from './Config/StartConfigForm';
import {SubWorkflowConfigForm} from './Config/SubWorkflowConfigForm';
import {SwitchConfigForm} from './Config/SwitchConfigForm';
import {TriggerFilterSection} from './Config/TriggerFilterSection';
import {UserTaskConfigForm} from './Config/UserTaskConfigForm';
import type {EntryNodeData} from './EntryNodeMeta';
import {EnumLabels} from './EnumLabels';
import {ParamList} from './ParamList';
import {ParamWidgets} from './ParamWidgets';
import {TriggerInfo} from './TriggerInfo';

/**
 * What the form knows about the workflow around the entry.
 */
export type EntryFormContext = {

    /**
     * Design-time params of the entry (workflow/params of the current draft).
     */
    params?: Promise<EntryParamFlow | null>;

    /**
     * Name of an entry id.
     */
    entryName?: (id: string) => string;

    /**
     * Values of the entry in the latest run with run data (U7: shown in the value pickers and the values tab).
     */
    sample?: Promise<EntrySample | null>;

    /**
     * Open a process (link of the sample).
     */
    openProcess?: (id: string) => void;

    /**
     * Id of the workflow (webhook URL).
     */
    workflowId?: string;

    /**
     * Links to related entries or workflows (Jump → Anchor, Anchor ← Jumps, SubWorkflow → child), shown in the head.
     */
    related?: EntryRelatedLink[];
};

/**
 * Link to a related entry or workflow.
 */
export type EntryRelatedLink = {

    /**
     * Shown text.
     */
    label: string;

    /**
     * Font Awesome icon class (fa-...).
     */
    icon: string;

    /**
     * Follow the link.
     */
    open: () => void | Promise<void>;
};

/**
 * Result of the form: label and entry data.
 */
export type EntryFormResult = {
    label: string;
    data: EntryNodeData;
};

/**
 * EntryForm - the editor of one entry (U4 of flowtree docs/ui-roadmap.md), shown in the inspector panel of the
 * workflow editor or in a dialog: tabs Parameters (config form with labels and value pickers), Values (latest test run, available values),
 * General (label, note, on error, timeout, retry), Advanced (version, breakpoint, deadline, placement, meta),
 * Credentials and Docs of the entry type.
 */
export class EntryForm {

    /**
     * Credentials (loaded once per page view).
     * @protected
     */
    protected static _credentials: Promise<CredentialEntry[]> | null = null;

    /**
     * Root element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Read the result.
     * @protected
     */
    protected _read: () => EntryFormResult;

    /**
     * Constructor (use create(): it loads the credentials first).
     * @param {string} entryId
     * @param {string} label
     * @param {EntryNodeData} data
     * @param {EntryTypeInfo|undefined} info
     * @param {boolean} readOnly
     * @param {EntryFormContext} context
     * @param {CredentialEntry[]|null} credentials
     * @protected
     */
    protected constructor(
        entryId: string,
        label: string,
        data: EntryNodeData,
        info: EntryTypeInfo | undefined,
        readOnly: boolean,
        context: EntryFormContext,
        credentials: CredentialEntry[] | null
    ) {
        this._element = jQuery('<div class="ft-entry-form"/>');

        const head = jQuery('<div class="mb-2 small"/>').appendTo(this._element);

        head.append(Html.muted(`${I18n.t('Entry id')}: `), Html.code(entryId));

        for (const link of context.related ?? []) {
            jQuery('<button type="button" class="btn btn-link btn-sm p-0 ms-3 align-baseline"/>')
            .append(jQuery('<i class="fa-solid me-1" aria-hidden="true"/>').addClass(link.icon), document.createTextNode(link.label))
            .on('click', (): void => {
                Promise.resolve(link.open()).catch((e: unknown): void => Toast.error(e));
            })
            .appendTo(head);
        }

        if (info === undefined) {
            head.append(jQuery('<div class="alert alert-warning mt-2"/>').text(I18n.t('The entry type "%s" is not available on this node: config and ports are not checked here.', data.type)));
        } else if (info.description !== undefined) {
            head.append(jQuery('<div class="form-text"/>').text(info.description));
        }

        const tabs = new NavTab2();

        tabs.appendTo(this._element);

        // parameters ---------------------------------------------------------------------------------------------
        const paramTab = tabs.addTab(I18n.t('Parameters'));
        const widgets = new ParamWidgets(context.params, context.entryName, context.sample?.then((s: EntrySample | null): Record<string, unknown> | null => s?.params ?? null));
        const hints = info?.configHints ?? [];
        // triggers: the filter gets its own section below the form of the type
        const filtered = TriggerFilterSection.TYPES.includes(data.type);
        const {config: baseConfig, schema: baseSchema} = filtered ? TriggerFilterSection.strip(data.config, info?.configSchema) : {config: data.config, schema: info?.configSchema};
        let configForm: {getElement(): JQuery; getValue(): Record<string, unknown>;};

        if (data.type === UserTaskConfigForm.TYPE) {
            configForm = new UserTaskConfigForm(baseConfig, readOnly, widgets);
        } else if (data.type === ConditionConfigForm.TYPE) {
            configForm = new ConditionConfigForm(baseConfig, readOnly, widgets);
        } else if (data.type === SwitchConfigForm.TYPE) {
            configForm = new SwitchConfigForm(baseConfig, readOnly, widgets);
        } else if (data.type === FilterConfigForm.TYPE) {
            configForm = new FilterConfigForm(baseConfig, readOnly, widgets);
        } else if (data.type === CodeConfigForm.TYPE) {
            configForm = new CodeConfigForm(baseConfig, readOnly, widgets);
        } else if (data.type === NotifyConfigForm.TYPE) {
            configForm = new NotifyConfigForm(baseConfig, readOnly, widgets);
        } else if (data.type === SortConfigForm.TYPE) {
            configForm = new SortConfigForm(baseConfig, readOnly, widgets);
        } else if (data.type === ScheduleConfigForm.TYPE) {
            configForm = new ScheduleConfigForm(baseConfig, readOnly, widgets);
        } else if (data.type === SubWorkflowConfigForm.TYPE) {
            configForm = new SubWorkflowConfigForm(baseConfig, readOnly);
        } else if (data.type === StartConfigForm.TYPE) {
            configForm = new StartConfigForm(baseConfig, readOnly);
        } else {
            configForm = new VtsSchemaForm2({
                schema: baseSchema,
                value: baseConfig,
                readOnly: readOnly,
                fieldFactory: widgets.fieldFactory(hints),
                labelFn: EntryForm.labelFn(hints),
                valueLabelFn: EnumLabels.fn(),
                texts: {noSchema: I18n.t('This entry type has no config form, edit the config as JSON.'), noFields: I18n.t('This entry type has no parameters.')}
            });
        }

        if (filtered) {
            const own = configForm;
            // the filter sees what the trigger starts with: the params leaving it, not the (empty) input
            const startParams = context.params?.then((flow: EntryParamFlow | null): EntryParamFlow | null => flow === null ? null : {...flow, input: flow.outputs[0]?.params ?? []});
            const section = new TriggerFilterSection(data.config[TriggerFilterSection.KEY], readOnly, new ParamWidgets(startParams, context.entryName));
            const box = jQuery('<div/>').append(own.getElement(), section.getElement());

            configForm = {
                getElement: (): JQuery => box,
                getValue: (): Record<string, unknown> => {
                    const value = own.getValue();
                    const filter = section.read();

                    return filter === undefined ? value : {...value, [TriggerFilterSection.KEY]: filter};
                }
            };
        }

        paramTab.body.append(configForm.getElement());

        if (TriggerInfo.TYPES.includes(data.type)) {
            const trigger = new TriggerInfo(data.type, context.workflowId, (): Record<string, unknown> => configForm.getValue());

            configForm.getElement().on('input change', (): void => trigger.changed());
            configForm.getElement().on('click', 'button', (): void => trigger.changed());
            paramTab.body.append(trigger.getElement());
        }

        // available values ---------------------------------------------------------------------------------------
        if (context.params !== undefined) {
            EntryForm._values(tabs.addTab(I18n.t('Values')).body, entryId, context);
        }

        // general ------------------------------------------------------------------------------------------------
        const settings: EntrySettings = data.settings ?? {};
        const general = tabs.addTab(I18n.t('General')).body;
        const nameInput = new Input2({value: label, placeholder: data.type, readOnly: readOnly});
        const note = new Textarea2({rows: 3, value: data.ui?.note ?? '', readOnly: readOnly, placeholder: I18n.t('Shown when the pointer rests on the entry')});
        const onError = EntryForm._select([
            {key: '', value: I18n.t('stop the token (default)')},
            {key: EntryOnError.port, value: I18n.t('continue on the "error" port')}
        ], settings.onError === EntryOnError.stop ? '' : settings.onError ?? '', readOnly);
        const timeout = new DurationInput2({value: settings.timeout ?? null, base: 'ms', readOnly: readOnly, placeholder: I18n.t('no limit')});
        const retryMax = EntryForm._numberInput(settings.retry?.max, I18n.t('0 = no retry'), readOnly);
        const retryDelay = new DurationInput2({value: settings.retry?.delay ?? null, base: 'ms', readOnly: readOnly});
        const retryBackoff = EntryForm._numberInput(settings.retry?.backoff, I18n.t('1 = same delay every time'), readOnly);

        EntryForm._row(general, I18n.t('Label'), nameInput.getElement(), I18n.t('Name of the entry in the graph, the lists and the run log.'));
        EntryForm._row(general, I18n.t('Note'), note.getElement(), I18n.t('For the authors of the workflow: the entry shows a marker, the note appears on hover.'));
        EntryForm._row(general, I18n.t('On error'), onError.getElement(), I18n.t('With the "error" port the process goes on there; the error is in the params as error.message.'));
        EntryForm._row(general, I18n.t('Time limit'), timeout.getElement(), I18n.t('Longest time one execution may take; then it fails.'));

        const retryBox = jQuery('<div class="row g-2"/>');

        EntryForm._col(retryBox, I18n.t('Retries'), retryMax.getElement());
        EntryForm._col(retryBox, I18n.t('First wait'), retryDelay.getElement());
        EntryForm._col(retryBox, I18n.t('Wait factor'), retryBackoff.getElement());
        EntryForm._row(general, I18n.t('Retry on error'), retryBox, I18n.t('The waits grow by the factor: first wait, first wait × factor, and so on.'));

        // advanced -----------------------------------------------------------------------------------------------
        const advanced = tabs.addTab(I18n.t('Advanced')).body;
        const versionSelect = EntryForm._versionSelect(data, info, readOnly);
        const breakpoint = EntryForm._select([
            {key: '', value: I18n.t('none')},
            {key: EntryBreakpoint.before, value: I18n.t('stop before the entry')},
            {key: EntryBreakpoint.after, value: I18n.t('stop after the entry')}
        ], settings.breakpoint ?? '', readOnly);
        const deadline = ParamWidgets.dateTime(settings.deadline === undefined ? undefined : settings.deadline * 1000, readOnly);
        const placement = EntryForm._placement(settings.placement, readOnly);
        const entryMeta = new Textarea2({rows: 3, value: JsonText.format(data.meta), readOnly: readOnly, class: 'ft-mono'});

        EntryForm._row(advanced, I18n.t('Handler version'), versionSelect.getElement(), I18n.t('Version of the entry handler the config is written for.'));
        EntryForm._row(advanced, I18n.t('Breakpoint'), breakpoint.getElement(), I18n.t('Debugging: the process pauses here until it is resumed.'));
        EntryForm._row(advanced, I18n.t('Deadline'), deadline, I18n.t('After this time the entry does not run but leaves on the "timeout" port (format 1).'));
        EntryForm._row(advanced, I18n.t('Run on'), placement.element, I18n.t('Which node of the cluster runs this entry.'));
        EntryForm._row(advanced, I18n.t('Entry meta (JSON)'), entryMeta.getElement(), I18n.t('Free data for plugins and tools.'));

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
                    const select = EntryForm._credentialSelect(credentials, type, current, readOnly);

                    group.append(select.getElement());
                    credSelects.set(name, {type: type, get: (): string => select.getSelectedValue()});
                }

                if (slot === undefined) {
                    group.append(jQuery('<div class="form-text text-warning"/>').text(I18n.t('This slot is not declared by the entry type.')));
                }
            }
        }

        // docs ---------------------------------------------------------------------------------------------------
        if (info !== undefined) {
            EntryForm._docs(tabs.addTab(I18n.t('Docs')).body, info);
        }

        this._read = (): EntryFormResult => {
            const result: EntryNodeData = {
                ...structuredClone(data),
                typeVersion: Number(versionSelect.getSelectedValue()),
                config: configForm.getValue()
            };
            const newSettings: EntrySettings = {...structuredClone(settings)};

            EntryForm._setOrDelete(newSettings, 'onError', onError.getSelectedValue() === '' ? undefined : onError.getSelectedValue() as EntryOnError);
            EntryForm._setOrDelete(newSettings, 'breakpoint', breakpoint.getSelectedValue() === '' ? undefined : breakpoint.getSelectedValue() as EntryBreakpoint);
            EntryForm._setOrDelete(newSettings, 'timeout', timeout.getValue());

            const deadlineMs = ParamWidgets.readDateTime(deadline);

            EntryForm._setOrDelete(newSettings, 'deadline', deadlineMs === undefined ? undefined : Math.round(deadlineMs / 1000));

            const max = EntryForm._readNumber(retryMax, I18n.t('Retries'));
            const delay = retryDelay.getValue();
            const backoff = EntryForm._readNumber(retryBackoff, I18n.t('Wait factor'));

            if (max === undefined && delay === undefined && backoff === undefined) {
                delete newSettings.retry;
            } else {
                newSettings.retry = {max: max ?? 0, delay: delay ?? 0};

                if (backoff !== undefined) {
                    newSettings.retry.backoff = backoff;
                }
            }

            EntryForm._setOrDelete(newSettings, 'placement', placement.read());

            if (Object.keys(newSettings).length > 0) {
                result.settings = newSettings;
            } else {
                delete result.settings;
            }

            const ui = {...structuredClone(data.ui ?? {})};
            const noteText = note.getValue().trim();

            if (noteText === '') {
                delete ui.note;
            } else {
                ui.note = noteText;
            }

            if (Object.keys(ui).length > 0) {
                result.ui = ui;
            } else {
                delete result.ui;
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

            return {label: nameInput.getValue().trim(), data: result};
        };
    }

    /**
     * Create the form (loads the credentials when the entry type has slots).
     * @param {string} entryId
     * @param {string} label
     * @param {EntryNodeData} data
     * @param {EntryTypeInfo|undefined} info
     * @param {boolean} readOnly
     * @param {EntryFormContext} context
     * @returns {Promise<EntryForm>}
     */
    public static async create(entryId: string, label: string, data: EntryNodeData, info: EntryTypeInfo | undefined, readOnly: boolean, context: EntryFormContext = {}): Promise<EntryForm> {
        return new EntryForm(entryId, label, data, info, readOnly, context, await EntryForm._loadCredentials(info));
    }

    /**
     * Forget the cached credential list.
     */
    public static resetCredentials(): void {
        EntryForm._credentials = null;
    }

    /**
     * Readable labels of config fields from the hints of the entry type (texts of the server, translated when known).
     * @param {readonly ConfigFieldHint[]} hints
     * @returns {(path: string, key: string) => string|null}
     */
    public static labelFn(hints: readonly ConfigFieldHint[]): (path: string, key: string) => string | null {
        const labels = new Map<string, string>();

        for (const hint of hints) {
            if (hint.label !== undefined && hint.label !== '') {
                labels.set(hint.path, hint.label);
            }
        }

        return (path: string): string | null => {
            const text = labels.get(path);

            return text === undefined ? null : I18n.server(text);
        };
    }

    /**
     * Root element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Label and entry data (throws on invalid input).
     * @returns {EntryFormResult}
     */
    public read(): EntryFormResult {
        return this._read();
    }

    /**
     * Fill the docs tab: docs text, ports, plugin.
     * @param {JQuery} body
     * @param {EntryTypeInfo} info
     * @protected
     */
    protected static _docs(body: JQuery, info: EntryTypeInfo): void {
        if (info.docs === undefined || info.docs === '') {
            jQuery('<p class="text-body-secondary"/>').text(I18n.t('No documentation for this entry type.')).appendTo(body);
        } else {
            body.append(new MarkdownText2({text: info.docs}).getElement());
        }

        const ports = (title: string, list: PortInfo[]): void => {
            if (list.length === 0) {
                return;
            }

            const line = jQuery('<div class="small mb-1"/>').append(jQuery('<span class="text-body-secondary me-2"/>').text(title)).appendTo(body);

            for (const port of list) {
                line.append(jQuery('<span class="badge text-bg-light border me-1"/>').text(port.label ?? port.name));
            }
        };

        jQuery('<hr/>').appendTo(body);
        ports(I18n.t('Inputs'), info.inputs);
        ports(I18n.t('Outputs'), info.outputs);

        const meta = jQuery('<div class="small text-body-secondary mt-2"/>').appendTo(body);

        meta.text(`${info.type} · ${I18n.t('version %s', info.version)}${info.plugin === undefined ? '' : ` · ${I18n.t('plugin %s', info.plugin)}`}`);
    }

    /**
     * Fill the values tab: input and output of the latest test run, params arriving at the entry and params it adds
     * (per port when they differ).
     * @param {JQuery} body
     * @param {string} entryId
     * @param {EntryFormContext} context
     * @protected
     */
    protected static _values(body: JQuery, entryId: string, context: EntryFormContext): void {
        const loading = jQuery('<div class="text-body-secondary py-3"/>')
        .append(jQuery('<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"/>'), document.createTextNode(I18n.t('Loading…')))
        .appendTo(body);

        // the test run first, the design-time values below
        const sampleBox = jQuery('<div/>');
        const designBox = jQuery('<div/>');
        const section = (title: string, hint: string): JQuery => {
            const box = jQuery('<section class="mb-4"/>').appendTo(designBox);

            jQuery('<h6 class="mb-1"/>').text(title).appendTo(box);
            jQuery('<div class="form-text mt-0 mb-2"/>').text(hint).appendTo(box);

            return box;
        };

        context.sample?.then((sample: EntrySample | null): void => {
            if (sample !== null) {
                sampleBox.append(EntryForm._sample(sample, context.openProcess));
            }
        }).catch((e: unknown): void => {
            console.error(e);
        });

        context.params?.then((flow: EntryParamFlow | null): void => {
            loading.remove();
            body.append(sampleBox, designBox);

            if (flow === null) {
                jQuery('<div class="text-body-secondary"/>').text(I18n.t('No values known here.')).appendTo(designBox);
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
            body.append(sampleBox);
        });
    }

    /**
     * Top-level keys an entry added, changed or removed.
     * @param {Record<string, unknown>} input
     * @param {Record<string, unknown>} output
     * @returns {{added: string[]; changed: string[]; removed: string[]}}
     */
    public static changes(input: Record<string, unknown>, output: Record<string, unknown>): {added: string[]; changed: string[]; removed: string[];} {
        const added: string[] = [];
        const changed: string[] = [];

        for (const [key, value] of Object.entries(output)) {
            if (!(key in input)) {
                added.push(key);
            } else if (JSON.stringify(value) !== JSON.stringify(input[key])) {
                changed.push(key);
            }
        }

        return {added: added, changed: changed, removed: Object.keys(input).filter((key: string): boolean => !(key in output))};
    }

    /**
     * Latest test run: when, the ports taken, what changed, input and output side by side.
     * @param {EntrySample} sample
     * @param {(id: string) => void} [open] open the process
     * @returns {JQuery}
     * @protected
     */
    protected static _sample(sample: EntrySample, open?: (id: string) => void): JQuery {
        const box = jQuery('<section class="mb-4 ft-sample"/>');

        jQuery('<h6 class="mb-1"/>').text(I18n.t('Latest test run')).appendTo(box);

        const hint = jQuery('<div class="form-text mt-0 mb-2"/>').appendTo(box);

        hint.append(document.createTextNode(`${new Date(sample.at).toLocaleString(I18n.locale())} · ${I18n.t('process')} `));
        hint.append(open === undefined ?
            jQuery('<span class="font-monospace"/>').text(sample.process.slice(0, 8)) :
            Html.link(sample.process.slice(0, 8), (): void => {
                open(sample.process);
            }).addClass('font-monospace').attr('title', sample.process));
        hint.append(document.createTextNode(` (v${sample.version})`));

        // result: ports, error, what changed
        const result = jQuery('<div class="d-flex flex-wrap gap-1 align-items-center mb-2 small"/>').appendTo(box);

        if (sample.kind === 'error') {
            result.append(jQuery('<span class="badge text-bg-danger"/>').text(I18n.t('failed')));
        } else if (sample.kind === 'wait') {
            result.append(jQuery('<span class="badge text-bg-warning"/>').text(I18n.t('waits')));
        }

        if ((sample.ports ?? []).length > 0) {
            result.append(jQuery('<span/>').text(I18n.t('Continued on')));

            for (const port of [...new Set(sample.ports)]) {
                result.append(jQuery('<span class="badge text-bg-success font-monospace"/>').text(port));
            }
        }

        if (sample.message !== undefined) {
            box.append(jQuery('<div class="small mb-2"/>').addClass(sample.kind === 'error' ? 'text-danger' : 'text-body-secondary').text(sample.message));
        }

        const output = sample.output;

        if (output !== undefined) {
            const diff = EntryForm.changes(sample.params, output);
            const badges = (keys: string[], tone: string, title: string): void => {
                if (keys.length > 0) {
                    result.append(jQuery('<span class="ms-2"/>').text(title));

                    for (const key of keys) {
                        result.append(jQuery('<span class="badge font-monospace"/>').addClass(tone).text(key));
                    }
                }
            };

            badges(diff.added, 'text-bg-primary', I18n.t('added'));
            badges(diff.changed, 'text-bg-info', I18n.t('changed'));
            badges(diff.removed, 'text-bg-secondary', I18n.t('removed'));

            if (diff.added.length + diff.changed.length + diff.removed.length === 0) {
                result.append(jQuery('<span class="text-body-secondary ms-2"/>').text(I18n.t('values passed on unchanged')));
            }
        }

        const row = jQuery('<div class="row g-3"/>').appendTo(box);
        const column = (title: string, value: Record<string, unknown> | undefined, empty: string): void => {
            const col = jQuery('<div class="col-xl-6"/>').appendTo(row);

            jQuery('<div class="small fw-semibold mb-1"/>').text(title).appendTo(col);

            if (value === undefined) {
                col.append(jQuery('<div class="small text-body-secondary"/>').text(empty));
            } else {
                col.append(new ValueTable2({value: value}).getElement());
            }
        };

        column(I18n.t('Input'), sample.params, '');
        column(I18n.t('Output'), output, sample.kind === 'emit' ?
            I18n.t('Different values per port (e.g. one per element of a list).') :
            I18n.t('No output: the entry did not continue.'));

        return box;
    }

    /**
     * Placement form: mode, node (pinned), labels (label).
     * @param {PlacementHint|undefined} value
     * @param {boolean} readOnly
     * @returns {{element: JQuery, read: () => PlacementHint|undefined}}
     * @protected
     */
    protected static _placement(value: PlacementHint | undefined, readOnly: boolean): {element: JQuery; read: () => PlacementHint | undefined;} {
        const element = jQuery('<div/>');
        const mode = EntryForm._select([
            {key: '', value: I18n.t('default of the cluster')},
            {key: PlacementMode['local-only'], value: I18n.t('only this node')},
            {key: PlacementMode['prefer-local'], value: I18n.t('this node if possible')},
            {key: PlacementMode['least-loaded'], value: I18n.t('the least loaded node')},
            {key: PlacementMode.any, value: I18n.t('any node')},
            {key: PlacementMode.pinned, value: I18n.t('a certain node')},
            {key: PlacementMode.label, value: I18n.t('nodes with labels')}
        ], value?.mode ?? '', readOnly);
        const node = new Input2({value: value?.node ?? '', placeholder: I18n.t('node id'), readOnly: readOnly});
        const labels = new KeyValueInput2({
            value: value?.labels ?? {},
            readOnly: readOnly,
            separator: 'fa-equals',
            keyTitle: I18n.t('Label'),
            valueTitle: I18n.t('Value'),
            addText: I18n.t('Add a label')
        });
        const nodeBox = jQuery('<div class="mt-2"/>').append(node.getElement());
        const labelBox = jQuery('<div class="mt-2"/>').append(labels.getElement());

        element.append(mode.getElement(), nodeBox, labelBox);

        const sync = (): void => {
            nodeBox.toggleClass('d-none', mode.getSelectedValue() !== PlacementMode.pinned);
            labelBox.toggleClass('d-none', mode.getSelectedValue() !== PlacementMode.label);
        };

        mode.setChangeFn((): void => {
            sync();
        });
        sync();

        return {
            element: element,
            read: (): PlacementHint | undefined => {
                const m = mode.getSelectedValue();

                if (m === '') {
                    return undefined;
                }

                const hint: PlacementHint = {mode: m as PlacementMode};

                if (m === PlacementMode.pinned) {
                    const id = node.getValue().trim();

                    if (id === '') {
                        throw new Error(I18n.t('Run on: enter the node id.'));
                    }

                    hint.node = id;
                }

                if (m === PlacementMode.label) {
                    const record = labels.getValue();

                    hint.labels = Object.fromEntries(Object.entries(record).map(([k, v]): [string, string] => [k, `${v as string}`]));
                }

                return hint;
            }
        };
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

        EntryForm._credentials ??= CredentialApi.list();

        try {
            return await EntryForm._credentials;
        } catch (e) {
            console.error(e);
            EntryForm._credentials = null;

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

        return EntryForm._select(options, current, readOnly);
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

        return EntryForm._select(options, `${data.typeVersion}`, readOnly);
    }

    /**
     * Select with a current value.
     * @param {SelectOption2[]} options
     * @param {string} current
     * @param {boolean} readOnly
     * @returns {Select2}
     * @protected
     */
    protected static _select(options: SelectOption2[], current: string, readOnly: boolean): Select2 {
        const select = new Select2({values: options, readOnly: readOnly});

        select.setSelectedValue(current);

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
     * Labelled row.
     * @param {JQuery} target
     * @param {string} label
     * @param {JQuery} content
     * @param {string} [help]
     * @protected
     */
    protected static _row(target: JQuery, label: string, content: JQuery, help?: string): void {
        const group = jQuery('<div class="mb-3"/>').appendTo(target);

        group.append(jQuery('<label class="form-label"/>').text(label), content);

        if (help !== undefined) {
            group.append(jQuery('<div class="form-text"/>').text(help));
        }
    }

    /**
     * Labelled column of a grid row.
     * @param {JQuery} grid
     * @param {string} label
     * @param {JQuery} content
     * @protected
     */
    protected static _col(grid: JQuery, label: string, content: JQuery): void {
        jQuery('<div class="col-sm"/>').append(jQuery('<div class="small text-body-secondary mb-1"/>').text(label), content).appendTo(grid);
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