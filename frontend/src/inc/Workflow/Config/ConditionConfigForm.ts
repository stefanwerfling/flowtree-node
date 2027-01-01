import {LiteralInput2, type PathPicker2} from 'bambooo';
import {ConditionMatch, ConditionOperator, ParamType} from '@stefanwerfling/flowtree/schemas';
import {I18n} from '../../I18n/I18n';
import {ParamWidgets} from '../ParamWidgets';

/**
 * Editor of one comparison row.
 */
export type RuleRow = {
    element: JQuery;
    read(): Record<string, unknown>;
};

/**
 * Editor of a rule: a comparison or a group.
 */
export type RuleEditor = {
    element: JQuery;
    read(): Record<string, unknown>;
};

/**
 * ConditionConfigForm - rule builder of the Condition entry (U3 of flowtree docs/ui-roadmap.md, like the query
 * builder of format 1): rules value - operator - fixed value or another value, combined with all / any, one level
 * of groups. A single rule is stored flat (field, op, value), more as {match, rules}.
 */
export class ConditionConfigForm {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Condition';

    /**
     * Operators that compare with nothing.
     */
    public static readonly UNARY: readonly string[] = [ConditionOperator.exists, ConditionOperator.empty];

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
     * Constructor.
     * @param {Record<string, unknown>} config
     * @param {boolean} _readOnly
     * @param {ParamWidgets} _widgets
     * @param {string} [intro] text above the rules (default: the ports of a Condition)
     */
    public constructor(config: Record<string, unknown>, protected readonly _readOnly: boolean, protected readonly _widgets: ParamWidgets = new ParamWidgets(undefined), intro?: string) {
        this._element = jQuery('<div class="ft-condition-form"/>');

        const rules = Array.isArray(config.rules) ?
            config.rules.map((r: unknown): Record<string, unknown> => ParamWidgets.record(r)) :
            [{field: config.field, op: config.op, value: config.value, valueFrom: config.valueFrom, ignoreCase: config.ignoreCase}];

        jQuery('<p class="text-body-secondary small mb-2"/>')
        .text(intro ?? I18n.t('The entry continues on "true" when the rules apply, else on "false".'))
        .appendTo(this._element);

        const group = this._group(typeof config.match === 'string' ? config.match : ConditionMatch.all, rules, true);

        this._element.append(group.element);
        this._read = (): Record<string, unknown> => {
            const value = group.read();
            const list = value.rules as Record<string, unknown>[];

            if (list.length === 1 && list[0]?.rules === undefined) {
                return list[0] ?? {};
            }

            return value;
        };
    }

    /**
     * Operator names for people.
     * @returns {Record<string, string>}
     */
    public static operators(): Record<string, string> {
        return {
            [ConditionOperator.eq]: I18n.t('is equal to'),
            [ConditionOperator.ne]: I18n.t('is not equal to'),
            [ConditionOperator.gt]: I18n.t('is greater than'),
            [ConditionOperator.gte]: I18n.t('is at least'),
            [ConditionOperator.lt]: I18n.t('is less than'),
            [ConditionOperator.lte]: I18n.t('is at most'),
            [ConditionOperator.contains]: I18n.t('contains'),
            [ConditionOperator.in]: I18n.t('is one of (list)'),
            [ConditionOperator.regex]: I18n.t('matches the pattern'),
            [ConditionOperator.exists]: I18n.t('is set'),
            [ConditionOperator.empty]: I18n.t('is empty')
        };
    }

    /**
     * Operators that make sense for a param type (unknown or no type: all). Dates are numbers (Unix ms) at run time,
     * texts are not ordered here (they would compare by alphabet).
     * @param {string|undefined} type
     * @returns {string[]}
     */
    public static operatorsFor(type: string | undefined): string[] {
        const o = ConditionOperator;

        switch (type) {
            case ParamType.number:
            case ParamType.date:
                return [o.eq, o.ne, o.gt, o.gte, o.lt, o.lte, o.in, o.exists, o.empty];

            case ParamType.string:
                return [o.eq, o.ne, o.contains, o.in, o.regex, o.exists, o.empty];

            case ParamType.boolean:
                return [o.eq, o.ne, o.exists];

            case ParamType.array:
                return [o.contains, o.empty, o.exists];

            case ParamType.object:
                return [o.exists, o.empty];

            default:
                return Object.keys(ConditionConfigForm.operators());
        }
    }

    /**
     * Root element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Config (throws on an incomplete rule or an invalid value).
     * @returns {Record<string, unknown>}
     */
    public getValue(): Record<string, unknown> {
        return this._read();
    }

    /**
     * Rule set (match all / any, rules, groups) for other forms, e.g. the cases of a Switch.
     * @param {string} match
     * @param {Record<string, unknown>[]} rules
     * @returns {RuleEditor} reads {match?, rules}
     */
    public ruleSet(match: string, rules: Record<string, unknown>[]): RuleEditor {
        return this._group(match, rules, true);
    }

