import {type ParamSpec, ParamType} from '@stefanwerfling/flowtree/schemas';
import {I18n} from '../I18n/I18n';

/**
 * Called with a picked param.
 */
export type ParamListPickFn = (spec: ParamSpec) => void;

/**
 * ParamList options.
 */
export type ParamListOptions = {
    params: readonly ParamSpec[];

    /**
     * Name of an entry id (source column).
     */
    entryName?: (id: string) => string;

    /**
     * Row click (default: copy the placeholder).
     */
    onPick?: ParamListPickFn;

    /**
     * Text without params.
     */
    empty?: string;

    /**
     * Search field (default from 8 params).
     */
    search?: boolean;
};

/**
 * ParamList - the design-time params (workflow/params) as an indented tree: type icon, name, label, where it comes
 * from, "not always set". A click copies the placeholder `{{params.path}}` (or calls onPick).
 */
export class ParamList {

    /**
     * Icon per type.
     */
    public static readonly ICONS: Readonly<Record<string, string>> = {
        [ParamType.string]: 'fa-font',
        [ParamType.number]: 'fa-hashtag',
        [ParamType.boolean]: 'fa-toggle-on',
        [ParamType.date]: 'fa-calendar',
        [ParamType.object]: 'fa-folder-open',
        [ParamType.array]: 'fa-list',
        [ParamType.unknown]: 'fa-circle-question'
    };

    /**
     * Placeholder of a param path (TextTemplate syntax).
     * @param {string} path
     * @returns {string}
     */
    public static placeholder(path: string): string {
        return `{{params.${path}}}`;
    }

    /**
     * Type name for people.
     * @param {string} type
     * @returns {string}
     */
    public static typeLabel(type: string): string {
        switch (type) {
            case ParamType.string:
                return I18n.t('Text');

            case ParamType.number:
                return I18n.t('Number');

            case ParamType.boolean:
                return I18n.t('Yes/no');

            case ParamType.date:
                return I18n.t('Date');

            case ParamType.object:
                return I18n.t('Group');

            case ParamType.array:
                return I18n.t('List');

            default:
                return I18n.t('Any');
        }
    }

    /**
     * Root element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Rows.
     * @protected
     */
    protected _list: JQuery;

    /**
     * Options.
     * @protected
     */
    protected _options: ParamListOptions;

    /**
     * Constructor.
     * @param {ParamListOptions} options
     */
    public constructor(options: ParamListOptions) {
        this._options = options;
        ParamList._installStyle();
        this._element = jQuery('<div class="ft-params"/>');

        if (options.search ?? options.params.length >= 8) {
            const search = jQuery('<input type="search" class="form-control form-control-sm mb-2"/>')
            .attr('placeholder', I18n.t('Search values'))
            .appendTo(this._element);

            search.on('input', (): void => {
                this._render(`${search.val() ?? ''}`.trim().toLowerCase());
            });
        }

        this._list = jQuery('<div class="list-group list-group-flush"/>').appendTo(this._element);
        this._render('');
    }

    /**
     * Element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Render the rows (filtered).
     * @param {string} filter
     * @protected
     */
    protected _render(filter: string): void {
        this._list.empty();

        const params = [...this._options.params].sort((a: ParamSpec, b: ParamSpec): number => a.path.localeCompare(b.path));
        const shown = filter === '' ? params : params.filter((s: ParamSpec): boolean => `${s.path} ${s.label ?? ''} ${s.description ?? ''}`.toLowerCase().includes(filter));

        if (shown.length === 0) {
            jQuery('<div class="text-body-secondary small py-2"/>')
            .text(filter === '' ? this._options.empty ?? I18n.t('No values known here.') : I18n.t('No match.'))
            .appendTo(this._list);

            return;
        }

        for (const spec of shown) {
            this._list.append(this._row(spec, filter === ''));
        }
    }

