import {JsonText} from '../../Utils/JsonText';
import type {ConfigField} from './ConfigField';
import {ConfigFieldFactory} from './ConfigFieldFactory';
import type {SchemaDescription} from './SchemaDescription';

/**
 * Object field: one labeled field per schema item. Keys of the value the schema does not know are kept.
 */
export class ConfigFieldObject implements ConfigField {

    /**
     * Element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Fields by key.
     * @protected
     */
    protected _fields: Map<string, ConfigField> = new Map<string, ConfigField>();

    /**
     * Original value (unknown keys).
     * @protected
     */
    protected _original: Record<string, unknown>;

    /**
     * Constructor.
     * @param {string} _path
     * @param {Record<string, SchemaDescription>} items
     * @param {boolean} _optional
     * @param {unknown} value
     * @param {boolean} readOnly
     * @param {boolean} nested draw a frame around the fields
     */
    public constructor(
        protected readonly _path: string,
        items: Record<string, SchemaDescription>,
        protected readonly _optional: boolean,
        value: unknown,
        readOnly: boolean,
        nested: boolean
    ) {
        this._original = JsonText.isObject(value) ? structuredClone(value) : {};
        this._element = jQuery('<div/>');

        if (nested) {
            this._element.addClass('ft-config-nested');
        }

        for (const [key, desc] of Object.entries(items)) {
            const path = _path === '' ? key : `${_path}.${key}`;
            const field = ConfigFieldFactory.create(path, desc, this._original[key], readOnly);
            const group = jQuery('<div class="mb-3"/>').appendTo(this._element);
            const label = jQuery('<label class="form-label"/>').text(key).appendTo(group);

            if (desc.optional !== true) {
                label.append(jQuery('<span class="text-danger"/>').text(' *'));
            }

            group.append(field.getElement());

            if (desc.description !== undefined && desc.description !== '') {
                group.append(jQuery('<div class="form-text"/>').text(desc.description));
            }

            this._fields.set(key, field);
        }
    }

    /**
     * Element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Value: the original object with the schema keys replaced (undefined removes a key).
     * @returns {unknown}
     */
    public getValue(): unknown {
        const result: Record<string, unknown> = structuredClone(this._original);

        for (const [key, field] of this._fields) {
            const value = field.getValue();

            if (value === undefined) {
                delete result[key];
            } else {
                result[key] = value;
            }
        }

        return result;
    }

}