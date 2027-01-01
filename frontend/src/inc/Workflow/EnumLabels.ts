// New: readable names of choices (enum values) in generated config forms
import {
    ConditionMatch,
    FormFieldType,
    JoinMerge,
    JoinMode,
    JoinRest,
    DateOperation,
    DateRound,
    DateUnit,
    DebugLevel,
    GlobalDataMode,
    JsonMode,
    LimitFrom,
    ScheduleUnit,
    SortDirection,
    SortKind,
    TaskPriority,
    TextOperation
} from '@stefanwerfling/flowtree/schemas';
import {NotifyLevel, WebhookAuth, WebhookResponse} from 'flowtree-node-schemas';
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
                [SortDirection.asc]: I18n.t('ascending'),
                [SortDirection.desc]: I18n.t('descending')
            },
            {
                [SortKind.auto]: I18n.t('automatic'),
                [SortKind.number]: I18n.t('as numbers'),
                [SortKind.text]: I18n.t('as texts'),
                [SortKind.date]: I18n.t('as dates')
            },
            {
                [NotifyLevel.info]: I18n.t('information'),
                [NotifyLevel.success]: I18n.t('success'),
                [NotifyLevel.warning]: I18n.t('warning'),
                [NotifyLevel.danger]: I18n.t('danger')
            },
            {
                [LimitFrom.first]: I18n.t('the first ones'),
                [LimitFrom.last]: I18n.t('the last ones')
            },
            {
                [JsonMode.parse]: I18n.t('JSON text to data'),
                [JsonMode.stringify]: I18n.t('data to JSON text')
            },
            {
                [DebugLevel.severe]: I18n.t('severe'),
                [DebugLevel.warning]: I18n.t('warning'),
                [DebugLevel.info]: I18n.t('information'),
                [DebugLevel.config]: I18n.t('configuration'),
                [DebugLevel.fine]: I18n.t('detail')
            },
            {
                [GlobalDataMode.set]: I18n.t('store params as global values'),
                [GlobalDataMode.get]: I18n.t('read global values into the params'),
                [GlobalDataMode.delete]: I18n.t('delete global values')
            },
            {
                [TextOperation.between]: I18n.t('part between two texts'),
                [TextOperation.replace]: I18n.t('replace'),
                [TextOperation.upper]: I18n.t('upper case'),
                [TextOperation.lower]: I18n.t('lower case'),
                [TextOperation.capitalize]: I18n.t('capitalize words'),
                [TextOperation.trim]: I18n.t('trim spaces'),
                [TextOperation.match]: I18n.t('matches (yes / no)'),
                [TextOperation.extract]: I18n.t('extract'),
                [TextOperation.split]: I18n.t('split into a list'),
                [TextOperation.join]: I18n.t('join a list'),
                [TextOperation.length]: I18n.t('length')
            },
            {
                [DateOperation.now]: I18n.t('now'),
                [DateOperation.add]: I18n.t('add'),
                [DateOperation.subtract]: I18n.t('subtract'),
                [DateOperation.format]: I18n.t('format'),
                [DateOperation.parts]: I18n.t('parts (year, month, ...)'),
                [DateOperation.between]: I18n.t('time between two dates'),
                [DateOperation.round]: I18n.t('round'),
                [DateOperation.info]: I18n.t('info (weekend, holiday)')
            },
            {
                [DateUnit.milliseconds]: I18n.t('milliseconds'),
                [DateUnit.seconds]: I18n.t('seconds'),
                [DateUnit.minutes]: I18n.t('minutes'),
                [DateUnit.hours]: I18n.t('hours'),
                [DateUnit.days]: I18n.t('days'),
                [DateUnit.weeks]: I18n.t('weeks'),
                [DateUnit.months]: I18n.t('months'),
                [DateUnit.years]: I18n.t('years')
            },
            {
                [DateRound.down]: I18n.t('down'),
                [DateRound.up]: I18n.t('up'),
                [DateRound.nearest]: I18n.t('to the nearest')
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