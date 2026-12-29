import {BasePage2, ContentCol2, ContentColSize2, ContentRow2} from 'bambooo';
import type {UiContent} from '../Types/UiContent';

/**
 * Base of all flowtree-node pages.
 */
export class BasePage extends BasePage2 {

    /**
     * Cleanup functions run on unload (timers, web sockets, editors).
     * @protected
     */
    protected _cleanups: (() => void)[] = [];

    /**
     * Register a cleanup run on unload.
     * @param {Function} fn
     * @protected
     */
    protected _onUnload(fn: () => void): void {
        this._cleanups.push(fn);
    }

    /**
     * Unload: run the cleanups.
     */
    public override async unloadContent(): Promise<void> {
        const cleanups = this._cleanups;
        this._cleanups = [];

        for (const fn of cleanups) {
            try {
                fn();
            } catch (e) {
                console.error(e);
            }
        }
    }

    /**
     * Append a full width column to the page and return its element.
     * @param {ContentColSize2} size
     * @returns {JQuery}
     * @protected
     */
    protected _addColumn(size: ContentColSize2 = ContentColSize2.col12): JQuery {
        const row = new ContentRow2(this.getContent());

        return new ContentCol2(row, size).getElement();
    }

    /**
     * Page title (header) with escaped text.
     * @param {UiContent} title
     * @protected
     */
    protected _setTitle(title: UiContent): void {
        this.setTitle(typeof title === 'string' ? jQuery('<span/>').text(title) : title);
    }

}