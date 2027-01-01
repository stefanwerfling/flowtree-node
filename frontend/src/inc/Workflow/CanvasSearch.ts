// New: search on the workflow canvas (entry by name, type, id or key config)
import type {WorkflowEditor, WorkflowNodeData} from 'jsngraph/workflow';
import {I18n} from '../I18n/I18n';
import {GraphMapper} from './GraphMapper';

/**
 * CanvasSearch - a search field for the workflow editor: every entry whose label, subtitle (type and key config) or
 * id contains the text matches; Enter centers and selects the next match, Shift+Enter the one before, Escape clears.
 */
export class CanvasSearch {

    /**
     * Root element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Input.
     * @protected
     */
    protected _input: JQuery;

    /**
     * Match counter ("2 / 5").
     * @protected
     */
    protected _count: JQuery;

    /**
     * Ids of the current matches.
     * @protected
     */
    protected _matches: string[] = [];

    /**
     * Index of the shown match.
     * @protected
     */
    protected _index: number = -1;

    /**
     * Constructor.
     * @param {() => WorkflowEditor|null} editor the editor (null while none is loaded)
     */
    public constructor(protected readonly _editor: () => WorkflowEditor | null) {
        this._element = jQuery('<div class="input-group input-group-sm ft-canvas-search"/>');
        jQuery('<span class="input-group-text"/>').append(jQuery('<i class="fa-solid fa-magnifying-glass" aria-hidden="true"/>')).appendTo(this._element);
        this._input = jQuery('<input type="search" class="form-control"/>')
        .attr('placeholder', I18n.t('Find entry'))
        .attr('aria-label', I18n.t('Find entry'))
        .appendTo(this._element);
        this._count = jQuery('<span class="input-group-text ft-canvas-search-count d-none"/>').appendTo(this._element);

        this._input.on('input', (): void => {
            this._search();
            this.next(1);
        });

        this._input.on('keydown', (event: JQuery.KeyDownEvent): void => {
            if (event.key === 'Enter') {
                event.preventDefault();
                this.next(event.shiftKey ? -1 : 1);
            } else if (event.key === 'Escape') {
                this._input.val('');
                this._search();
                this._input.trigger('blur');
            }
        });
    }

    /**
     * Root element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._element;
    }

    /**
     * Put the cursor into the field.
     */
    public focus(): void {
        this._input.trigger('focus').trigger('select');
    }

    /**
     * Center and select the next (1) or previous (-1) match.
     * @param {number} step
     */
    public next(step: number): void {
        const editor = this._editor();

        if (editor === null || this._matches.length === 0) {
            this._showCount();
            return;
        }

        this._index = (this._index + step + this._matches.length) % this._matches.length;

        const id = this._matches[this._index];

        editor.focusNode(id);
        editor.select([id]);
        this._showCount();
    }

    /**
     * Whether a node matches the (lower case) text.
     * @param {WorkflowNodeData} node
     * @param {string} text
     * @returns {boolean}
     */
    public static matches(node: WorkflowNodeData, text: string): boolean {
        const entry = GraphMapper.entryOf(node);
        const fields = [node.id, node.label ?? '', entry === null ? node.sublabel ?? '' : GraphMapper.sublabel(entry.type, entry.config)];

        return fields.some((f: string): boolean => f.toLowerCase().includes(text));
    }

    /**
     * Collect the matches of the current text (document order, top to bottom).
     * @protected
     */
    protected _search(): void {
        const editor = this._editor();
        const text = String(this._input.val() ?? '').trim().toLowerCase();

        this._index = -1;
        this._matches = editor === null || text === '' ? [] : editor.getDocument().nodes
        .filter((n: WorkflowNodeData): boolean => CanvasSearch.matches(n, text))
        .sort((a: WorkflowNodeData, b: WorkflowNodeData): number => a.y - b.y || a.x - b.x)
        .map((n: WorkflowNodeData): string => n.id);
        this._showCount();
    }

    /**
     * Show "n / m" or "no match".
     * @protected
     */
    protected _showCount(): void {
        const text = String(this._input.val() ?? '').trim();

        this._count.toggleClass('d-none', text === '');
        this._count.toggleClass('text-danger', text !== '' && this._matches.length === 0);
        this._count.text(this._matches.length === 0 ? I18n.t('no match') : `${this._index + 1} / ${this._matches.length}`);
    }

}