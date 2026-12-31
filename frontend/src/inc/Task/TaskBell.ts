import {type ActionListItem2, BadgeType2, NotificationBell2, type NavbarPosition2} from 'bambooo';
import {type TaskListItem, TaskScope} from 'flowtree-node-schemas';
import {Task as TaskApi} from '../Api/Task';
import {I18n} from '../I18n/I18n';
import {Debounce} from '../Utils/Debounce';
import {Format} from '../Utils/Format';
import {TaskEvents} from './TaskEvents';
import {TaskFormat} from './TaskFormat';

/**
 * Navbar bell (bambooo NotificationBell): count of my + queue tasks (red when some are overdue), dropdown of the
 * newest, live by task events and a minute timer (tasks become overdue without an event).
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
     * Bell.
     * @protected
     */
    protected _bell: NotificationBell2;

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
        this._bell = new NotificationBell2(position, {
            icon: 'fas fa-bell',
            title: I18n.t('Tasks'),
            header: I18n.t('Newest tasks'),
            emptyText: I18n.t('No open tasks'),
            footer: {
                title: I18n.t('Open inbox'),
                onClick: (): void => {
                    this._openInbox();
                }
            },
            load: async(): Promise<ActionListItem2[]> => this._loadNewest()
        });

        TaskEvents.on((): void => {
            this._refreshLater.trigger();
        });

        window.setInterval((): void => {
            this.refresh().then();
        }, TaskBell.INTERVAL);
    }

    /**
     * Dropdown item of a task (also used by the home page).
     * @param {TaskListItem} item
     * @param {Function} open
     * @returns {ActionListItem2}
     */
    public static item(item: TaskListItem, open: (id: string) => void): ActionListItem2 {
        const overdue = TaskFormat.isOverdue(item.due, item.status);
        const when = item.due === null ? Format.dateTimeShort(item.created)?.text() ?? '' : Format.dateTime(item.due);

        return {
            id: item.id,
            title: item.title,
            subtitle: item.workflowName,
            icon: 'fa-solid fa-user-check text-primary',
            badges: [{
                text: TaskFormat.priorityLabel(item.priority),
                type: TaskFormat.PRIORITY[item.priority] ?? BadgeType2.light
            }],
            meta: item.due === null ? when : I18n.t('due %s', when),
            metaAlert: overdue,
            onClick: (): void => {
                open(item.id);
            }
        };
    }

    /**
     * Load the counts.
     */
    public async refresh(): Promise<void> {
        try {
            const count = await TaskApi.count();

            this._bell.setCount(count.mine + count.queue, count.overdue > 0);
            this._bell.setTitle(count.overdue > 0 ?
                I18n.t('Tasks: %d mine, %d in the queue, %d overdue', count.mine, count.queue, count.overdue) :
                I18n.t('Tasks: %d mine, %d in the queue', count.mine, count.queue));
        } catch (e) {
            console.error(e);
        }
    }

    /**
     * Newest tasks of mine + queue.
     * @protected
     * @returns {Promise<ActionListItem2[]>}
     */
    protected async _loadNewest(): Promise<ActionListItem2[]> {
        const [mine, queue] = await Promise.all([
            TaskApi.list({scope: TaskScope.mine, limit: TaskBell.NEWEST}),
            TaskApi.list({scope: TaskScope.queue, limit: TaskBell.NEWEST})
        ]);

        return [...mine.list, ...queue.list]
        .sort((a, b): number => b.created - a.created)
        .slice(0, TaskBell.NEWEST)
        .map((item: TaskListItem): ActionListItem2 => TaskBell.item(item, this._openTask));
    }

}