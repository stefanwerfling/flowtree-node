import type {ConfigField} from './ConfigField';
import {ConfigFieldInput} from './ConfigFieldInput';
import {ConfigFieldJson} from './ConfigFieldJson';
import {ConfigFieldObject} from './ConfigFieldObject';
import {ConfigFieldSelect} from './ConfigFieldSelect';
import {ConfigFieldSwitch} from './ConfigFieldSwitch';
import type {SchemaDescription} from './SchemaDescription';

/**
 * Field for a schema description:
 * string/number -> input, boolean -> switch (select with "not set" when optional), enum/equal -> select,
 * object -> nested fields, "or" of null and one type -> nullable field of that type, everything else
 * (array, object2, unions, unknown) -> JSON textarea.
 */
export class ConfigFieldFactory {

    /**
     * Create a field.
     * @param {string} path
     * @param {SchemaDescription} desc
     * @param {unknown} value
     * @param {boolean} readOnly
     * @returns {ConfigField}
     */
    public static create(path: string, desc: SchemaDescription, value: unknown, readOnly: boolean): ConfigField {
        const optional = desc.optional === true;

        switch (desc.type) {
            case 'string':
                return new ConfigFieldInput(path, false, optional, false, value, readOnly);

            case 'number':
                return new ConfigFieldInput(path, true, optional, false, value, readOnly);

            case 'boolean':
                if (optional) {
                    return new ConfigFieldSelect([['true', true], ['false', false]], true, value, readOnly);
                }

                return new ConfigFieldSwitch(value, readOnly);

            case 'enum':
                if (desc.values !== undefined && !Array.isArray(desc.values)) {
                    return new ConfigFieldSelect(
                        Object.keys(desc.values).map((v: string): [string, unknown] => [v, ConfigFieldFactory._enumValue(v, value)]),
                        optional,
                        value,
                        readOnly
                    );
                }
                break;

            case 'equal':
                return new ConfigFieldSelect([[JSON.stringify(desc.value), desc.value]], optional, value, readOnly);

            case 'object':
                if (desc.items !== undefined && !ConfigFieldFactory._isDescription(desc.items)) {
                    return new ConfigFieldObject(path, desc.items, optional, value, readOnly, true);
                }
                break;

            case 'or':
                return ConfigFieldFactory._nullable(path, desc, value, readOnly) ?? new ConfigFieldJson(path, optional, value, readOnly);
        }

        return new ConfigFieldJson(path, optional, value, readOnly);
    }

    /**
     * "or" of null and one scalar type -> nullable input.
     * @param {string} path
     * @param {SchemaDescription} desc
     * @param {unknown} value
     * @param {boolean} readOnly
     * @returns {ConfigField|null}
     * @protected
     */
    protected static _nullable(path: string, desc: SchemaDescription, value: unknown, readOnly: boolean): ConfigField | null {
        if (!Array.isArray(desc.values) || desc.values.length !== 2) {
            return null;
        }

        const other = desc.values.find((v: SchemaDescription): boolean => v.type !== 'null');

        if (other === undefined || !desc.values.some((v: SchemaDescription): boolean => v.type === 'null')) {
            return null;
        }

        if (other.type === 'string' || other.type === 'number') {
            return new ConfigFieldInput(path, other.type === 'number', desc.optional === true, true, value, readOnly);
        }

        return null;
    }

    /**
     * Enum keys are strings; a numeric enum value of the config is matched as number.
     * @param {string} key
     * @param {unknown} current
     * @returns {unknown}
     * @protected
     */
    protected static _enumValue(key: string, current: unknown): unknown {
        if (typeof current === 'number' && String(current) === key) {
            return current;
        }

        return key;
    }

    /**
     * A single description (array items) instead of an item record.
     * @param {unknown} items
     * @returns {boolean}
     * @protected
     */
    protected static _isDescription(items: unknown): items is SchemaDescription {
        return typeof items === 'object' && items !== null && typeof (items as SchemaDescription).type === 'string';
    }

}