    /**
     * Comparison without its own value (operator - fixed value or another value), e.g. a case of a Switch: the value
     * tested is the one of the Switch.
     * @param {Record<string, unknown>} rule
     * @returns {RuleRow} reads {op, value | valueFrom, ignoreCase?}
     */
    public comparison(rule: Record<string, unknown>): RuleRow {
        return this._rule(rule, false, false);
    }

    /**
     * Rule group: match select, rules, add buttons.
     * @param {string} match
     * @param {Record<string, unknown>[]} rules
     * @param {boolean} top
     * @returns {RuleEditor}
     * @protected
     */
    protected _group(match: string, rules: Record<string, unknown>[], top: boolean): RuleEditor {
        const ro = this._readOnly;
        const box = jQuery('<div/>').addClass(top ? '' : 'border rounded p-2 mb-2 bg-body-tertiary');
        const head = jQuery('<div class="d-flex align-items-center gap-2 mb-2"/>').appendTo(box);
        const matchSelect = jQuery('<select class="form-select form-select-sm w-auto"/>')
        .append(
            jQuery('<option/>').val(ConditionMatch.all).text(I18n.t('all rules (and)')),
            jQuery('<option/>').val(ConditionMatch.any).text(I18n.t('at least one rule (or)'))
        )
        .val(match === ConditionMatch.any ? ConditionMatch.any : ConditionMatch.all)
        .prop('disabled', ro);

        head.append(jQuery('<span class="small"/>').text(top ? I18n.t('Apply when') : I18n.t('Group: apply when')), matchSelect);

        const list = jQuery('<div/>').appendTo(box);
        let editors: RuleEditor[] = [];
        const add = (editor: RuleEditor): void => {
            editors.push(editor);
            list.append(editor.element);

            if (!ro) {
                editor.element.find('.ft-rule-remove').first().on('click', (): void => {
                    editor.element.remove();
                    editors = editors.filter((e: RuleEditor): boolean => e !== editor);
                });
            }
        };

        for (const rule of rules) {
            add(top && Array.isArray(rule.rules) ?
                this._subGroup(rule) :
                this._rule(rule));
        }

        if (!ro) {
            const buttons = jQuery('<div class="d-flex gap-2"/>').appendTo(box);

            jQuery('<button type="button" class="btn btn-sm btn-outline-primary"/>')
            .append(jQuery('<i class="fa-solid fa-plus me-1" aria-hidden="true"/>'), document.createTextNode(I18n.t('Add rule')))
            .on('click', (): void => {
                add(this._rule({op: ConditionOperator.eq}));
            })
            .appendTo(buttons);

            if (top) {
                jQuery('<button type="button" class="btn btn-sm btn-outline-secondary"/>')
                .append(jQuery('<i class="fa-solid fa-layer-group me-1" aria-hidden="true"/>'), document.createTextNode(I18n.t('Add group')))
                .on('click', (): void => {
                    add(this._subGroup({match: ConditionMatch.any, rules: [{op: ConditionOperator.eq}]}));
                })
                .appendTo(buttons);
            }
        }

        return {
            element: box,
            read: (): Record<string, unknown> => {
                if (editors.length === 0) {
                    throw new Error(top ? I18n.t('Add at least one rule.') : I18n.t('A group needs at least one rule.'));
                }

                const result: Record<string, unknown> = {rules: editors.map((e: RuleEditor): Record<string, unknown> => e.read())};

                if (`${matchSelect.val()}` === ConditionMatch.any) {
                    result.match = ConditionMatch.any;
                }

                return result;
            }
        };
    }

    /**
     * Group inside the top group, with a remove button.
     * @param {Record<string, unknown>} rule
     * @returns {RuleEditor}
     * @protected
     */
    protected _subGroup(rule: Record<string, unknown>): RuleEditor {
        const rules = Array.isArray(rule.rules) ? rule.rules.map((r: unknown): Record<string, unknown> => ParamWidgets.record(r)) : [];
        const group = this._group(typeof rule.match === 'string' ? rule.match : ConditionMatch.all, rules, false);

        if (!this._readOnly) {
            group.element.children().first().append(ConditionConfigForm._removeButton().addClass('ms-auto'));
        }

        return group;
    }

