import {ModalDialogType2} from 'bambooo';
import type {EntryTypeInfo} from 'flowtree-node-schemas';
import type {WorkflowNodeType} from 'jsngraph/workflow';
import {FormDialog} from '../Dialogs/FormDialog';
import {Html} from '../Utils/Html';
import {EntryTypeCatalog} from './EntryTypeCatalog';
import {Palette} from './Palette';
import {I18n} from '../I18n/I18n';

/**
 * Called with the picked node type.
 */
export type NodePickerFn = (type: string) => void;

/**
 * Picker for "+" on a free port (jsNGraph addRequest / insertRequest): suggested types first (U7), then all fitting
 * types by category with a search; a click adds the entry.
 */
export class NodePickerDialog {

    /**
     * Open.
     * @param {WorkflowNodeType[]} types compatible node types
     * @param {NodePickerFn} onPick
     * @param {EntryTypeCatalog|null} catalog descriptions and categories
     * @param {string[]} suggested types to offer first
     */
    public static open(types: WorkflowNodeType[], onPick: NodePickerFn, catalog: EntryTypeCatalog | null = null, suggested: string[] = []): void {
        const dialog = new FormDialog({title: Html.text(I18n.t('Add entry')), size: ModalDialogType2.large, readOnly: true, closeTitle: I18n.t('Cancel')});
        const body = dialog.getBody();
        const fitting = types.filter((t: WorkflowNodeType): boolean => !t.type.includes(EntryTypeCatalog.SEP));

        if (fitting.length === 0) {
            body.append(Html.text(I18n.t('No entry type fits this port.'), 'div', 'text-muted'));
            dialog.open();
            return;
        }

        const info = (type: string): EntryTypeInfo | undefined => catalog?.get(type);
        const pick = (type: string): void => {
            dialog.close();
            onPick(type);
        };
        const tile = (t: WorkflowNodeType, big: boolean): JQuery => {
            const meta = info(t.type);
            const category = meta?.category ?? 'other';
            const color = EntryTypeCatalog.colorOf(category, meta === undefined);
            const button = jQuery('<button type="button" class="btn btn-outline-secondary text-start ft-pick"/>')
            .css('border-left', `4px solid ${color}`)
            .attr('data-type', t.type)
            .on('click', (): void => {
                pick(t.type);
            });

            jQuery('<div class="fw-semibold"/>').append(
                Html.icon(EntryTypeCatalog.iconOf(t.type, category, meta?.start === true)).css('color', color),
                ' ',
                document.createTextNode(t.label)
            ).appendTo(button);

            if (big && meta?.description !== undefined) {
                jQuery('<div class="small text-body-secondary ft-pick-text"/>').text(meta.description).appendTo(button);
            } else if (meta?.description !== undefined) {
                button.attr('title', meta.description);
            }

            return button;
        };

        const search = jQuery('<input type="search" class="form-control mb-3"/>').attr('placeholder', I18n.t('Search entry types')).appendTo(body);

        // suggestions --------------------------------------------------------------------------------------------
        const byType = new Map(fitting.map((t: WorkflowNodeType): [string, WorkflowNodeType] => [t.type, t]));
        const top = suggested.map((s: string): WorkflowNodeType | undefined => byType.get(s)).filter((t): t is WorkflowNodeType => t !== undefined);
        const topBox = jQuery('<div class="mb-3"/>').appendTo(body);

        if (top.length > 0) {
            Html.text(I18n.t('Suggested'), 'div', 'ft-palette-category').appendTo(topBox);

            const grid = jQuery('<div class="ft-pick-grid ft-pick-suggested"/>').appendTo(topBox);

            for (const t of top) {
                grid.append(tile(t, true));
            }
        }

        // all, by category ---------------------------------------------------------------------------------------
        const all = jQuery('<div/>').appendTo(body);
        const render = (filter: string): void => {
            all.empty();
            topBox.toggleClass('d-none', filter !== '');

            const groups = new Map<string, WorkflowNodeType[]>();

            for (const t of fitting) {
                const meta = info(t.type);
                const text = `${t.type} ${t.label} ${meta?.description ?? ''} ${meta?.category ?? ''}`.toLowerCase();

                if (filter !== '' && !text.includes(filter)) {
                    continue;
                }

                const category = meta === undefined ? 'other' : EntryTypeCatalog.groupOf(meta);
                const list = groups.get(category) ?? [];

                list.push(t);
                groups.set(category, list);
            }

            for (const category of [...groups.keys()].sort((a: string, b: string): number => catalog?.compareCategories(a, b) ?? a.localeCompare(b))) {
                Html.text(Palette.categoryLabel(category), 'div', 'ft-palette-category').appendTo(all);

                const grid = jQuery('<div class="ft-pick-grid mb-2"/>').appendTo(all);

                for (const t of (groups.get(category) ?? []).sort((a, b): number => a.label.localeCompare(b.label))) {
                    grid.append(tile(t, filter !== ''));
                }
            }

            if (groups.size === 0) {
                all.append(Html.text(I18n.t('No entry type found.'), 'div', 'text-muted small'));
            }
        };

        render('');

        search.on('input', (): void => {
            render(String(search.val() ?? '').trim().toLowerCase());
        });

        search.on('keydown', (event: JQuery.KeyDownEvent): void => {
            if (event.key === 'Enter') {
                event.preventDefault();

                const first = body.find('.ft-pick:visible').first().attr('data-type');

                if (first !== undefined) {
                    pick(first);
                }
            }
        });

        dialog.open();

        window.setTimeout((): void => {
            search.trigger('focus');
        }, 300);
    }

}