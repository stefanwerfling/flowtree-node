import {Switch2} from 'bambooo';
import type {ConfigField} from './ConfigField';

/**
 * Required boolean field.
 */
export class ConfigFieldSwitch implements ConfigField {

    /**
     * Switch.
     * @protected
     */
    protected _switch: Switch2;

    /**
     * Constructor.
     * @param {unknown} value
     * @param {boolean} readOnly
     */
    public constructor(value: unknown, readOnly: boolean) {
        this._switch = new Switch2({enable: value === true, readOnly: readOnly});
    }

    /**
     * Element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._switch.getElement();
    }

    /**
     * Value.
     * @returns {unknown}
     */
    public getValue(): unknown {
        return this._switch.isEnable();
    }

}