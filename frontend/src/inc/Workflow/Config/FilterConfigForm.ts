// New: form of the Filter entry (list, rules on the element, targets)
import {I18n} from '../../I18n/I18n';
import {ParamWidgets} from '../ParamWidgets';
import {ConditionConfigForm} from './ConditionConfigForm';

/**
 * FilterConfigForm - the list, then the rules of a Condition on each element (`item`, `itemIndex` and the fields of
 * the first element of the test run in the value pickers), then where the kept and removed elements go.
 */
export class FilterConfigForm {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Filter';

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
     * @param {boolean} readOnly
     * @param {ParamWidgets} widgets
     */
    public constructor(config: Record<string, unknown>, readOnly: boolean, widgets: ParamWidgets = new ParamWidgets(undefined)) {
        const text = (value: unknown): string => typeof value === 'string' ? value : '';
        const as = text(config.as) === '' ? 'item' : text(config.as);

        this._element = jQuery('<div class="ft-filter-form"/>');

        const box = (label: string, control: JQuery, help?: string): void => {
            const b = jQuery('<div class="mb-3"/>').appendTo(this._element);

            jQuery('<label class="form-label"/>').text(label).appendTo(b);
            b.append(control);

            if (help !== undefined) {
                jQuery('<div class="form-text"/>').text(help).appendTo(b);
            }
        };

        const field = widgets.path(text(config.field), readOnly);

        box(I18n.t('List'), field.getElement());

        const rules = new ConditionConfigForm({match: config.match, rules: config.rules ?? []}, readOnly, widgets.element(text(config.field), as),
            I18n.t('Keeps the elements for which the rules apply. In the rules the element is "%s", its position "%sIndex".', as, as));

        box(I18n.t('Rules'), rules.getElement());

        const name = jQuery('<input type="text" class="form-control font-monospace" placeholder="item"/>').val(as === 'item' ? '' : as).prop('readonly', readOnly);

        box(I18n.t('Name of the element'), name, I18n.t('Only needed when the params already hold "item". Reopen the entry after a change.'));

        const target = widgets.path(text(config.target), readOnly, I18n.t('default: the list'), true);
        const removed = widgets.path(text(config.removed), readOnly, I18n.t('default: dropped'), true);

        box(I18n.t('Kept elements to'), target.getElement());
        box(I18n.t('Removed elements to'), removed.getElement());

        this._read = (): Record<string, unknown> => {
            const value = rules.getValue();
            const result: Record<string, unknown> = {
                field: field.getValue().trim(),
                // one comparison comes back without rules: a filter always has a rule list
                rules: Array.isArray(value.rules) ? value.rules : [value]
            };
            const put = (key: string, v: string): void => {
                if (v !== '') {
                    result[key] = v;
                }
            };

            if (value.match !== undefined) {
                result.match = value.match;
            }

            put('as', `${name.val() ?? ''}`.trim());
            put('target', target.getValue().trim());
            put('removed', removed.getValue().trim());

            return result;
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
     * Config (throws on an incomplete rule).
     * @returns {Record<string, unknown>}
     */
    public getValue(): Record<string, unknown> {
        return this._read();
    }

}