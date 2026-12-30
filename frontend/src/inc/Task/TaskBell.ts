import {NavbarLinkButton2, type NavbarPosition2} from 'bambooo';
import {type TaskListItem, TaskScope} from 'flowtree-node-schemas';
import {Task as TaskApi} from '../Api/Task';
import {Debounce} from '../Utils/Debounce';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {TaskEvents} from './TaskEvents';
import {TaskFormat} from './TaskFormat';

/**
 * Navbar bell: count of my + queue tasks (red when some are overdue), dropdown of the newest, live by task events
 * and a minute timer (tasks become overdue without an event).
 */
export class TaskBell {

    /**
     * Entries in the dropdown.
     */
    public static readonly NEWEST = 6;

    /**
     * Refresh interval (ms).
     */
    public static readonly INTERVAL = 60000;

    /**
     * Navbar item.
     * @protected
     */
    protected _li: JQuery;

    /**
     * Count badge.
     * @protected
     */
    protected _badge: JQuery;

    /**
     * Dropdown.
     * @protected
     */
    protected _menu: JQuery;

    /**
     * Reload later.
     * @protected
     */
    protected _refreshLater: Debounce = new Debounce((): void => {
        this.refresh().then();
    }, 500);

    /**
     * Constructor.
     * @param {NavbarPosition2} position
     * @param {Function} openInbox
     * @param {Function} openTask
     */
    public constructor(
        position: NavbarPosition2,
        protected readonly _openInbox: () => void,
        protected readonly _openTask: (id: string) => void
    ) {
        const button = new NavbarLinkButton2(position, 'fa-bell', (e: JQuery.ClickEvent): void => {
            e.preventDefault();
            e.stopPropagation();
            this._toggle();
        });

        this._li = button.getLiElement().addClass('dropdown').attr('title', 'Tasks');
        this._li.find('a').first().addClass('position-relative');
        this._badge = jQuery('<span class="position-absolute top-0 start-100 translate-middle badge rounded-pill d-none" style="font-size: .6rem"/>')
        .appendTo(this._li.find('a').first());
        this._menu = jQuery('<div class="dropdown-menu dropdown-menu-lg p-0" style="min-width: 320px; max-width: 90vw; position: absolute; top: 100%; right: 0; left: auto"/>').appendTo(this._li);

        jQuery(document).on('click', (e: JQuery.ClickEvent): void => {
            if (jQuery(e.target).closest(this._li).length === 0) {
                this._menu.removeClass('show');
            }
        });

        TaskEvents.on((): void => {
            this._refreshLater.trigger();
        });

        window.setInterval((): void => {
            this.refresh().then();
        }, TaskBell.INTERVAL);
    }

    /**
     * Load the counts.
     */
    public async refresh(): Promise<void> {
        try {
            const count = await TaskApi.count();
            const total = count.mine + count.queue;

            this._badge.text(total > 99 ? '99+' : `${total}`)
            .toggleClass('d-none', total === 0)
            .toggleClass('text-bg-danger', count.overdue > 0)
            .toggleClass('text-bg-primary', count.overdue === 0);
            this._li.attr('title', `Tasks: ${count.mine} mine, ${count.queue} in the queue${count.overdue > 0 ? `, ${count.overdue} overdue` : ''}`);
        } catch (e) {
            console.error(e);
        }
    }

    /**
     * Open / close the dropdown (loads the newest tasks when opening).
     * @protected
     */
    protected _toggle(): void {
        if (this._menu.hasClass('show')) {
            this._menu.removeClass('show');
            return;
        }

        this._menu.empty().addClass('show').append(jQuery('<div class="dropdown-item-text text-body-secondary small"/>').text('Loading …'));
        this._loadNewest().then();
    }

    /**
     * Newest tasks of mine + queue.
     * @protected
     */
    protected async _loadNewest(): Promise<void> {
        let list: TaskListItem[];

        try {
            const [mine, queue] = await Promise.all([
                TaskApi.list({scope: TaskScope.mine, limit: TaskBell.NEWEST}),
                TaskApi.list({scope: TaskScope.queue, limit: TaskBell.NEWEST})
            ]);

            list = [...mine.list, ...queue.list].sort((a, b): number => b.created - a.created).slice(0, TaskBell.NEWEST);
        } catch (e) {
            this._menu.empty().append(jQuery('<div class="dropdown-item-text text-danger small"/>').text(`${e}`));
            return;
        }

        this._menu.empty().append(jQuery('<div class="dropdown-header"/>').text(list.length === 0 ? 'No open tasks' : 'Newest tasks'));

        for (const item of list) {
            const entry = jQuery('<a href="#" class="dropdown-item py-2"/>').appendTo(this._menu);
            const top = jQuery('<div class="d-flex justify-content-between gap-2"/>').appendTo(entry);

            top.append(Html.text(item.title, 'span', 'text-truncate fw-semibold'), TaskFormat.priority(item.priority));

            const sub = jQuery('<div class="small text-body-secondary d-flex justify-content-between gap-2"/>').appendTo(entry);

            sub.append(Html.text(item.workflowName, 'span', 'text-truncate'), item.due === null ? Format.dateTimeShort(item.created) ?? '' : TaskFormat.due(item.due, item.status));

            entry.on('click', (e: JQuery.ClickEvent): void => {
                e.preventDefault();
                this._menu.removeClass('show');
                this._openTask(item.id);
            });
        }

        jQuery('<div class="dropdown-divider m-0"/>').appendTo(this._menu);

        const all = jQuery('<a href="#" class="dropdown-item dropdown-footer text-center small py-2"/>').text('Open inbox').appendTo(this._menu);

        all.on('click', (e: JQuery.ClickEvent): void => {
            e.preventDefault();
            this._menu.removeClass('show');
            this._openInbox();
        });
    }

}