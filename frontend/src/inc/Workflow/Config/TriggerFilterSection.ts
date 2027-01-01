// New: filter of a trigger entry (Schedule, ErrorTrigger, Webhook) below its config form
import {I18n} from '../../I18n/I18n';
import {ParamWidgets} from '../ParamWidgets';
import {ConditionConfigForm} from './ConditionConfigForm';

/**
 * TriggerFilterSection - a switch "start only when ..." with the rule builder of Condition; read() gives the filter
 * config or undefined (switch off). EntryForm adds it to the trigger types and strips `filter` from their own form.
 */
export class TriggerFilterSection {

    /**
     * Trigger types with a filter.
     */
    public static readonly TYPES: readonly string[] = ['Schedule', 'ErrorTrigger', 'Webhook'];

    /**
     * Config key.
     */
    public static readonly KEY = 'filter';

    /**
     * Root element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Read the filter.
     * @protected
     */
    protected _read: () => Record<string, unknown> | undefined;

    /**
     * Constructor.
     * @param {unknown} filter the filter of the config
     * @param {boolean} readOnly
     * @param {ParamWidgets} widgets
     */
    public constructor(filter: unknown, readOnly: boolean, widgets: ParamWidgets = new ParamWidgets(undefined)) {
        const value = ParamWidgets.record(filter);
        const on = filter !== undefined && filter !== null;
        const id = `ft-trigger-filter-${Math.random().toString(36).slice(2)}`;

        this._element = jQuery('<div class="ft-trigger-filter border-top pt-3 mt-3"/>');

        const head = jQuery('<div class="form-check form-switch mb-2"/>').appendTo(this._element);
        const toggle = jQuery('<input type="checkbox" class="form-check-input" role="switch"/>').attr('id', id).prop('checked', on).prop('disabled', readOnly).appendTo(head);

        jQuery('<label class="form-check-label fw-semibold"/>').attr('for', id).text(I18n.t('Start only when the filter applies')).appendTo(head);

        const rules = new ConditionConfigForm(on ? value : {}, readOnly, widgets, I18n.t('Rules on the values the process would start with. A call or run that does not match starts nothing.'));
        const body = jQuery('<div/>').append(rules.getElement()).toggleClass('d-none', !on).appendTo(this._element);

        toggle.on('change', (): void => {
            body.toggleClass('d-none', toggle.prop('checked') !== true);
        });

        this._read = (): Record<string, unknown> | undefined => toggle.prop('checked') === true ? rules.getValue() : undefined;
    }

    /**
     * The config without the filter, and the schema description without its field (for the form of the trigger).
     * @param {Record<string, unknown>} config
     * @param {unknown} schema vts description
     * @returns {{config: Record<string, unknown>; schema: unknown;}}
     */
    public static strip(config: Record<string, unknown>, schema: unknown): {config: Record<string, unknown>; schema: unknown;} {
        const {[TriggerFilterSection.KEY]: _filter, ...rest} = config;
        const description = ParamWidgets.record(schema);
        const items = ParamWidgets.record(description.items);

        if (TriggerFilterSection.KEY in items) {
            const {[TriggerFilterSection.KEY]: _field, ...fields} = items;

            return {config: rest, schema: {...description, items: fields}};
        }

        return {config: rest, schema: schema};
    }

    /**
     * Root element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * The filter (undefined: off).
     * @returns {Record<string, unknown>|undefined}
     */
    public read(): Record<string, unknown> | undefined {
        return this._read();
    }

}