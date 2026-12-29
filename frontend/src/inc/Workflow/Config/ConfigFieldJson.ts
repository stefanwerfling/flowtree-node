import {Textarea2} from 'bambooo';
import {JsonText} from '../../Utils/JsonText';
import type {ConfigField} from './ConfigField';

/**
 * JSON fallback field (arrays, maps, unions, unknown). Empty: undefined when optional, else null.
 */
export class ConfigFieldJson implements ConfigField {

    /**
     * Textarea.
     * @protected
     */
    protected _textarea: Textarea2;

    /**
     * Constructor.
     * @param {string} _path
     * @param {boolean} _optional
     * @param {unknown} value
     * @param {boolean} readOnly
     * @param {number} rows
     */
    public constructor(protected readonly _path: string, protected readonly _optional: boolean, value: unknown, readOnly: boolean, rows: number = 4) {
        this._textarea = new Textarea2({
            rows: rows,
            value: JsonText.format(value),
            readOnly: readOnly,
            class: 'ft-mono'
        });
    }

    /**
     * Element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._textarea.getElement();
    }

    /**
     * Value.
     * @returns {unknown}
     */
    public getValue(): unknown {
        const text = this._textarea.getValue();

        if (text.trim() === '') {
            return this._optional ? undefined : null;
        }

        return JsonText.parse(text, this._path);
    }

}