import {I18n} from '../I18n/I18n';

/**
 * JSON text fields: format and parse.
 */
export class JsonText {

    /**
     * Pretty JSON, empty string for undefined.
     * @param {unknown} value
     * @returns {string}
     */
    public static format(value: unknown): string {
        if (value === undefined) {
            return '';
        }

        return JSON.stringify(value, null, 2);
    }

    /**
     * Parse JSON (throws Error with the field name).
     * @param {string} text
     * @param {string} field
     * @returns {unknown}
     */
    public static parse(text: string, field: string): unknown {
        try {
            return JSON.parse(text);
        } catch (e) {
            throw new Error(I18n.t('%s: invalid JSON (%s)', field, e instanceof Error ? e.message : String(e)), {cause: e});
        }
    }

    /**
     * Parse a JSON object (empty text: empty object).
     * @param {string} text
     * @param {string} field
     * @returns {Record<string, unknown>}
     */
    public static parseObject(text: string, field: string): Record<string, unknown> {
        if (text.trim() === '') {
            return {};
        }

        const value = JsonText.parse(text, field);

        if (!JsonText.isObject(value)) {
            throw new Error(`${field}: ${I18n.t('a JSON object {...} is expected')}`);
        }

        return value;
    }

    /**
     * Plain object check.
     * @param {unknown} value
     * @returns {boolean}
     */
    public static isObject(value: unknown): value is Record<string, unknown> {
        return typeof value === 'object' && value !== null && !Array.isArray(value);
    }

}