    /**
     * Comparison row: value - operator - fixed value or another value - case.
     * @param {Record<string, unknown>} rule
     * @param {boolean} withField the value tested is chosen in the row
     * @param {boolean} removable with a remove button
     * @returns {RuleRow}
     * @protected
     */
    protected _rule(rule: Record<string, unknown>, withField: boolean = true, removable: boolean = true): RuleRow {
        const ro = this._readOnly;
        const row = jQuery('<div class="row g-2 align-items-start mb-2 ft-rule"/>');
        const field = this._widgets.path(typeof rule.field === 'string' ? rule.field : '', ro);
        const op = jQuery('<select class="form-select"/>').prop('disabled', ro);
        const labels = ConditionConfigForm.operators();

        // the operators of the type of the tested value; the chosen one stays, also when it does not fit
        const fill = (type: string | undefined): void => {
            const current = `${op.val() ?? ''}`;
            const list = ConditionConfigForm.operatorsFor(type);

            if (current !== '' && !list.includes(current)) {
                list.push(current);
            }

            op.empty();

            for (const value of list) {
                jQuery('<option/>').val(value).text(labels[value] ?? value).appendTo(op);
            }

            op.val(list.includes(current) ? current : list[0] ?? ConditionOperator.eq);
        };

        jQuery('<option/>').val(typeof rule.op === 'string' ? rule.op : ConditionOperator.eq).appendTo(op);
        fill(undefined);

        const fromParam = typeof rule.valueFrom === 'string';
        const source = jQuery('<select class="form-select" style="max-width:9.5rem"/>')
        .append(
            jQuery('<option value="value"/>').text(I18n.t('fixed value')),
            jQuery('<option value="param"/>').text(I18n.t('value of'))
        )
        .val(fromParam ? 'param' : 'value')
        .prop('disabled', ro);
        const literal = new LiteralInput2({value: rule.value, readOnly: ro});
        const other: PathPicker2 = this._widgets.path(fromParam ? `${rule.valueFrom as string}` : '', ro);
        const ignoreCase = jQuery('<input type="checkbox" class="form-check-input"/>').prop('checked', rule.ignoreCase === true).prop('disabled', ro);
        const valueCol = jQuery('<div class="col-md-5"/>');
        const valueGroup = jQuery('<div class="d-flex gap-2 align-items-start"/>').appendTo(valueCol);
        const literalBox = jQuery('<div class="flex-grow-1"/>').append(literal.getElement());
        const otherBox = jQuery('<div class="flex-grow-1"/>').append(other.getElement());

        valueGroup.append(source, literalBox, otherBox);
        jQuery('<label class="form-check small mt-1" title=""/>')
        .attr('title', I18n.t('Compare texts case-insensitive'))
        .append(ignoreCase, jQuery('<span class="form-check-label"/>').text(I18n.t('ignore case')))
        .appendTo(valueCol);

        if (withField) {
            row.append(
                jQuery('<div class="col-md-4"/>').append(field.getElement()),
                jQuery('<div class="col-md-2"/>').append(op),
                valueCol
            );
        } else {
            valueCol.removeClass('col-md-5').addClass('col-md-8');
            row.append(jQuery('<div class="col-md-4"/>').append(op), valueCol);
        }

        if (!ro && removable) {
            jQuery('<div class="col-auto"/>').append(ConditionConfigForm._removeButton()).appendTo(row);
        }

        const sync = (): void => {
            const unary = ConditionConfigForm.UNARY.includes(`${op.val()}`);
            const param = `${source.val()}` === 'param';

            valueCol.toggleClass('invisible', unary);
            literalBox.toggleClass('d-none', param);
            otherBox.toggleClass('d-none', !param);
        };

        op.on('change', sync);
        source.on('change', sync);
        sync();

        if (withField) {
            const typed = (): void => {
                fill(this._widgets.typeOf(field.getValue().trim()));
                sync();
            };

            field.setChangeFn(typed);
            this._widgets.whenLoaded(typed);
        }

        return {
            element: row,
            read: (): Record<string, unknown> => {
                const path = field.getValue().trim();

                if (withField && path === '') {
                    throw new Error(I18n.t('Every rule needs a value to test.'));
                }

                // key order as before: field first
                const result: Record<string, unknown> = withField ? {field: path, op: `${op.val()}`} : {op: `${op.val()}`};

                if (!ConditionConfigForm.UNARY.includes(`${op.val()}`)) {
                    if (`${source.val()}` === 'param') {
                        const from = other.getValue().trim();

                        if (from === '') {
                            throw new Error(I18n.t('Choose the value to compare with.'));
                        }

                        result.valueFrom = from;
                    } else {
                        result.value = literal.getValue();
                    }

                    if (ignoreCase.prop('checked') === true) {
                        result.ignoreCase = true;
                    }
                }

                return result;
            }
        };
    }

    /**
     * Remove button of a rule or group.
     * @returns {JQuery}
     * @protected
     */
    protected static _removeButton(): JQuery {
        return jQuery('<button type="button" class="btn btn-link text-danger px-1 ft-rule-remove"/>')
        .attr('title', I18n.t('Remove'))
        .append(jQuery('<i class="fa-solid fa-trash" aria-hidden="true"/>'));
    }

}