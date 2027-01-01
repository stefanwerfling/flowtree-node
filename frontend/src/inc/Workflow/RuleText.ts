// New: rules (Condition config) in a few words: trigger filters, Condition, Switch, Filter (list, subtitles)
import {I18n} from '../I18n/I18n';
import {ConditionConfigForm} from './Config/ConditionConfigForm';

/**
 * RuleText - rules (a Condition config) in a few words: one rule as "field operator value", more rules as
 * "n rules (all / any)"; empty for none. Used for trigger filters, Condition, Switch and Filter.
 */
export class RuleText {

    /**
     * Longest text of one rule.
     */
    public static readonly MAX = 40;

    /**
     * Short text of rules (one comparison or {match, rules}).
     * @param {unknown} rules
     * @returns {string}
     */
    public static short(rules: unknown): string {
        if (rules === null || typeof rules !== 'object') {
            return '';
        }

        const f = rules as Record<string, unknown>;

        if (!Array.isArray(f.rules) && typeof f.field !== 'string') {
            return '';
        }

        if (!Array.isArray(f.rules)) {
            return RuleText.rule(f);
        }

        if (f.rules.length === 1 && typeof f.rules[0] === 'object' && f.rules[0] !== null && !('rules' in f.rules[0])) {
            return RuleText.rule(f.rules[0] as Record<string, unknown>);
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

        return text.length > RuleText.MAX ? `${text.slice(0, RuleText.MAX - 1)}…` : text;
    }

    /**
     * Short text of a Switch: the field and the number of cases, or the cases with own rules.
     * @param {unknown} config
     * @returns {string}
     */
    public static switchText(config: unknown): string {
        const c = config !== null && typeof config === 'object' ? config as Record<string, unknown> : {};
        const cases = Array.isArray(c.cases) ? c.cases.length : 0;

        if (cases === 0) {
            return '';
        }

        const count = cases === 1 ? I18n.t('1 case') : I18n.t('%d cases', cases);

        return typeof c.field === 'string' && c.field !== '' ? `${c.field} (${count})` : count;
    }

}