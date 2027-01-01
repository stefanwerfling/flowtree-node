// New: context menu of the workflow canvas (right click on an entry, a connection or the background)
import {Toast} from '../Utils/Toast';

/**
 * One item of the menu; a divider when label is null.
 */
export type CanvasMenuItem = {

    /**
     * Shown text (null: divider).
     */
    label: string | null;

    /**
     * Font Awesome icon class (fa-...).
     */
    icon?: string;

    /**
     * Red text (delete).
     */
    danger?: boolean;

    /**
     * Run the item.
     */
    run?: () => void | Promise<void>;
};

/**
 * CanvasMenu - a Bootstrap dropdown menu at the mouse position; closes on a click outside, Escape, scroll or the next
 * menu. One menu is open at a time.
 */
export class CanvasMenu {

    /**
     * The open menu.
     * @protected
     */
    protected static _open: CanvasMenu | null = null;

    /**
     * Menu element.
     * @protected
     */
    protected _element: JQuery;

    /**
     * Close listeners on the document.
     * @protected
     */
    protected _onDocument: (event: Event) => void;

    /**
     * Show a menu (empty item lists and leading / trailing / double dividers are dropped).
     * @param {MouseEvent} event the right click
     * @param {CanvasMenuItem[]} items
     */
    public static show(event: MouseEvent, items: CanvasMenuItem[]): void {
        CanvasMenu.close();

        const clean = CanvasMenu.tidy(items);

        if (clean.length > 0) {
            CanvasMenu._open = new CanvasMenu(event.clientX, event.clientY, clean);
        }
    }

    /**
     * Close the open menu.
     */
    public static close(): void {
        CanvasMenu._open?._destroy();
        CanvasMenu._open = null;
    }

    /**
     * Drop leading, trailing and repeated dividers.
     * @param {CanvasMenuItem[]} items
     * @returns {CanvasMenuItem[]}
     */
    public static tidy(items: CanvasMenuItem[]): CanvasMenuItem[] {
        const result: CanvasMenuItem[] = [];

        for (const item of items) {
            if (item.label === null && (result.length === 0 || result[result.length - 1].label === null)) {
                continue;
            }

            result.push(item);
        }

        while (result.length > 0 && result[result.length - 1].label === null) {
            result.pop();
        }

        return result;
    }

    /**
     * Constructor.
     * @param {number} x client px
     * @param {number} y client px
     * @param {CanvasMenuItem[]} items
     * @protected
     */
    protected constructor(x: number, y: number, items: CanvasMenuItem[]) {
        this._element = jQuery('<ul class="dropdown-menu show shadow ft-canvas-menu" role="menu"/>').css({position: 'fixed', left: x, top: y, zIndex: 1080});

        for (const item of items) {
            if (item.label === null) {
                jQuery('<li><hr class="dropdown-divider"></li>').appendTo(this._element);
                continue;
            }

            const button = jQuery('<button type="button" class="dropdown-item" role="menuitem"/>')
            .toggleClass('text-danger', item.danger === true)
            .append(jQuery('<i class="fa-solid fa-fw me-2" aria-hidden="true"/>').addClass(item.icon ?? ''), document.createTextNode(item.label))
            .on('click', (): void => {
                CanvasMenu.close();

                if (item.run !== undefined) {
                    Promise.resolve(item.run()).catch((e: unknown): void => Toast.error(e));
                }
            });

            jQuery('<li/>').append(button).appendTo(this._element);
        }

        this._element.appendTo(document.body);

        // keep the menu inside the window
        const rect = this._element[0].getBoundingClientRect();

        if (rect.right > window.innerWidth) {
            this._element.css('left', Math.max(0, x - rect.width));
        }

        if (rect.bottom > window.innerHeight) {
            this._element.css('top', Math.max(0, y - rect.height));
        }

        this._onDocument = (event: Event): void => {
            if (event instanceof KeyboardEvent && event.key !== 'Escape') {
                return;
            }

            if (event.type === 'pointerdown' && this._element[0].contains(event.target as Node)) {
                return;
            }

            CanvasMenu.close();
        };

        // after this event: the right click itself must not close the menu
        window.setTimeout((): void => {
            document.addEventListener('pointerdown', this._onDocument, true);
            document.addEventListener('keydown', this._onDocument, true);
            window.addEventListener('wheel', this._onDocument, true);
            window.addEventListener('resize', this._onDocument);
        }, 0);

        this._element.find('button').first().trigger('focus');
    }

    /**
     * Remove the menu and its listeners.
     * @protected
     */
    protected _destroy(): void {
        document.removeEventListener('pointerdown', this._onDocument, true);
        document.removeEventListener('keydown', this._onDocument, true);
        window.removeEventListener('wheel', this._onDocument, true);
        window.removeEventListener('resize', this._onDocument);
        this._element.remove();
    }

}