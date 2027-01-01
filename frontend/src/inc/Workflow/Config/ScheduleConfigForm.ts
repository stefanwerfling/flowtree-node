// New: rule builder of the Schedule trigger (like the Schedule Trigger of n8n)
import {ConfigWidget, ScheduleUnit} from '@stefanwerfling/flowtree/schemas';
import {I18n} from '../../I18n/I18n';
import {EnumLabels} from '../EnumLabels';
import {ParamWidgets} from '../ParamWidgets';

/**
 * Editor of one rule.
 */
type RuleEditor = {
    element: JQuery;
    read(): Record<string, unknown>;
};

/**
 * ScheduleConfigForm - the rules of a Schedule as a list (the earliest due rule starts the process): unit, how many
 * units between runs, time of day, weekdays, day of the month or a cron expression, each shown only where it counts;
 * then the time zone and fixed start values.
 */
export class ScheduleConfigForm {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Schedule';

    /**
     * Root element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Read the config.
     * @protected
     */
    protected _read: () => Record<string, unknown>;

    /**
     * Constructor.
     * @param {Record<string, unknown>} config
     * @param {boolean} _readOnly
     * @param {ParamWidgets} _widgets
     */
    public constructor(config: Record<string, unknown>, protected readonly _readOnly: boolean, protected readonly _widgets: ParamWidgets = new ParamWidgets(undefined)) {
        const ro = _readOnly;

        this._element = jQuery('<div class="ft-schedule-form"/>');

        jQuery('<p class="text-body-secondary small mb-2"/>')
        .text(I18n.t('The process starts at every time one of the rules is due. Runs missed while the node was down are not repeated.'))
        .appendTo(this._element);

        // rules ------------------------------------------------------------------------------------------------------
        jQuery('<label class="form-label"/>').text(I18n.t('Rules')).appendTo(this._element);

        const list = jQuery('<div/>').appendTo(this._element);
        let editors: RuleEditor[] = [];
        const add = (editor: RuleEditor): void => {
            editors.push(editor);
            list.append(editor.element);

            editor.element.find('.ft-rule-remove').first().on('click', (): void => {
                editor.element.remove();
                editors = editors.filter((e: RuleEditor): boolean => e !== editor);
                this._element.trigger('change');
            });
        };

        const rules = Array.isArray(config.rules) ? config.rules.map((r: unknown): Record<string, unknown> => ParamWidgets.record(r)) : [];

        for (const rule of rules) {
            add(this._rule(rule));
        }

        if (!ro) {
            jQuery('<button type="button" class="btn btn-sm btn-outline-primary mb-3"/>')
            .append(jQuery('<i class="fa-solid fa-plus me-1" aria-hidden="true"/>'), document.createTextNode(I18n.t('Add rule')))
            .on('click', (): void => {
                add(this._rule({every: ScheduleUnit.days, hour: 7}));
                this._element.trigger('change');
            })
            .appendTo(this._element);
        }

        // time zone --------------------------------------------------------------------------------------------------
        const zoneBox = jQuery('<div class="mb-3"/>').appendTo(this._element);
        const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        const zone = jQuery('<input type="text" class="form-control" list="ft-schedule-zones"/>')
        .attr('placeholder', browserZone)
        .val(typeof config.timezone === 'string' ? config.timezone : '')
        .prop('readonly', ro);
        const zones = jQuery('<datalist id="ft-schedule-zones"/>');

        for (const name of ScheduleConfigForm.zones()) {
            zones.append(jQuery('<option/>').attr('value', name));
        }

        jQuery('<label class="form-label"/>').text(I18n.t('Time zone')).appendTo(zoneBox);
        zoneBox.append(zone, zones);
        jQuery('<div class="form-text"/>').text(I18n.t('IANA time zone, e.g. Europe/Berlin (empty: the time zone of the node).')).appendTo(zoneBox);

        // start values -----------------------------------------------------------------------------------------------
        const paramsBox = jQuery('<div class="mb-2"/>').appendTo(this._element);
        const params = _widgets.map(ConfigWidget.valueMap, ParamWidgets.record(config.params), ro);

        jQuery('<label class="form-label"/>').text(I18n.t('Start values')).appendTo(paramsBox);
        paramsBox.append(params.getElement());
        jQuery('<div class="form-text"/>').text(I18n.t('Fixed params of every started process; the planned time comes as schedule.at.')).appendTo(paramsBox);

        this._read = (): Record<string, unknown> => {
            const result: Record<string, unknown> = {rules: editors.map((e: RuleEditor): Record<string, unknown> => e.read())};
            const tz = `${zone.val() ?? ''}`.trim();
            const values = params.getValue();

            if (tz !== '') {
                result.timezone = tz;
            }

            if (Object.keys(values).length > 0) {
                result.params = values;
            }

            return result;
        };
    }

