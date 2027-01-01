import type {EntryTypeInfo} from 'flowtree-node-schemas';
import {Html} from '../Utils/Html';
import {EntryTypeCatalog} from './EntryTypeCatalog';
import {I18n} from '../I18n/I18n';

/**
 * Called on pointerdown of a palette item (the host starts the jsNGraph drag).
 */
export type PaletteDragFn = (type: string, event: PointerEvent) => void;

/**
 * Called on a double click of a palette item (add at the view centre).
 */
export type PaletteAddFn = (type: string) => void;

/**
 * Palette of the entry types, grouped by category, with a filter.
 */
export class Palette {

    /**
     * Element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Item list.
     * @protected
     */
    protected _list: JQuery;

    /**
     * Constructor.
     * @param {EntryTypeCatalog} _catalog
     * @param {PaletteDragFn} _onDrag
     * @param {PaletteAddFn} _onAdd
     */
    public constructor(
        protected readonly _catalog: EntryTypeCatalog,
        protected readonly _onDrag: PaletteDragFn,
        protected readonly _onAdd: PaletteAddFn
    ) {
        this._element = jQuery('<div class="ft-palette"/>');

        const filter = jQuery('<input type="search" class="form-control form-control-sm mb-2"/>').attr('placeholder', I18n.t('Filter entry types')).appendTo(this._element);
        this._list = jQuery('<div class="ft-palette-list"/>').appendTo(this._element);

        filter.on('input', (): void => {
            this._render(String(filter.val() ?? '').trim().toLowerCase());
        });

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
     * Label of a palette category: the built-in ones translated, plugin categories as they are.
     * @param {string} category
     * @returns {string}
     */
    public static categoryLabel(category: string): string {
        switch (category) {
            case 'trigger':
                return I18n.t('Triggers');

            case 'flow':
                return I18n.t('Flow');

            case 'data':
                return I18n.t('Fields');

            case 'list':
                return I18n.t('Lists');

            case 'text':
                return I18n.t('Text');

            case 'date':
                return I18n.t('Date & time');

            case 'math':
                return I18n.t('Math');

            case 'human':
                return I18n.t('People');

            case 'message':
                return I18n.t('Messages');

            case 'integration':
                return I18n.t('Integration');

            case 'code':
                return I18n.t('Code');

            case 'other':
                return I18n.t('other');
        }

        return category;
    }

    /**
     * Render the (filtered) items.
     * @param {string} filter
     * @protected
     */
    protected _render(filter: string): void {
        this._list.empty();

        const groups = new Map<string, EntryTypeInfo[]>();

        for (const info of this._catalog.list()) {
            const text = `${info.type} ${info.category ?? ''} ${info.description ?? ''} ${info.plugin ?? ''}`.toLowerCase();

            if (filter !== '' && !text.includes(filter)) {
                continue;
            }

            const category = EntryTypeCatalog.groupOf(info);
            const list = groups.get(category) ?? [];
            list.push(info);
            groups.set(category, list);
        }

        const categories = [...groups.keys()].sort((a: string, b: string): number => this._catalog.compareCategories(a, b));

        for (const category of categories) {
            Html.text(Palette.categoryLabel(category), 'div', 'ft-palette-category').appendTo(this._list);

            for (const info of groups.get(category) ?? []) {
                const color = EntryTypeCatalog.colorOf(info.category ?? 'other', false);
                const item = jQuery('<div class="ft-palette-item"/>')
                .attr('title', `${info.description ?? info.type}${info.plugin === undefined ? '' : ` — ${I18n.t('plugin %s', info.plugin)}`} (${I18n.t('drag into the editor, double click adds it')})`)
                .css('border-left-color', color)
                .append(Html.icon(EntryTypeCatalog.iconOf(info.type, info.category ?? 'other', info.start)).css('color', color), ' ', Html.text(info.type))
                .appendTo(this._list);

                item.on('pointerdown', (event: JQuery.TriggeredEvent): void => {
                    const original = event.originalEvent;

                    if (original instanceof PointerEvent && original.button === 0) {
                        this._onDrag(info.type, original);
                    }
                });

                item.on('dblclick', (): void => {
                    this._onAdd(info.type);
                });
            }
        }

        if (categories.length === 0) {
            Html.text(I18n.t('No entry type found.'), 'div', 'text-muted small').appendTo(this._list);
        }
    }

}