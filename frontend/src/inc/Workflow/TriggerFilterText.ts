// New: short text of a trigger filter (list of the workflows, subtitle in the editor)
import {I18n} from '../I18n/I18n';
import {ConditionConfigForm} from './Config/ConditionConfigForm';

/**
 * TriggerFilterText - a filter (Condition config) in a few words: one rule as "field operator value", more rules as
 * "n rules (all / any)"; empty for no filter.
 */
export class TriggerFilterText {

    /**
     * Longest text of one rule.
     */
    public static readonly MAX = 40;

    /**
     * Short text of a filter.
     * @param {unknown} filter
     * @returns {string}
     */
    public static short(filter: unknown): string {
        if (filter === null || typeof filter !== 'object') {
            return '';
        }

        const f = filter as Record<string, unknown>;

        if (!Array.isArray(f.rules)) {
            return TriggerFilterText.rule(f);
        }

        if (f.rules.length === 1 && typeof f.rules[0] === 'object' && f.rules[0] !== null && !('rules' in f.rules[0])) {
            return TriggerFilterText.rule(f.rules[0] as Record<string, unknown>);
        }

        return f.match === 'any' ? I18n.t('%d rules (any)', f.rules.length) : I18n.t('%d rules (all)', f.rules.length);
    }

    /**
     * One comparison ("body.status is equal to paid").
     * @param {Record<string, unknown>} rule
     * @returns {string}
     */
    public static rule(rule: Record<string, unknown>): string {
        const field = typeof rule.field === 'string' ? rule.field : '';
        const op = typeof rule.op === 'string' ? rule.op : '';
        let value = '';

        if (typeof rule.valueFrom === 'string' && rule.valueFrom !== '') {
            value = rule.valueFrom;
        } else if (rule.value !== undefined && !ConditionConfigForm.UNARY.includes(op)) {
            value = typeof rule.value === 'string' ? rule.value : JSON.stringify(rule.value);
        }

        const text = [field, ConditionConfigForm.operators()[op] ?? op, value].filter((p: string): boolean => p !== '').join(' ');

        return text.length > TriggerFilterText.MAX ? `${text.slice(0, TriggerFilterText.MAX - 1)}…` : text;
    }

}