    /**
     * Known IANA time zones of the browser (a few common ones without Intl.supportedValuesOf).
     * @returns {string[]}
     */
    public static zones(): string[] {
        const intl = Intl as unknown as {supportedValuesOf?: (key: string) => string[];};

        return intl.supportedValuesOf?.('timeZone') ?? ['UTC', 'Europe/Berlin', 'Europe/London', 'America/New_York', 'Asia/Tokyo'];
    }

    /**
     * Fields a unit uses.
     * @param {string} unit
     * @returns {{interval: boolean; minute: boolean; hour: boolean; weekdays: boolean; day: boolean; cron: boolean}}
     */
    public static fieldsOf(unit: string): {interval: boolean; minute: boolean; hour: boolean; weekdays: boolean; day: boolean; cron: boolean;} {
        return {
            interval: [ScheduleUnit.seconds, ScheduleUnit.minutes, ScheduleUnit.hours, ScheduleUnit.days, ScheduleUnit.months].includes(unit as ScheduleUnit),
            minute: [ScheduleUnit.hours, ScheduleUnit.days, ScheduleUnit.weeks, ScheduleUnit.months].includes(unit as ScheduleUnit),
            hour: [ScheduleUnit.days, ScheduleUnit.weeks, ScheduleUnit.months].includes(unit as ScheduleUnit),
            weekdays: unit === ScheduleUnit.weeks,
            day: unit === ScheduleUnit.months,
            cron: unit === ScheduleUnit.cron
        };
    }

    /**
     * Root element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Config.
     * @returns {Record<string, unknown>}
     */
    public getValue(): Record<string, unknown> {
        return this._read();
    }

