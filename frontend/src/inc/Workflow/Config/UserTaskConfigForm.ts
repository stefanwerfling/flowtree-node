import {type FormDesignerProblem2, FormDesigner2, type FormFieldSpec2, FormRenderer2, SchemaFieldJson2, Switch2} from 'bambooo';
import {Role} from 'flowtree-node-schemas';
import {Html} from '../../Utils/Html';
import {JsonText} from '../../Utils/JsonText';
import {TaskFormat} from '../../Task/TaskFormat';
import {I18n} from '../../I18n/I18n';
import {ParamWidgets} from '../ParamWidgets';

/**
 * Row of a list editor: the inputs and the original object (keys the editor does not show are kept).
 */
type ListRow = {
    element: JQuery;
    read: () => Record<string, unknown>;
};

/**
 * Config form of the entry `UserTask`: title, description, priority, assignees, due, outcomes and a simple field
 * designer (bambooo FormDesigner with preview). Keys it does not know are kept; "Edit as JSON" shows the whole config.
 */
export class UserTaskConfigForm {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'UserTask';

    /**
     * Field types offered in the designer (file fields follow with a file storage).
     */
    public static readonly FIELD_TYPES: FormFieldSpec2['type'][] = ['text', 'textarea', 'number', 'boolean', 'date', 'datetime', 'select', 'multiselect', 'user', 'info'];

    /**
     * Outcome styles.
     */
    public static readonly STYLES = ['primary', 'success', 'danger', 'warning', 'info', 'secondary'];

    /**
     * Port name of an outcome (same rule as the entry).
     */
    public static readonly OUTCOME = /^[a-z][a-z0-9_-]*$/u;

    /**
     * Due units (seconds).
     */
    public static readonly UNITS: Readonly<Record<string, number>> = {minutes: 60, hours: 3600, days: 86400};

    /**
     * Element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Container of the form / the JSON field.
     * @protected
     */
    protected _container: JQuery;

    /**
     * JSON field while "Edit as JSON" is on.
     * @protected
     */
    protected _json: SchemaFieldJson2 | null = null;

    /**
     * Reads the form.
     * @protected
     */
    protected _read: () => Record<string, unknown> = (): Record<string, unknown> => ({});

    /**
     * Constructor.
     * @param {Record<string, unknown>} config
     * @param {boolean} _readOnly
     * @param {ParamWidgets} _widgets value pickers fed with the params of the entry
     */
    public constructor(config: Record<string, unknown>, protected readonly _readOnly: boolean, protected readonly _widgets: ParamWidgets = new ParamWidgets(undefined)) {
        this._element = jQuery('<div/>');

        const switchBox = jQuery('<div class="d-flex justify-content-end mb-2"/>').appendTo(this._element);

        this._container = jQuery('<div/>').appendTo(this._element);
        this._build(structuredClone(config));

        const rawSwitch = new Switch2({label: I18n.t('Edit as JSON')});

        rawSwitch.getElement().addClass('ft-small');
        rawSwitch.appendTo(switchBox);
        rawSwitch.setChangeFn((raw: boolean): void => {
            let value: Record<string, unknown>;

            try {
                value = this.getValue();
            } catch (e) {
                window.alert(e instanceof Error ? e.message : String(e));
                rawSwitch.getElement().find('input').prop('checked', !raw);
                return;
            }

            if (raw) {
                this._container.empty();
                this._json = new SchemaFieldJson2('config', false, value, this._readOnly, 20);
                this._container.append(this._json.getElement());
            } else {
                this._json = null;
                this._build(value);
            }
        });
    }

    /**
     * Element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Config (throws on invalid input).
     * @returns {Record<string, unknown>}
     */
    public getValue(): Record<string, unknown> {
        if (this._json !== null) {
            const value = this._json.getValue();

            if (!JsonText.isObject(value)) {
                throw new Error(`config: ${I18n.t('a JSON object {...} is expected')}`);
            }

            return value;
        }

        return this._read();
    }

