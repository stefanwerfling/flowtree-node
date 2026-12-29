import {InputType2, Input2} from 'bambooo';
import type {ConfigField} from './ConfigField';

/**
 * String / number field. Empty input: undefined when optional, null when nullable, '' for a required string.
 */
export class ConfigFieldInput implements ConfigField {

    /**
     * Input.
     * @protected
     */
    protected _input: Input2;

    /**
     * Constructor.
     * @param {string} _path
     * @param {boolean} _number
     * @param {boolean} _optional
     * @param {boolean} _nullable
     * @param {unknown} value
     * @param {boolean} readOnly
     */
    public constructor(
        protected readonly _path: string,
        protected readonly _number: boolean,
        protected readonly _optional: boolean,
        protected readonly _nullable: boolean,
        value: unknown,
        readOnly: boolean
    ) {
        this._input = new Input2({
            type: _number ? InputType2.number : InputType2.text,
            value: value === undefined || value === null ? '' : String(value),
            placeholder: _nullable ? 'null' : '',
            readOnly: readOnly
        });

        if (_number) {
            this._input.getElement().attr('step', 'any');
        }
    }

    /**
     * Element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._input.getElement();
    }

    /**
     * Value.
     * @returns {unknown}
     */
    public getValue(): unknown {
        const text = this._input.getValue();

        if (text === '') {
            if (this._optional) {
                return undefined;
            }

            if (this._nullable) {
                return null;
            }

            if (this._number) {
                throw new Error(`${this._path}: a number is required`);
            }

            return '';
        }

        if (this._number) {
            const num = Number(text);

            if (Number.isNaN(num)) {
                throw new Error(`${this._path}: "${text}" is not a number`);
            }

            return num;
        }

        return text;
    }

}