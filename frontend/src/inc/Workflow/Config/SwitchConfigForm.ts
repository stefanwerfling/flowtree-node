// New: case builder of the Switch entry
import {ConditionMatch, ConditionOperator} from '@stefanwerfling/flowtree/schemas';
import {I18n} from '../../I18n/I18n';
import {ParamWidgets} from '../ParamWidgets';
import {ConditionConfigForm, type RuleEditor, type RuleRow} from './ConditionConfigForm';

/**
 * Editor of one case.
 */
type CaseEditor = {
    element: JQuery;
    read(): Record<string, unknown>;
};

/**
 * SwitchConfigForm - case builder of the Switch entry: the value tested, then the cases in order (the first match
 * wins), each with its port name and either a comparison with the value (operator - fixed value or another value) or
 * rules of its own like a Condition. Cases can be moved up and down.
 */
export class SwitchConfigForm {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Switch';

    /**
     * Port names: letters, digits, "_", "-".
     */
    public static readonly PORT_PATTERN = /^[A-Za-z0-9_-]+$/u;

    /**
     * Root element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Read the config.
     * @protected
     */
    protected _read: () => Record<string, unknown>;

    /**
     * Rule builder (comparisons and rule sets of the cases).
     * @protected
     */
    protected _rules: ConditionConfigForm;

    /**
     * Constructor.
     * @param {Record<string, unknown>} config
     * @param {boolean} _readOnly
     * @param {ParamWidgets} _widgets
     */
    public constructor(config: Record<string, unknown>, protected readonly _readOnly: boolean, protected readonly _widgets: ParamWidgets = new ParamWidgets(undefined)) {
        const ro = _readOnly;

        this._rules = new ConditionConfigForm({}, ro, _widgets);
        this._element = jQuery('<div class="ft-switch-form"/>');

        jQuery('<p class="text-body-secondary small mb-2"/>')
        .text(I18n.t('The entry continues on the port of the first matching case, else on "default".'))
        .appendTo(this._element);

        // value tested ---------------------------------------------------------------------------------------------
        const fieldBox = jQuery('<div class="mb-3"/>').appendTo(this._element);
        const field = _widgets.path(typeof config.field === 'string' ? config.field : '', ro);
        const ignoreCase = jQuery('<input type="checkbox" class="form-check-input"/>').prop('checked', config.ignoreCase === true).prop('disabled', ro);

        jQuery('<label class="form-label"/>').text(I18n.t('Value')).appendTo(fieldBox);
        fieldBox.append(field.getElement());
        jQuery('<div class="form-text"/>').text(I18n.t('Compared by the cases without rules of their own.')).appendTo(fieldBox);
        jQuery('<label class="form-check small mt-1"/>')
        .append(ignoreCase, jQuery('<span class="form-check-label"/>').text(I18n.t('ignore case')))
        .appendTo(fieldBox);

        // cases ------------------------------------------------------------------------------------------------------
        jQuery('<label class="form-label"/>').text(I18n.t('Cases')).appendTo(this._element);

        const list = jQuery('<div/>').appendTo(this._element);
        let editors: CaseEditor[] = [];
        const renumber = (): void => {
            list.children().each((index: number, el: HTMLElement): void => {
                jQuery(el).find('.ft-case-index').first().text(`${index + 1}.`);
            });
        };
        const add = (editor: CaseEditor): void => {
            editors.push(editor);
            list.append(editor.element);

            if (!ro) {
                editor.element.find('.ft-case-remove').first().on('click', (): void => {
                    editor.element.remove();
                    editors = editors.filter((e: CaseEditor): boolean => e !== editor);
                    renumber();
                });

                editor.element.find('.ft-case-up').first().on('click', (): void => {
                    const at = editors.indexOf(editor);

                    if (at > 0) {
                        [editors[at - 1], editors[at]] = [editors[at], editors[at - 1]];
                        editor.element.insertBefore(editors[at].element);
                        renumber();
                    }
                });

                editor.element.find('.ft-case-down').first().on('click', (): void => {
                    const at = editors.indexOf(editor);

                    if (at !== -1 && at < editors.length - 1) {
                        [editors[at + 1], editors[at]] = [editors[at], editors[at + 1]];
                        editor.element.insertAfter(editors[at].element);
                        renumber();
                    }
                });
            }

            renumber();
        };

        const cases = Array.isArray(config.cases) ? config.cases.map((c: unknown): Record<string, unknown> => ParamWidgets.record(c)) : [];

        for (const c of cases) {
            add(this._case(c));
        }

        if (!ro) {
            jQuery('<button type="button" class="btn btn-sm btn-outline-primary"/>')
            .append(jQuery('<i class="fa-solid fa-plus me-1" aria-hidden="true"/>'), document.createTextNode(I18n.t('Add case')))
            .on('click', (): void => {
                add(this._case({port: SwitchConfigForm.nextPort(editors.length), op: ConditionOperator.eq}));
            })
            .appendTo(this._element);
        }

        this._read = (): Record<string, unknown> => {
            const result: Record<string, unknown> = {};
            const path = field.getValue().trim();

            if (path !== '') {
                result.field = path;
            }

            const read = editors.map((e: CaseEditor): Record<string, unknown> => e.read());
            const ports = new Set<string>();

            for (const c of read) {
                const port = `${c.port as string}`.toLowerCase();

                if (ports.has(port)) {
                    throw new Error(I18n.t('The port "%s" is used by two cases.', `${c.port as string}`));
                }

                ports.add(port);

                if (c.rules === undefined && path === '') {
                    throw new Error(I18n.t('Choose the value to compare, or give every case rules of its own.'));
                }
            }

            result.cases = read;

            if (ignoreCase.prop('checked') === true) {
                result.ignoreCase = true;
            }

            return result;
        };
    }

