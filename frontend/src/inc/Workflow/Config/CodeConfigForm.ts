// New: form of the Code entry of the plugin flowtree-plugin-code (code editor, result, limits)
import {I18n} from '../../I18n/I18n';
import {ParamWidgets} from '../ParamWidgets';

/**
 * CodeConfigForm - the JavaScript in a monospace editor (Tab indents), the names of the params of the test run as a
 * hint, where a returned value goes, time and memory limit.
 */
export class CodeConfigForm {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Code';

    /**
     * Indent of the Tab key.
     */
    public static readonly INDENT = '    ';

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
     * @param {boolean} readOnly
     * @param {ParamWidgets} widgets
     */
    public constructor(config: Record<string, unknown>, readOnly: boolean, widgets: ParamWidgets = new ParamWidgets(undefined)) {
        const ro = readOnly;
        const row = (label: string, control: JQuery, help?: string): void => {
            const box = jQuery('<div class="mb-3"/>').appendTo(this._element);

            jQuery('<label class="form-label"/>').text(label).appendTo(box);
            box.append(control);

            if (help !== undefined) {
                jQuery('<div class="form-text"/>').text(help).appendTo(box);
            }
        };
        const number = (value: unknown, placeholder: string, min: number, max: number): JQuery => jQuery('<input type="number" class="form-control"/>')
        .attr({placeholder: placeholder, min: min, max: max})
        .val(typeof value === 'number' ? value : '')
        .prop('readonly', ro);

        this._element = jQuery('<div class="ft-code-form"/>');

        const code = jQuery('<textarea class="form-control ft-mono ft-code-editor" rows="14" spellcheck="false" wrap="off"/>')
        .val(typeof config.code === 'string' ? config.code : '')
        .attr('placeholder', 'params.total = params.items.reduce((sum, i) => sum + i.price, 0);')
        .prop('readonly', ro)
        .on('keydown', (e: JQuery.KeyDownEvent): void => {
            if (e.key !== 'Tab' || ro) {
                return;
            }

            const area = e.currentTarget as HTMLTextAreaElement;
            const start = area.selectionStart;

            e.preventDefault();
            area.setRangeText(CodeConfigForm.INDENT, start, area.selectionEnd, 'end');
        });

        row(I18n.t('Code'), code, I18n.t('Body of an async function (params, console): change params or return new params. No modules, files, network or timers.'));

        const result = widgets.path(typeof config.resultParam === 'string' ? config.resultParam : '', ro, I18n.t('empty: the code returns the params'), true);
        const timeout = number(config.timeoutMs, '5000', 1, 60000);
        const memory = number(config.memoryMb, '64', 16, 512);

        row(I18n.t('Result to'), result.getElement(), I18n.t('With a path any returned value (also a list) goes there.'));

        const limits = jQuery('<div class="row g-2 mb-2"/>').appendTo(this._element);

        limits.append(
            jQuery('<div class="col-6"/>').append(jQuery('<label class="form-label"/>').text(I18n.t('Time limit (ms)')), timeout),
            jQuery('<div class="col-6"/>').append(jQuery('<label class="form-label"/>').text(I18n.t('Memory (MB)')), memory)
        );

        this._read = (): Record<string, unknown> => {
            const out: Record<string, unknown> = {code: `${code.val() ?? ''}`};
            const path = result.getValue().trim();
            const num = (input: JQuery): number | undefined => {
                const text = `${input.val() ?? ''}`.trim();

                return text === '' ? undefined : Number(text);
            };

            if (path !== '') {
                out.resultParam = path;
            }

            const t = num(timeout);
            const m = num(memory);

            if (t !== undefined) {
                out.timeoutMs = t;
            }

            if (m !== undefined) {
                out.memoryMb = m;
            }

            return out;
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

}