    /**
     * Editor of one rule.
     * @param {Record<string, unknown>} rule
     * @returns {RuleEditor}
     * @protected
     */
    protected _rule(rule: Record<string, unknown>): RuleEditor {
        const ro = this._readOnly;
        const element = jQuery('<div class="ft-schedule-rule border rounded p-2 mb-2"/>');
        const units = Object.values(ScheduleUnit) as string[];
        const unit = jQuery('<select class="form-select form-select-sm"/>').prop('disabled', ro);

        for (const value of units) {
            unit.append(jQuery('<option/>').attr('value', value).text(EnumLabels.label(value, units) ?? value));
        }

        unit.val(typeof rule.every === 'string' ? rule.every : ScheduleUnit.days);

        const num = (value: unknown, min: number, max: number, fallback: string): JQuery => jQuery('<input type="number" class="form-control form-control-sm"/>')
        .attr({min: min, max: max, placeholder: fallback})
        .val(typeof value === 'number' ? value : '')
        .prop('readonly', ro);
        const interval = num(rule.interval, 1, 1000, '1');
        const hour = num(rule.hour, 0, 23, '0');
        const minute = num(rule.minute, 0, 59, '0');
        // the hours unit shows only the minute
        const minuteOnly = num(rule.minute, 0, 59, '0');
        const day = num(rule.day, 1, 31, '1');
        const cron = jQuery('<input type="text" class="form-control form-control-sm font-monospace" placeholder="0 7 * * 1-5"/>')
        .val(typeof rule.cron === 'string' ? rule.cron : '')
        .prop('readonly', ro);
        const chosen = new Set(Array.isArray(rule.weekdays) ? rule.weekdays as number[] : []);
        const weekdays = jQuery('<div class="d-flex flex-wrap gap-2"/>');
        const dayNames = [I18n.t('Mo'), I18n.t('Tu'), I18n.t('We'), I18n.t('Th'), I18n.t('Fr'), I18n.t('Sa'), I18n.t('Su')];

        // Monday first, stored as 0 = Sunday
        for (let i = 0; i < 7; i++) {
            const value = (i + 1) % 7;

            weekdays.append(jQuery('<label class="form-check form-check-inline m-0"/>').append(
                jQuery('<input type="checkbox" class="form-check-input"/>').val(value).prop('checked', chosen.has(value)).prop('disabled', ro),
                jQuery('<span class="form-check-label small"/>').text(dayNames[i])
            ));
        }

        const row = (label: string, ...control: JQuery[]): JQuery => jQuery('<div class="row g-2 align-items-center mb-1"/>').append(
            jQuery('<div class="col-4 small text-body-secondary"/>').text(label),
            jQuery('<div class="col-8 d-flex gap-1 align-items-center"/>').append(...control)
        );
        const intervalRow = row(I18n.t('every'), interval);
        const timeRow = row(I18n.t('at'), hour, jQuery('<span/>').text(':'), minute);
        const minuteRow = row(I18n.t('at minute'), minuteOnly);
        const weekdaysRow = row(I18n.t('on'), weekdays);
        const dayRow = row(I18n.t('on day'), day);
        const cronRow = row(I18n.t('cron'), cron);

        const head = jQuery('<div class="d-flex gap-2 align-items-center mb-2"/>').append(unit);

        if (!ro) {
            head.append(jQuery('<button type="button" class="btn btn-sm btn-outline-danger ft-rule-remove"/>')
            .attr('title', I18n.t('Remove rule'))
            .append(jQuery('<i class="fa-solid fa-trash" aria-hidden="true"/>')));
        }

        element.append(head, intervalRow, timeRow, minuteRow, weekdaysRow, dayRow, cronRow);

        const show = (): void => {
            const unitValue = `${unit.val() ?? ''}`;
            const fields = ScheduleConfigForm.fieldsOf(unitValue);

            intervalRow.toggle(fields.interval);
            timeRow.toggle(fields.hour);
            minuteRow.toggle(fields.minute && !fields.hour);
            weekdaysRow.toggle(fields.weekdays);
            dayRow.toggle(fields.day);
            cronRow.toggle(fields.cron);
        };

        unit.on('change', show);
        show();

        const number = (input: JQuery): number | undefined => {
            const text = `${input.val() ?? ''}`.trim();

            return text === '' ? undefined : Number(text);
        };

        return {
            element: element,
            read: (): Record<string, unknown> => {
                const every = `${unit.val() ?? ScheduleUnit.days}`;
                const fields = ScheduleConfigForm.fieldsOf(every);
                const result: Record<string, unknown> = {every: every};
                const put = (key: string, used: boolean, value: number | undefined): void => {
                    if (used && value !== undefined) {
                        result[key] = value;
                    }
                };

                put('interval', fields.interval, number(interval));
                put('hour', fields.hour, number(hour));
                put('minute', fields.minute, number(fields.hour ? minute : minuteOnly));
                put('day', fields.day, number(day));

                if (fields.weekdays) {
                    result.weekdays = weekdays.find('input:checked').map((_i: number, el: HTMLElement): number => Number(jQuery(el).val())).get();
                }

                if (fields.cron) {
                    result.cron = `${cron.val() ?? ''}`.trim();
                }

                return result;
            }
        };
    }

}