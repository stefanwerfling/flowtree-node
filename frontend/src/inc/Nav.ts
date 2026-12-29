import type {BasePage} from './Pages/BasePage';

/**
 * Navigation mediator: pages navigate with Nav.load(new SomePage()) instead of importing the PageLoader
 * (which imports every page) — avoids the PageLoader <-> pages import cycle.
 */
export class Nav {

    /**
     * Registered loader.
     * @protected
     */
    protected static _load: ((page: BasePage) => Promise<boolean>) | null = null;

    /**
     * Register the loader (once, by the PageLoader).
     * @param {Function} fn
     */
    public static register(fn: (page: BasePage) => Promise<boolean>): void {
        Nav._load = fn;
    }

    /**
     * Navigate to a page.
     * @param {BasePage} page
     * @returns {Promise<boolean>}
     */
    public static async load(page: BasePage): Promise<boolean> {
        if (Nav._load === null) {
            return false;
        }

        return Nav._load(page);
    }

}