    /**
     * Free port name of a new case.
     * @param {number} count cases so far
     * @returns {string}
     */
    public static nextPort(count: number): string {
        return `case${count + 1}`;
    }

    /**
     * Root element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Config (throws on an incomplete case).
     * @returns {Record<string, unknown>}
     */
    public getValue(): Record<string, unknown> {
        return this._read();
    }

    /**
     * Editor of one case: port, kind (compare / own rules), comparison or rule set.
     * @param {Record<string, unknown>} c
     * @returns {CaseEditor}
     * @protected
     */
    protected _case(c: Record<string, unknown>): CaseEditor {
        const ro = this._readOnly;
        const box = jQuery('<div class="border rounded p-2 mb-2 ft-case"/>');
        const head = jQuery('<div class="d-flex flex-wrap align-items-center gap-2 mb-2"/>').appendTo(box);
        const own = Array.isArray(c.rules);
        const port = jQuery('<input type="text" class="form-control form-control-sm font-monospace ft-case-port" style="max-width:10rem"/>')
        .val(typeof c.port === 'string' ? c.port : '')
        .attr('aria-label', I18n.t('Port'))
        .prop('readonly', ro);
        const kind = jQuery('<select class="form-select form-select-sm w-auto"/>')
        .append(
            jQuery('<option value="compare"/>').text(I18n.t('when the value')),
            jQuery('<option value="rules"/>').text(I18n.t('when its own rules apply'))
        )
        .val(own ? 'rules' : 'compare')
        .prop('disabled', ro);

        head.append(
            jQuery('<span class="fw-semibold ft-case-index"/>'),
            jQuery('<span class="small"/>').text(I18n.t('Port')),
            port,
            kind
        );

        if (!ro) {
            const tools = jQuery('<div class="ms-auto btn-group btn-group-sm"/>').appendTo(head);

            tools.append(
                jQuery('<button type="button" class="btn btn-outline-secondary ft-case-up"/>').attr('title', I18n.t('Move up')).append(jQuery('<i class="fa-solid fa-arrow-up" aria-hidden="true"/>')),
                jQuery('<button type="button" class="btn btn-outline-secondary ft-case-down"/>').attr('title', I18n.t('Move down')).append(jQuery('<i class="fa-solid fa-arrow-down" aria-hidden="true"/>')),
                jQuery('<button type="button" class="btn btn-outline-danger ft-case-remove"/>').attr('title', I18n.t('Remove')).append(jQuery('<i class="fa-solid fa-trash" aria-hidden="true"/>'))
            );
        }

        // both editors are built, the kind shows one
        const compare: RuleRow = this._rules.comparison(own ? {op: ConditionOperator.eq} : {
            op: typeof c.op === 'string' ? c.op : ConditionOperator.eq,
            value: c.value,
            valueFrom: c.valueFrom
        });
        const rules: RuleEditor = this._rules.ruleSet(
            typeof c.match === 'string' ? c.match : ConditionMatch.all,
            own ? (c.rules as unknown[]).map((r: unknown): Record<string, unknown> => ParamWidgets.record(r)) : [{op: ConditionOperator.eq}]
        );
        const compareBox = jQuery('<div/>').append(compare.element).appendTo(box);

        // "ignore case" is one setting of the whole Switch
        compare.element.find('.form-check').addClass('d-none');
        const rulesBox = jQuery('<div/>').append(rules.element).appendTo(box);
        const sync = (): void => {
            const isRules = `${kind.val()}` === 'rules';

            compareBox.toggleClass('d-none', isRules);
            rulesBox.toggleClass('d-none', !isRules);
        };

        kind.on('change', sync);
        sync();

        return {
            element: box,
            read: (): Record<string, unknown> => {
                const name = `${port.val() ?? ''}`.trim();

                if (!SwitchConfigForm.PORT_PATTERN.test(name) || name.toLowerCase() === 'default') {
                    throw new Error(I18n.t('Port "%s": letters, digits, "_", "-" only, not "default".', name));
                }

                if (`${kind.val()}` === 'rules') {
                    return {port: name, ...rules.read()};
                }

                const value = compare.read();
                const result: Record<string, unknown> = {port: name};

                // equal is the default and stays out of the config (as before)
                if (value.op !== ConditionOperator.eq) {
                    result.op = value.op;
                }

                if (value.valueFrom !== undefined) {
                    result.valueFrom = value.valueFrom;
                } else if (!ConditionConfigForm.UNARY.includes(`${value.op as string}`)) {
                    result.value = value.value;
                }

                return result;
            }
        };
    }

}