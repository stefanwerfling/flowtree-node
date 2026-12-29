import {Switch2} from 'bambooo';
import {JsonText} from '../../Utils/JsonText';
import type {ConfigField} from './ConfigField';
import {ConfigFieldJson} from './ConfigFieldJson';
import {ConfigFieldObject} from './ConfigFieldObject';
import type {SchemaDescription} from './SchemaDescription';

/**
 * Config form generated from the configSchema (vts describe() JSON) of an entry type, with a switch to edit
 * the raw config JSON. Without an object schema the config is edited as JSON only.
 */
export class ConfigSchemaForm {

    /**
     * Element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Form container.
     * @protected
     */
    protected _container: JQuery;

    /**
     * Current field (form or JSON).
     * @protected
     */
    protected _field: ConfigField;

    /**
     * Item descriptions (null: no form possible).
     * @protected
     */
    protected _items: Record<string, SchemaDescription> | null;

    /**
     * Constructor.
     * @param {unknown} schema configSchema of the entry type
     * @param {Record<string, unknown>} config
     * @param {boolean} _readOnly
     */
    public constructor(schema: unknown, config: Record<string, unknown>, protected readonly _readOnly: boolean) {
        this._element = jQuery('<div/>');
        this._items = ConfigSchemaForm._objectItems(schema);

        const switchBox = jQuery('<div class="d-flex justify-content-end mb-2"/>').appendTo(this._element);
        this._container = jQuery('<div/>').appendTo(this._element);

        if (this._items === null) {
            this._field = new ConfigFieldJson('config', false, config, _readOnly, 12);
            this._container.append(jQuery('<div class="form-text mb-2"/>').text('This entry type has no config form, edit the config as JSON.'));
            this._container.append(this._field.getElement());
            return;
        }

        if (Object.keys(this._items).length === 0) {
            this._field = new ConfigFieldObject('', {}, false, config, _readOnly, false);
            this._container.append(jQuery('<div class="text-muted"/>').text('This entry type has no parameters.'));
            return;
        }

        this._field = new ConfigFieldObject('', this._items, false, config, _readOnly, false);
        this._container.append(this._field.getElement());

        const rawSwitch = new Switch2({label: 'Edit as JSON'});
        rawSwitch.getElement().addClass('ft-small');
        rawSwitch.appendTo(switchBox);
        rawSwitch.setChangeFn((raw: boolean): void => {
            this._toggleRaw(raw, rawSwitch);
        });
    }

    /**
     * Element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Config (throws on invalid input).
     * @returns {Record<string, unknown>}
     */
    public getValue(): Record<string, unknown> {
        const value = this._field.getValue();

        if (!JsonText.isObject(value)) {
            throw new Error('config: a JSON object {...} is expected');
        }

        return value;
    }

    /**
     * Switch between the form and the raw JSON (the current value is carried over).
     * @param {boolean} raw
     * @param {Switch2} rawSwitch
     * @protected
     */
    protected _toggleRaw(raw: boolean, rawSwitch: Switch2): void {
        let value: unknown;

        try {
            value = this._field.getValue();
        } catch (e) {
            window.alert(e instanceof Error ? e.message : String(e));
            rawSwitch.getElement().find('input').prop('checked', !raw);
            return;
        }

        this._container.empty();

        if (raw || this._items === null) {
            this._field = new ConfigFieldJson('config', false, value, this._readOnly, 14);
        } else {
            this._field = new ConfigFieldObject('', this._items, false, value, this._readOnly, false);
        }

        this._container.append(this._field.getElement());
    }

    /**
     * Items of an object schema description.
     * @param {unknown} schema
     * @returns {Record<string, SchemaDescription>|null}
     * @protected
     */
    protected static _objectItems(schema: unknown): Record<string, SchemaDescription> | null {
        if (!JsonText.isObject(schema)) {
            return null;
        }

        const desc = schema as SchemaDescription;

        if (desc.type !== 'object' || !JsonText.isObject(desc.items)) {
            return null;
        }

        return desc.items as Record<string, SchemaDescription>;
    }

}