    /**
     * One row.
     * @param {ParamSpec} spec
     * @param {boolean} indent tree indent (off while searching)
     * @returns {JQuery}
     * @protected
     */
    protected _row(spec: ParamSpec, indent: boolean): JQuery {
        const parts = spec.path.split('.');
        const depth = indent ? parts.length - 1 : 0;
        const row = jQuery('<button type="button" class="list-group-item list-group-item-action ft-param d-flex align-items-center gap-2"/>')
        .css('padding-left', `${0.75 + (depth * 1.1)}rem`)
        .attr('title', `${ParamList.placeholder(spec.path)}${spec.description === undefined ? '' : `\n${spec.description}`}`)
        .attr('data-path', spec.path);

        jQuery('<i class="fa-solid fa-fw ft-param-icon" aria-hidden="true"/>').addClass(ParamList.ICONS[spec.type] ?? ParamList.ICONS.unknown).appendTo(row);

        const main = jQuery('<span class="flex-grow-1 text-truncate"/>').appendTo(row);

        jQuery('<span class="ft-param-name"/>').text(indent ? parts[parts.length - 1] : spec.path).appendTo(main);

        if (spec.label !== undefined && spec.label !== parts[parts.length - 1]) {
            jQuery('<span class="text-body-secondary ms-2"/>').text(spec.label).appendTo(main);
        }

        if (spec.partial === true) {
            jQuery('<span class="badge rounded-pill ft-param-partial"/>').text(I18n.t('not always set')).attr('title', I18n.t('Not set on every path to this entry')).appendTo(row);
        }

        if (spec.source !== undefined) {
            jQuery('<span class="small text-body-secondary text-truncate ft-param-source"/>')
            .append(jQuery('<i class="fa-solid fa-arrow-right-to-bracket me-1" aria-hidden="true"/>'), document.createTextNode(this._options.entryName?.(spec.source) ?? spec.source))
            .attr('title', I18n.t('Set by'))
            .appendTo(row);
        }

        jQuery('<span class="badge ft-param-type"/>').text(ParamList.typeLabel(spec.type)).appendTo(row);

        row.on('click', (): void => {
            if (this._options.onPick !== undefined) {
                this._options.onPick(spec);
                return;
            }

            ParamList.copy(spec.path);
        });

        return row;
    }

    /**
     * Copy the placeholder of a path.
     * @param {string} path
     */
    public static copy(path: string): void {
        const text = ParamList.placeholder(path);

        navigator.clipboard.writeText(text).then((): void => {
            ParamList._flash(I18n.t('Copied %s', text));
        }, (): void => {
            ParamList._flash(text);
        });
    }

    /**
     * Short note at the bottom (no modal toast: the list lives in dialogs).
     * @param {string} text
     * @protected
     */
    protected static _flash(text: string): void {
        const note = jQuery('<div class="ft-param-flash shadow-sm"/>').text(text).appendTo(document.body);

        window.setTimeout((): void => {
            note.remove();
        }, 1800);
    }

    /**
     * CSS (once).
     * @protected
     */
    protected static _installStyle(): void {
        if (document.getElementById('ft-params-style') !== null) {
            return;
        }

        jQuery('<style id="ft-params-style"/>').text([
            '.ft-params .list-group{max-height:360px;overflow:auto;border:1px solid var(--bs-border-color);border-radius:.5rem}',
            '.ft-param{font-size:.875rem;padding-top:.4rem;padding-bottom:.4rem;border-left:0;border-right:0}',
            '.ft-param-icon{color:var(--bs-primary);opacity:.8}',
            '.ft-param-name{font-family:var(--bs-font-monospace);font-weight:600}',
            '.ft-param-type{background:var(--bs-secondary-bg);color:var(--bs-secondary-color);font-weight:500}',
            '.ft-param-partial{background:var(--bs-warning-bg-subtle);color:var(--bs-warning-text-emphasis);font-weight:500}',
            '.ft-param-source{max-width:12rem}',
            '.ft-param-flash{position:fixed;left:50%;bottom:1.5rem;transform:translateX(-50%);z-index:2000;background:var(--bs-dark);color:#fff;padding:.4rem .9rem;border-radius:2rem;font-size:.85rem}'
        ].join('\n')).appendTo('head');
    }

}