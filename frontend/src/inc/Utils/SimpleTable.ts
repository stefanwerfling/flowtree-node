import {Table2, Td2, Th2, Tr2} from 'bambooo';
import type {UiContent} from '../Types/UiContent';

/**
 * Table with a header row and rows of cells (bambooo Table2/Tr2/Th2/Td2). Strings are escaped.
 */
export class SimpleTable {

    /**
     * Table.
     * @protected
     */
    protected _table: Table2;

    /**
     * Column count.
     * @protected
     */
    protected _columns: number;

    /**
     * Constructor.
     * @param {string[]} headers
     * @param {boolean} nowrap
     */
    public constructor(headers: string[], nowrap: boolean = true) {
        this._table = new Table2({hover: true, striped: true, nowrap: nowrap, class: 'table-sm mb-0'});
        this._columns = headers.length;

        const tr = new Tr2();

        for (const header of headers) {
            tr.append(new Th2({value: jQuery('<span/>').text(header)}));
        }

        tr.appendTo(this._table.getThead());
    }

    /**
     * Table element.
     * @returns {JQuery}
     */
    public getElement(): JQuery {
        return this._table.getElement();
    }

    /**
     * Wrapped in a responsive container.
     * @returns {JQuery}
     */
    public getResponsiveElement(): JQuery {
        return jQuery('<div class="table-responsive"/>').append(this._table.getElement());
    }

    /**
     * Remove all rows.
     */
    public clear(): void {
        this._table.getTbody().empty();
    }

    /**
     * Add a row.
     * @param {(UiContent|null|undefined|number)[]} cells
     * @returns {Tr2}
     */
    public addRow(cells: (UiContent | null | undefined | number)[]): Tr2 {
        const tr = new Tr2();

        for (const cell of cells) {
            let value: UiContent;

            if (cell === null || cell === undefined) {
                value = jQuery('<span class="text-muted"/>').text('-');
            } else if (typeof cell === 'string' || typeof cell === 'number') {
                value = jQuery('<span/>').text(`${cell}`);
            } else {
                value = cell;
            }

            tr.append(new Td2({value: value}));
        }

        tr.appendTo(this._table.getTbody());

        return tr;
    }

    /**
     * Single row with a message.
     * @param {string} message
     */
    public setEmpty(message: string): void {
        this.clear();

        const tr = new Tr2();
        tr.append(new Td2({value: jQuery('<span class="text-muted"/>').text(message), colspan: this._columns}));
        tr.appendTo(this._table.getTbody());
    }

}