    /**
     * Build the form for a config.
     * @param {Record<string, unknown>} config
     * @protected
     */
    protected _build(config: Record<string, unknown>): void {
        const box = this._container.empty();
        const ro = this._readOnly;
        const str = (v: unknown): string => typeof v === 'string' ? v : '';
        const obj = (v: unknown): Record<string, unknown> => JsonText.isObject(v) ? v : {};
        const list = (v: unknown): unknown[] => Array.isArray(v) ? v : [];

        // general --------------------------------------------------------------------------------------------------
        UserTaskConfigForm._section(box, I18n.t('Task'), I18n.t('Title and description can contain values of the process: insert them with the {{ }} button or by typing {{.'));

        const title = this._widgets.template(str(config.title), false, ro, I18n.t('e.g. Approve the order'));
        const description = this._widgets.template(str(config.description), true, ro);
        const priority = UserTaskConfigForm._select(['', 'low', 'normal', 'high'], str(config.priority), ro, I18n.t('normal'), {low: TaskFormat.priorityLabel('low'), normal: TaskFormat.priorityLabel('normal'), high: TaskFormat.priorityLabel('high')});
        const resultKey = UserTaskConfigForm._input(str(config.resultKey), ro, 'task');
        const claim = jQuery('<input type="checkbox" class="form-check-input"/>').prop('checked', config.claim !== false).prop('disabled', ro);

        UserTaskConfigForm._row(box, I18n.t('Title'), title.getElement());
        UserTaskConfigForm._row(box, I18n.t('Description'), description.getElement());

        const grid = jQuery('<div class="row g-3 mb-3"/>').appendTo(box);

        UserTaskConfigForm._col(grid, I18n.t('Priority'), priority);
        UserTaskConfigForm._col(grid, I18n.t('Result key'), resultKey, I18n.t('Param key of the submission.'));
        UserTaskConfigForm._col(grid, I18n.t('Claim'), jQuery('<div class="form-check form-switch mt-2"/>').append(claim, jQuery('<label class="form-check-label"/>').text(I18n.t('required with several candidates'))));

        // assignees ------------------------------------------------------------------------------------------------
        const assignees = obj(config.assignees);

        UserTaskConfigForm._section(box, I18n.t('Assignees'), I18n.t('Nobody named: every user with task rights may work on it.'));

        const users = UserTaskConfigForm._input(list(assignees.users).join(', '), ro, I18n.t('user names, comma separated'));
        const groups = UserTaskConfigForm._input(list(assignees.groups).join(', '), ro, I18n.t('group names, comma separated'));
        const expression = this._widgets.template(str(assignees.expression), false, ro);
        const roles = jQuery('<div class="d-flex flex-wrap gap-3"/>');
        const roleSet = new Set(list(assignees.roles).map(String));

        for (const role of Object.values(Role)) {
            const id = `ft-ut-role-${role}`;

            jQuery('<div class="form-check"/>').append(
                jQuery('<input type="checkbox" class="form-check-input"/>').attr('id', id).val(role).prop('checked', roleSet.has(role)).prop('disabled', ro),
                jQuery('<label class="form-check-label"/>').attr('for', id).text(role)
            ).appendTo(roles);
        }

        UserTaskConfigForm._row(box, I18n.t('Users'), users);
        UserTaskConfigForm._row(box, I18n.t('Groups'), groups);
        UserTaskConfigForm._row(box, I18n.t('Roles'), roles);
        UserTaskConfigForm._row(box, I18n.t('Users from params'), expression.getElement(), I18n.t('Text template giving user names (comma separated).'));

        // due ------------------------------------------------------------------------------------------------------
        const due = obj(config.due);

        UserTaskConfigForm._section(box, I18n.t('Due'), I18n.t('With a due time the entry gets a "timeout" port; the task expires then.'));

        let mode = '';

        if (typeof due.seconds === 'number') {
            mode = 'after';
        } else if (typeof due.until === 'number') {
            mode = 'until';
        } else if (typeof due.param === 'string') {
            mode = 'param';
        }

        const dueMode = UserTaskConfigForm._select(['', 'after', 'until', 'param'], mode, ro, I18n.t('no due time'), {after: I18n.t('after'), until: I18n.t('until'), param: I18n.t('param')});
        const unitOf = (seconds: number): string => ['days', 'hours', 'minutes'].find((u: string): boolean => seconds % (UserTaskConfigForm.UNITS[u] ?? 1) === 0) ?? 'minutes';
        const seconds = typeof due.seconds === 'number' ? due.seconds : 0;
        const unit = seconds > 0 ? unitOf(seconds) : 'days';
        const amount = UserTaskConfigForm._input(seconds > 0 ? `${seconds / (UserTaskConfigForm.UNITS[unit] ?? 1)}` : '', ro, '1').attr('type', 'number').attr('min', '0');
        const amountUnit = UserTaskConfigForm._select(Object.keys(UserTaskConfigForm.UNITS), unit, ro, '', {minutes: I18n.t('minutes'), hours: I18n.t('hours'), days: I18n.t('days')});
        const until = jQuery('<input type="datetime-local" class="form-control"/>').prop('readonly', ro)
        .val(typeof due.until === 'number' ? FormRenderer2.toDateTimeInput(due.until) : '');
        const param = this._widgets.path(str(due.param), ro, I18n.t('e.g. deadline'));
        const dueRow = jQuery('<div class="row g-2 mb-3 align-items-center"/>').appendTo(box);

        jQuery('<div class="col-md-3"/>').append(dueMode).appendTo(dueRow);

        const after = jQuery('<div class="col-md-5 d-flex gap-2"/>').append(amount, amountUnit).appendTo(dueRow);
        const untilCol = jQuery('<div class="col-md-5"/>').append(until).appendTo(dueRow);
        const paramCol = jQuery('<div class="col-md-5"/>').append(param.getElement()).appendTo(dueRow);
        const showDue = (): void => {
            const m = `${dueMode.val()}`;

            after.toggleClass('d-none', m !== 'after');
            untilCol.toggleClass('d-none', m !== 'until');
            paramCol.toggleClass('d-none', m !== 'param');
        };

        dueMode.on('change', showDue);
        showDue();

        // outcomes -------------------------------------------------------------------------------------------------
        UserTaskConfigForm._section(box, I18n.t('Outcomes'), I18n.t('One button and one output port each. None: "done".'));

        const outcomes = this._listEditor(box, list(config.outcomes).map(obj), [I18n.t('Port'), I18n.t('Label'), I18n.t('Style'), I18n.t('Check form'), ''], (item: Record<string, unknown>): ListRow => {
            const id = UserTaskConfigForm._input(str(item.id), ro, 'approve');
            const label = UserTaskConfigForm._input(str(item.label), ro, I18n.t('Approve'));
            const style = UserTaskConfigForm._select(['', ...UserTaskConfigForm.STYLES], str(item.style), ro, 'primary');
            const check = jQuery('<input type="checkbox" class="form-check-input"/>').prop('checked', item.validate !== false).prop('disabled', ro);

            return {
                element: UserTaskConfigForm._cells([id, label, style, jQuery('<div class="form-check form-switch"/>').append(check)]),
                read: (): Record<string, unknown> => {
                    const value: Record<string, unknown> = {...item, id: `${id.val()}`.trim(), label: `${label.val()}`.trim()};

                    UserTaskConfigForm._setOrDelete(value, 'style', `${style.val()}` === '' ? undefined : `${style.val()}`);
                    UserTaskConfigForm._setOrDelete(value, 'validate', check.prop('checked') === true ? undefined : false);

                    return value;
                }
            };
        }, (): Record<string, unknown> => ({id: '', label: ''}));

        // form fields ----------------------------------------------------------------------------------------------
        const form = obj(config.form);

        UserTaskConfigForm._section(box, I18n.t('Form fields'), I18n.t('The values are stored as params[resultKey].values; select a field to edit it.'));

        const designer = new FormDesigner2({
            fields: list(form.fields).map(obj) as FormFieldSpec2[],
            types: UserTaskConfigForm.FIELD_TYPES,
            readOnly: ro
        });

        designer.getElement().addClass('mb-3');
        designer.appendTo(box);

        // read -----------------------------------------------------------------------------------------------------
        const known = ['title', 'description', 'priority', 'resultKey', 'claim', 'assignees', 'due', 'outcomes', 'form'];

        this._read = (): Record<string, unknown> => {
            const result: Record<string, unknown> = {};

            for (const [k, v] of Object.entries(config)) {
                if (!known.includes(k)) {
                    result[k] = v;
                }
            }

            result.title = title.getValue().trim();

            if (result.title === '') {
                throw new Error(I18n.t('Task: the title is required.'));
            }

            UserTaskConfigForm._setOrDelete(result, 'description', description.getValue().trim() === '' ? undefined : description.getValue());
            UserTaskConfigForm._setOrDelete(result, 'priority', `${priority.val()}` === '' ? undefined : `${priority.val()}`);
            UserTaskConfigForm._setOrDelete(result, 'resultKey', `${resultKey.val()}`.trim() === '' ? undefined : `${resultKey.val()}`.trim());
            UserTaskConfigForm._setOrDelete(result, 'claim', claim.prop('checked') === true ? undefined : false);

            // assignees
            const a: Record<string, unknown> = {...assignees};

            UserTaskConfigForm._setOrDelete(a, 'users', UserTaskConfigForm.splitList(`${users.val()}`));
            UserTaskConfigForm._setOrDelete(a, 'groups', UserTaskConfigForm.splitList(`${groups.val()}`));

            const pickedRoles = roles.find('input:checked').toArray().map((el: HTMLElement): string => `${jQuery(el).val()}`);

            UserTaskConfigForm._setOrDelete(a, 'roles', pickedRoles.length === 0 ? undefined : pickedRoles);
            UserTaskConfigForm._setOrDelete(a, 'expression', expression.getValue().trim() === '' ? undefined : expression.getValue().trim());
            UserTaskConfigForm._setOrDelete(result, 'assignees', Object.keys(a).length === 0 ? undefined : a);

            // due
            result.due = UserTaskConfigForm._readDue(`${dueMode.val()}`, `${amount.val()}`, `${amountUnit.val()}`, `${until.val()}`, param.getValue());
            UserTaskConfigForm._setOrDelete(result, 'due', result.due);

            // outcomes
            const outcomeList = outcomes();
            const ids = new Set<string>();

            for (const outcome of outcomeList) {
                const id = `${outcome.id}`;

                if (!UserTaskConfigForm.OUTCOME.test(id)) {
                    throw new Error(I18n.t('Outcomes: "%s" is not a port name (lower case letters, digits, _, -).', id));
                }

                if (id === 'timeout' || id === 'error') {
                    throw new Error(I18n.t('Outcomes: "%s" is reserved.', id));
                }

                if (ids.has(id)) {
                    throw new Error(I18n.t('Outcomes: "%s" is used twice.', id));
                }

                if (outcome.label === '') {
                    outcome.label = id;
                }

                ids.add(id);
            }

            UserTaskConfigForm._setOrDelete(result, 'outcomes', outcomeList.length === 0 ? undefined : outcomeList);

            // form
            const fieldList = designer.getFields();
            const problem: FormDesignerProblem2 | undefined = designer.validate()[0];

            if (problem !== undefined) {
                throw new Error(`${I18n.t('Form fields')}: ${problem.key === '' ? `#${problem.index + 1}` : problem.key}: ${problem.message}.`);
            }

            UserTaskConfigForm._setOrDelete(result, 'form', fieldList.length === 0 ? undefined : {...form, fields: fieldList});

            return result;
        };
    }

    /**
     * Editable list (add, remove, move up).
     * @param {JQuery} target
     * @param {Record<string, unknown>[]} items
     * @param {string[]} headers
     * @param {Function} row
     * @param {Function} create
     * @returns {Function} reads the list
     * @protected
     */
    protected _listEditor(
        target: JQuery,
        items: Record<string, unknown>[],
        headers: string[],
        row: (item: Record<string, unknown>) => ListRow,
        create: () => Record<string, unknown>
    ): () => Record<string, unknown>[] {
        const table = jQuery('<table class="table table-sm align-middle mb-2"/>').appendTo(target);
        const head = jQuery('<tr/>').appendTo(jQuery('<thead/>').appendTo(table));
        const body = jQuery('<tbody/>').appendTo(table);
        const rows: ListRow[] = [];

        for (const h of headers) {
            jQuery('<th class="small fw-normal text-body-secondary"/>').text(h).appendTo(head);
        }

        const add = (item: Record<string, unknown>): void => {
            const r = row(item);
            const actions = jQuery('<td class="text-end text-nowrap"/>').appendTo(r.element);

            rows.push(r);
            r.element.appendTo(body);

            if (this._readOnly) {
                return;
            }

            jQuery('<button type="button" class="btn btn-sm btn-link px-1"/>').attr('title', I18n.t('Move up')).append(Html.icon('fa-arrow-up')).appendTo(actions).on('click', (): void => {
                const i = rows.indexOf(r);

                if (i > 0) {
                    rows.splice(i, 1);
                    rows.splice(i - 1, 0, r);
                    r.element.insertBefore(rows[i]?.element ?? r.element);
                }
            });

            jQuery('<button type="button" class="btn btn-sm btn-link px-1 text-danger"/>').attr('title', I18n.t('Remove')).append(Html.icon('fa-trash')).appendTo(actions).on('click', (): void => {
                rows.splice(rows.indexOf(r), 1);
                r.element.remove();
            });
        };

        for (const item of items) {
            add(item);
        }

        if (!this._readOnly) {
            jQuery('<button type="button" class="btn btn-sm btn-outline-primary mb-3"/>').append(Html.icon('fa-plus'), ' ', I18n.t('Add')).appendTo(target).on('click', (): void => {
                add(create());
            });
        }

        return (): Record<string, unknown>[] => rows.map((r: ListRow): Record<string, unknown> => r.read());
    }

    /**
     * Comma separated list (empty: undefined).
     * @param {string} text
     * @returns {string[]|undefined}
     */
    public static splitList(text: string): string[] | undefined {
        const result = text.split(',').map((s: string): string => s.trim()).filter((s: string): boolean => s !== '');

        return result.length === 0 ? undefined : [...new Set(result)];
    }

    /**
     * Due config of the inputs.
     * @param {string} mode
     * @param {string} amount
     * @param {string} unit
     * @param {string} until
     * @param {string} param
     * @returns {Record<string, unknown>|undefined}
     * @protected
     */
    protected static _readDue(mode: string, amount: string, unit: string, until: string, param: string): Record<string, unknown> | undefined {
        switch (mode) {
            case 'after': {
                const n = Number(amount);

                if (amount.trim() === '' || !Number.isFinite(n) || n <= 0) {
                    throw new Error(I18n.t('Due: enter a positive duration.'));
                }

                return {seconds: Math.round(n * (UserTaskConfigForm.UNITS[unit] ?? 1))};
            }

            case 'until': {
                const ms = new Date(until).getTime();

                if (until === '' || Number.isNaN(ms)) {
                    throw new Error(I18n.t('Due: enter a date and time.'));
                }

                return {until: ms};
            }

            case 'param':
                if (param.trim() === '') {
                    throw new Error(I18n.t('Due: enter a param path.'));
                }

                return {param: param.trim()};

            default:
                return undefined;
        }
    }

    /**
     * Section heading.
     * @param {JQuery} target
     * @param {string} title
     * @param {string} help
     * @protected
     */
    protected static _section(target: JQuery, title: string, help: string): void {
        jQuery('<h6 class="mt-3 mb-1"/>').text(title).appendTo(target);
        jQuery('<div class="form-text mt-0 mb-2"/>').text(help).appendTo(target);
    }

    /**
     * Labeled row.
     * @param {JQuery} target
     * @param {string} label
     * @param {JQuery} content
     * @param {string} [help]
     * @protected
     */
    protected static _row(target: JQuery, label: string, content: JQuery, help?: string): void {
        const group = jQuery('<div class="mb-3"/>').appendTo(target);

        group.append(jQuery('<label class="form-label"/>').text(label), content);

        if (help !== undefined) {
            group.append(jQuery('<div class="form-text"/>').text(help));
        }
    }

    /**
     * Labeled grid column.
     * @param {JQuery} grid
     * @param {string} label
     * @param {JQuery} content
     * @param {string} [help]
     * @protected
     */
    protected static _col(grid: JQuery, label: string, content: JQuery, help?: string): void {
        UserTaskConfigForm._row(jQuery('<div class="col-md-4"/>').appendTo(grid), label, content, help);
    }

    /**
     * Table row of inputs.
     * @param {JQuery[]} inputs
     * @returns {JQuery}
     * @protected
     */
    protected static _cells(inputs: JQuery[]): JQuery {
        const tr = jQuery('<tr/>');

        for (const input of inputs) {
            jQuery('<td/>').append(input).appendTo(tr);
        }

        return tr;
    }

    /**
     * Text input.
     * @param {string} value
     * @param {boolean} readOnly
     * @param {string} [placeholder]
     * @returns {JQuery}
     * @protected
     */
    protected static _input(value: string, readOnly: boolean, placeholder: string = ''): JQuery {
        return jQuery('<input type="text" class="form-control form-control-sm"/>').val(value).attr('placeholder', placeholder).prop('readonly', readOnly);
    }

    /**
     * Select ('' = empty option with the placeholder text).
     * @param {string[]} values
     * @param {string} value
     * @param {boolean} readOnly
     * @param {string} [empty]
     * @param {Record<string, string>} [labels] shown text per value (default: the value)
     * @returns {JQuery}
     * @protected
     */
    protected static _select(values: string[], value: string, readOnly: boolean, empty: string = '', labels: Readonly<Record<string, string>> = {}): JQuery {
        const select = jQuery('<select class="form-select form-select-sm"/>').prop('disabled', readOnly);

        for (const v of values) {
            jQuery('<option/>').val(v).text(v === '' ? empty : labels[v] ?? v).appendTo(select);
        }

        if (value !== '' && !values.includes(value)) {
            jQuery('<option/>').val(value).text(value).appendTo(select);
        }

        select.val(value);

        return select;
    }

    /**
     * Set a key, or delete it for undefined.
     * @param {Record<string, unknown>} target
     * @param {string} key
     * @param {unknown} value
     * @protected
     */
    protected static _setOrDelete(target: Record<string, unknown>, key: string, value: unknown): void {
        if (value === undefined) {
            delete target[key];
        } else {
            target[key] = value;
        }
    }

}