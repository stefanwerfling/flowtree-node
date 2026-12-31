import {type FormDesignerProblem2, FormDesigner2, type FormFieldSpec2, SchemaFieldJson2, Switch2} from 'bambooo';
import {JsonText} from '../../Utils/JsonText';
import {UserTaskConfigForm} from './UserTaskConfigForm';
import {I18n} from '../../I18n/I18n';

/**
 * Config form of the `Start` entry: the optional start form (bambooo FormDesigner) and the text above it. People
 * with a start permission fill it in on the home page; its values become the start params. Unknown keys are kept;
 * "Edit as JSON" shows the raw config.
 */
export class StartConfigForm {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Start';

    /**
     * Element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Form container.
     * @protected
     */
    protected _container: JQuery;

    /**
     * Raw JSON editor (raw mode).
     * @protected
     */
    protected _json: SchemaFieldJson2 | null = null;

    /**
     * Read the form (throws on invalid input).
     * @protected
     */
    protected _read: () => Record<string, unknown> = (): Record<string, unknown> => ({});

    /**
     * Constructor.
     * @param {Record<string, unknown>} config
     * @param {boolean} _readOnly
     */
    public constructor(config: Record<string, unknown>, protected readonly _readOnly: boolean) {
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
                this._json = new SchemaFieldJson2('config', false, value, this._readOnly, 16);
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
        const form = JsonText.isObject(config.form) ? config.form : {};
        const fields = Array.isArray(form.fields) ? form.fields : [];

        jQuery('<div class="form-text mt-0 mb-3"/>').text(
            I18n.t('Shown on the home page to people who may start this workflow (start permissions of the workflow). The values become the start params; API, schedules and sub-workflows pass their params unchecked.')
        ).appendTo(box);

        const description = jQuery('<textarea class="form-control" rows="3"/>').val(typeof config.description === 'string' ? config.description : '').prop('readonly', ro);
        const group = jQuery('<div class="mb-3"/>').appendTo(box);

        group.append(jQuery('<label class="form-label"/>').text(I18n.t('Text above the form')), description);
        group.append(jQuery('<div class="form-text"/>').text(I18n.t('Plain text, e.g. what happens after the start.')));

        jQuery('<h6 class="mt-3 mb-1"/>').text(I18n.t('Start form')).appendTo(box);
        jQuery('<div class="form-text mt-0 mb-2"/>').text(I18n.t('Without fields the workflow starts after a confirmation.')).appendTo(box);

        const designer = new FormDesigner2({
            fields: fields.map((f: unknown): Record<string, unknown> => JsonText.isObject(f) ? f : {}) as FormFieldSpec2[],
            types: UserTaskConfigForm.FIELD_TYPES,
            readOnly: ro
        });

        designer.getElement().addClass('mb-3');
        designer.appendTo(box);

        this._read = (): Record<string, unknown> => {
            const result: Record<string, unknown> = {...config};
            const text = `${description.val()}`.trim();

            if (text === '') {
                delete result.description;
            } else {
                result.description = `${description.val()}`;
            }

            const problem: FormDesignerProblem2 | undefined = designer.validate()[0];

            if (problem !== undefined) {
                throw new Error(`${I18n.t('Start form')}: ${problem.key === '' ? `#${problem.index + 1}` : problem.key}: ${problem.message}.`);
            }

            const list = designer.getFields();

            if (list.length === 0) {
                delete result.form;
            } else {
                result.form = {...form, fields: list};
            }

            return result;
        };
    }

}