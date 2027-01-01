// New: readable names of choices (enum values) in generated config forms
import {
    ConditionMatch,
    FormFieldType,
    JoinMerge,
    JoinMode,
    JoinRest,
    ScheduleUnit,
    TaskPriority
} from '@stefanwerfling/flowtree/schemas';
import {WebhookAuth, WebhookResponse} from 'flowtree-node-schemas';
import {I18n} from '../I18n/I18n';
import {ConditionConfigForm} from './Config/ConditionConfigForm';

/**
 * EnumLabels - names for people of the enum values of the basic entries. An enum is told apart by its full set of
 * values (two enums may share a value, e.g. "all" of ConditionMatch and JoinMode); unknown values stay as they are.
 */
export class EnumLabels {

    /**
     * Labels by the sorted values of an enum.
     * @protected
     */
    protected static _cache: Map<string, Record<string, string>> | null = null;

    /**
     * Key of a set of values.
     * @param {readonly string[]} values
     * @returns {string}
     */
    public static key(values: readonly string[]): string {
        return [...values].sort().join('\u0000');
    }

    /**
     * Label of a value of an enum (null: not known).
     * @param {string} value
     * @param {readonly string[]} values all values of the field
     * @returns {string|null}
     */
    public static label(value: string, values: readonly string[]): string | null {
        return EnumLabels._labels().get(EnumLabels.key(values))?.[value] ?? null;
    }

    /**
     * Value label function for bambooo VtsSchemaForm (valueLabelFn).
     * @returns {(path: string, value: string, values: string[]) => string|null}
     */
    public static fn(): (path: string, value: string, values: string[]) => string | null {
        return (_path: string, value: string, values: string[]): string | null => EnumLabels.label(value, values);
    }

    /**
     * Known enums (built once, in the language of the page).
     * @returns {Map<string, Record<string, string>>}
     * @protected
     */
    protected static _labels(): Map<string, Record<string, string>> {
        if (EnumLabels._cache !== null) {
            return EnumLabels._cache;
        }

        const list: Record<string, string>[] = [
            ConditionConfigForm.operators(),
            {
                [ConditionMatch.all]: I18n.t('all rules (and)'),
                [ConditionMatch.any]: I18n.t('at least one rule (or)')
            },
            {
                [JoinMode.all]: I18n.t('all branches'),
                [JoinMode.any]: I18n.t('the first branch'),
                [JoinMode.count]: I18n.t('a number of branches')
            },
            {
                [JoinMerge.array]: I18n.t('list of all values'),
                [JoinMerge.object]: I18n.t('merged into one object'),
                [JoinMerge.first]: I18n.t('values of the first branch')
            },
            {
                [JoinRest.cancel]: I18n.t('cancel the other branches'),
                [JoinRest.continue]: I18n.t('let the other branches go on')
            },
            {
                [TaskPriority.low]: I18n.t('low'),
                [TaskPriority.normal]: I18n.t('normal'),
                [TaskPriority.high]: I18n.t('high')
            },
            {
                [FormFieldType.text]: I18n.t('Text'),
                [FormFieldType.textarea]: I18n.t('Text (several lines)'),
                [FormFieldType.number]: I18n.t('Number'),
                [FormFieldType.boolean]: I18n.t('Yes/no'),
                [FormFieldType.date]: I18n.t('Date'),
                [FormFieldType.datetime]: I18n.t('Date and time'),
                [FormFieldType.select]: I18n.t('Choice'),
                [FormFieldType.multiselect]: I18n.t('Several choices'),
                [FormFieldType.user]: I18n.t('User'),
                [FormFieldType.info]: I18n.t('Info text'),
                [FormFieldType.file]: I18n.t('File')
            },
            {
                [ScheduleUnit.seconds]: I18n.t('every N seconds'),
                [ScheduleUnit.minutes]: I18n.t('every N minutes'),
                [ScheduleUnit.hours]: I18n.t('every N hours'),
                [ScheduleUnit.days]: I18n.t('every N days'),
                [ScheduleUnit.weeks]: I18n.t('weekly (weekdays)'),
                [ScheduleUnit.months]: I18n.t('every N months'),
                [ScheduleUnit.cron]: I18n.t('cron expression')
            },
            {
                [WebhookAuth.none]: I18n.t('none'),
                [WebhookAuth.header]: I18n.t('header token (credential)'),
                [WebhookAuth.basic]: I18n.t('basic auth (credential)')
            },
            {
                [WebhookResponse.immediately]: I18n.t('immediately (202 with the process id)'),
                [WebhookResponse.end]: I18n.t('when the process ends or waits'),
                [WebhookResponse.respond]: I18n.t('by a RespondWebhook entry')
            }
        ];

        EnumLabels._cache = new Map(list.map((labels: Record<string, string>): [string, Record<string, string>] => [EnumLabels.key(Object.keys(labels)), labels]));

        return EnumLabels._cache;
    }

}