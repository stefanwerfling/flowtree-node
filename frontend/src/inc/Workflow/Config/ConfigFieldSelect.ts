import {Select2, type SelectOption2} from 'bambooo';
import type {ConfigField} from './ConfigField';

/**
 * Choice field (enum, boolean with unset, equal constants). Option keys map to values.
 */
export class ConfigFieldSelect implements ConfigField {

    /**
     * Option key of "not set".
     */
    public static readonly UNSET = '\u0000unset';

    /**
     * Select.
     * @protected
     */
    protected _select: Select2;

    /**
     * Values by option key.
     * @protected
     */
    protected _values: Map<string, unknown> = new Map<string, unknown>();

    /**
     * Constructor.
     * @param {[string, unknown][]} choices label + value
     * @param {boolean} unset offer "not set" (undefined)
     * @param {unknown} value
     * @param {boolean} readOnly
     */
    public constructor(choices: [string, unknown][], unset: boolean, value: unknown, readOnly: boolean) {
        const options: SelectOption2[] = [];

        if (unset) {
            options.push({key: ConfigFieldSelect.UNSET, value: '- not set -'});
            this._values.set(ConfigFieldSelect.UNSET, undefined);
        }

        let selected = unset ? ConfigFieldSelect.UNSET : '';

        choices.forEach(([label, choice]: [string, unknown], index: number): void => {
            const key = `v${index}`;
            options.push({key: key, value: label});
            this._values.set(key, choice);

            if (choice === value || (selected === '' && index === 0)) {
                selected = key;
            }
        });

        this._select = new Select2({values: options, readOnly: readOnly});
        this._select.setSelectedValue(selected);
    }

    /**
     * Element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._select.getElement();
    }

    /**
     * Value.
     * @returns {unknown}
     */
    public getValue(): unknown {
        return this._values.get(this._select.getSelectedValue());
    }

}