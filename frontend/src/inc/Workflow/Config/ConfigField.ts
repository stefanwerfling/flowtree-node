/**
 * One field of a generated config form.
 */
export interface ConfigField {

    /**
     * Element of the field (input incl. label).
     * @returns {JQuery}
     */
    getElement(): JQuery;

    /**
     * Value of the field; undefined = key not set. Throws an Error with the field path on invalid input.
     * @returns {unknown}
     */
    getValue(): unknown;

}