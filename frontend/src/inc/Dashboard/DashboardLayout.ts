import {ButtonClass2, ButtonDefault2, type DashboardGrid2, type DashboardLayoutItem2} from 'bambooo';
import {I18n} from '../I18n/I18n';
import {Session} from '../Session';

/**
 * Persisted layout (order + sizes) of a dashboard grid, per page and user in localStorage, and the page tools to
 * edit / reset it.
 */
export class DashboardLayout {

    /**
     * localStorage key prefix.
     */
    public static readonly PREFIX = 'flowtree-node-dashboard';

    /**
     * Constructor.
     * @param {string} _page page name
     * @param {DashboardGrid2} _grid
     */
    public constructor(
        protected readonly _page: string,
        protected readonly _grid: DashboardGrid2
    ) {
        const stored = this.load();

        if (stored !== null) {
            this._grid.setLayout(stored);
        }

        this._grid.setLayoutChangeFn((layout: DashboardLayoutItem2[]): void => {
            this.save(layout);
        });
    }

    /**
     * Storage key of the page and user.
     * @returns {string}
     */
    public key(): string {
        return `${DashboardLayout.PREFIX}:${this._page}:${Session.getUser()?.id ?? '-'}`;
    }

    /**
     * Stored layout (null: none or unreadable).
     * @returns {DashboardLayoutItem2[]|null}
     */
    public load(): DashboardLayoutItem2[] | null {
        try {
            const raw = localStorage.getItem(this.key());

            if (raw === null) {
                return null;
            }

            const parsed: unknown = JSON.parse(raw);

            if (!Array.isArray(parsed)) {
                return null;
            }

            return parsed.filter((e: unknown): e is DashboardLayoutItem2 => typeof e === 'object' && e !== null &&
                typeof (e as DashboardLayoutItem2).id === 'string' && typeof (e as DashboardLayoutItem2).size === 'string');
        } catch {
            return null;
        }
    }

    /**
     * Store a layout.
     * @param {DashboardLayoutItem2[]} layout
     */
    public save(layout: DashboardLayoutItem2[]): void {
        try {
            localStorage.setItem(this.key(), JSON.stringify(layout));
        } catch {
            // not stored: the layout lasts for this page view
        }
    }

    /**
     * Tool buttons: edit layout (toggle) and reset (drops the stored layout, reload the page with `reload`).
     * @param {JQuery} target
     * @param {Function} reload
     * @returns {JQuery} the tool bar (for more tools)
     */
    public addTools(target: JQuery, reload: () => void): JQuery {
        const box = jQuery('<div class="d-flex gap-2 justify-content-end mb-2"/>').appendTo(target);
        const reset = new ButtonDefault2({title: I18n.t('Reset layout'), icon: 'fa-rotate-left', btnClass: ButtonClass2.default});
        const edit = new ButtonDefault2({title: I18n.t('Edit layout'), icon: 'fa-table-cells-large', btnClass: ButtonClass2.default});

        reset.getElement().removeClass('btn-default').addClass('btn-sm btn-outline-secondary d-none');
        edit.getElement().removeClass('btn-default').addClass('btn-sm btn-outline-secondary');

        reset.setOnClickFn((): void => {
            try {
                localStorage.removeItem(this.key());
            } catch {
                // nothing stored
            }

            reload();
        });

        edit.setOnClickFn((): void => {
            const on = !this._grid.isEditable();

            this._grid.setEditable(on);
            edit.getElement().toggleClass('active', on);
            reset.getElement().toggleClass('d-none', !on);
        });

        box.append(reset.getElement(), edit.getElement());

        return box;
    }

}