/**
 * Small DOM helpers. bambooo appends plain strings as HTML, so every server value goes through text().
 */
export class Html {

    /**
     * Element with escaped text.
     * @param {unknown} value
     * @param {string} [tag] default span
     * @param {string} [cssClass]
     * @returns {JQuery}
     */
    public static text(value: unknown, tag: string = 'span', cssClass?: string): JQuery {
        const el = jQuery(`<${tag}/>`).text(value === null || value === undefined ? '' : String(value));

        if (cssClass !== undefined) {
            el.addClass(cssClass);
        }

        return el;
    }

    /**
     * Monospace code element.
     * @param {unknown} value
     * @returns {JQuery}
     */
    public static code(value: unknown): JQuery {
        return Html.text(value, 'code');
    }

    /**
     * Font awesome icon.
     * @param {string} icon e.g. 'fa-play'
     * @returns {JQuery}
     */
    public static icon(icon: string): JQuery {
        return jQuery('<i/>').addClass(`fa-solid ${icon}`);
    }

    /**
     * Link with a click handler (no navigation).
     * @param {unknown} value
     * @param {Function} click
     * @returns {JQuery}
     */
    public static link(value: unknown, click: () => void): JQuery {
        return Html.text(value, 'a').attr('href', '#').on('click', (event: JQuery.ClickEvent): void => {
            event.preventDefault();
            click();
        });
    }

    /**
     * Small muted text.
     * @param {unknown} value
     * @returns {JQuery}
     */
    public static muted(value: unknown): JQuery {
        return Html.text(value, 'small', 'text-muted');
    }

    /**
     * Pre block with JSON.
     * @param {unknown} value
     * @param {string} [maxHeight] css max-height
     * @returns {JQuery}
     */
    public static json(value: unknown, maxHeight: string = '400px'): JQuery {
        return Html.text(JSON.stringify(value, null, 2), 'pre', 'ft-json').css('max-height', maxHeight);
    }

}