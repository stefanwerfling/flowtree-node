import {ActionList2, type ActionListBadge2, type ActionListItem2, BadgeType2, Card2, CardBodyType2, Switch2} from 'bambooo';
import {Right, type TaskListItem, TaskScope, TaskStatus} from 'flowtree-node-schemas';
import {Task as TaskApi} from '../Api/Task';
import {Nav} from '../Nav';
import {Session} from '../Session';
import {TaskEvents} from '../Task/TaskEvents';
import {TaskFormat} from '../Task/TaskFormat';
import {TaskPanel} from '../Task/TaskPanel';
import {Debounce} from '../Utils/Debounce';
import {I18n} from '../I18n/I18n';
import {Format} from '../Utils/Format';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';
import {ProcessDetail} from './ProcessDetail';

/**
 * Inbox: my tasks, the queue of my groups / role, all tasks (task_admin); overdue first, as a bambooo ActionList. An
 * item opens the task panel. Reloads on task events.
 */
export class Inbox extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'inbox';

    /**
     * Max. rows.
     */
    public static readonly LIMIT = 200;

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Inbox.NAME;

    /**
     * Scope.
     * @protected
     */
    protected _scope: TaskScope = TaskScope.mine;

    /**
     * Card.
     * @protected
     */
    protected _card: Card2 | null = null;

    /**
     * List.
     * @protected
     */
    protected _list: ActionList2 | null = null;

    /**
     * "n of m shown" line.
     * @protected
     */
    protected _more: JQuery | null = null;

    /**
     * Show finished tasks.
     * @protected
     */
    protected _finished: Switch2 | null = null;

    /**
     * Scope buttons.
     * @protected
     */
    protected _scopeButtons: Map<TaskScope, JQuery> = new Map();

    /**
     * Reload after events.
     * @protected
     */
    protected _reloadLater: Debounce = new Debounce((): void => {
        this._reload().then();
    }, 300);

    /**
     * Constructor.
     * @param {TaskScope} [scope]
     */
    public constructor(scope?: TaskScope) {
        super();

        if (scope !== undefined) {
            this._scope = scope;
        }
    }

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle(I18n.t('Inbox'));

        this._card = new Card2({title: I18n.t('Tasks'), bodyType: CardBodyType2.none});
        this._card.appendTo(this._addColumn());

        const tools = this._card.getToolsElement();
        const group = jQuery('<div class="btn-group btn-group-sm me-3" role="group"/>').appendTo(tools);
        const scopes: [TaskScope, string][] = [[TaskScope.mine, I18n.t('Mine')], [TaskScope.queue, I18n.t('Queue')]];

        if (Session.hasRight(Right.task_admin)) {
            scopes.push([TaskScope.all, I18n.t('All')]);
        }

        for (const [scope, title] of scopes) {
            const button = jQuery('<button type="button" class="btn btn-outline-primary"/>').text(title).appendTo(group);

            button.on('click', (): void => {
                this._scope = scope;
                this._markScope();
                this._reload().then();
            });
            this._scopeButtons.set(scope, button);
        }

        this._markScope();

        this._finished = new Switch2({label: I18n.t('Finished'), enable: false});
        this._finished.getElement().addClass('d-inline-block mb-0 align-middle');
        this._finished.setChangeFn((): void => {
            this._reload().then();
        });
        tools.append(this._finished.getElement());

        this._list = new ActionList2({emptyIcon: 'fa-solid fa-inbox'});
        this._card.getBodyElement().addClass('p-0').append(this._list.getElement());
        this._more = jQuery('<div class="small text-body-secondary px-3 py-2 border-top d-none"/>').appendTo(this._card.getBodyElement());

        const off = TaskEvents.on((): void => {
            this._reloadLater.trigger();
        });

        this._onUnload((): void => {
            off();
            this._reloadLater.cancel();
        });

        await this._reload();
    }

    /**
     * Highlight the active scope button.
     * @protected
     */
    protected _markScope(): void {
        for (const [scope, button] of this._scopeButtons) {
            button.toggleClass('active', scope === this._scope);
        }
    }

    /**
     * Load the list.
     * @protected
     */
    protected async _reload(): Promise<void> {
        const list = this._list;

        if (list === null) {
            return;
        }

        const finished = this._finished?.isEnable() === true;

        this._card?.showLoading();

        try {
            const result = await TaskApi.list({
                scope: this._scope,
                status: finished ? [TaskStatus.done, TaskStatus.expired, TaskStatus.cancelled] : [TaskStatus.open, TaskStatus.claimed],
                limit: Inbox.LIMIT
            });

            list.setEmptyText(Inbox._emptyText(this._scope, finished), I18n.t('No tasks'));
            list.setItems(Inbox.sort(result.list, finished).map((item: TaskListItem): ActionListItem2 => this._item(item)));
            this._more?.text(I18n.t('%d of %d shown', result.list.length, result.total)).toggleClass('d-none', result.total <= result.list.length);
        } catch (e) {
            Toast.error(e);
        } finally {
            this._card?.hideLoading();
        }
    }

    /**
     * Order: active lists overdue first, then by due, priority and age; finished lists newest first.
     * @param {TaskListItem[]} list
     * @param {boolean} finished
     * @returns {TaskListItem[]}
     */
    public static sort(list: TaskListItem[], finished: boolean): TaskListItem[] {
        const rank: Record<string, number> = {high: 0, normal: 1, low: 2};
        const now = Date.now();

        if (finished) {
            return [...list].sort((a, b): number => (b.completedAt ?? b.created) - (a.completedAt ?? a.created));
        }

        return [...list].sort((a, b): number => {
            const overdue = Number(TaskFormat.isOverdue(b.due, b.status, now)) - Number(TaskFormat.isOverdue(a.due, a.status, now));

            if (overdue !== 0) {
                return overdue;
            }

            const due = (a.due ?? Number.MAX_SAFE_INTEGER) - (b.due ?? Number.MAX_SAFE_INTEGER);

            if (due !== 0) {
                return due;
            }

            const priority = (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1);

            return priority === 0 ? a.created - b.created : priority;
        });
    }

    /**
     * Text of the empty placeholder.
     * @param {TaskScope} scope
     * @param {boolean} finished
     * @returns {string}
     * @protected
     */
    protected static _emptyText(scope: TaskScope, finished: boolean): string {
        if (finished) {
            return I18n.t('No finished tasks.');
        }

        switch (scope) {
            case TaskScope.mine:
                return I18n.t('Nothing to do. Tasks assigned to you or claimed by you show up here.');

            case TaskScope.queue:
                return I18n.t('The queue is empty. Tasks of your groups and role that nobody claimed show up here.');

            default:
                return I18n.t('No open tasks on this node.');
        }
    }

    /**
     * One list item (click: task panel): workflow, who claimed / finished it and the outcome as subtitle, priority and
     * status as badges, the due date (red when overdue) or the age as meta.
     * @param {TaskListItem} item
     * @returns {ActionListItem2}
     * @protected
     */
    protected _item(item: TaskListItem): ActionListItem2 {
        const me = Session.getUser()?.id;
        const sub: string[] = [item.workflowName];

        if (item.completedByName !== null) {
            sub.push(I18n.t('done by %s', item.completedBy === me ? I18n.t('you') : item.completedByName));
        } else if (item.claimedByName !== null) {
            sub.push(I18n.t('claimed by %s', item.claimedBy === me ? I18n.t('you') : item.claimedByName));
        }

        if (item.outcome !== null) {
            sub.push(`→ ${item.outcome}`);
        }

        const badges: ActionListBadge2[] = [
            {text: TaskFormat.priorityLabel(item.priority), type: TaskFormat.PRIORITY[item.priority] ?? BadgeType2.light},
            {text: TaskFormat.statusLabel(item.status), type: TaskFormat.STATUS[item.status] ?? BadgeType2.secondary}
        ];
        const created = Format.dateTimeShort(item.created)?.text() ?? '';

        return {
            id: item.id,
            title: item.title,
            subtitle: sub.join(' · '),
            icon: TaskFormat.ACTIVE.includes(item.status) ? 'fa-solid fa-user-check text-primary' : 'fa-solid fa-check text-body-secondary',
            badges: badges,
            meta: item.due === null ? created : I18n.t('due %s', Format.dateTime(item.due)),
            metaAlert: TaskFormat.isOverdue(item.due, item.status),
            onClick: (): void => {
                this._openTask(item.id);
            }
        };
    }

    /**
     * Open the task panel.
     * @param {string} id
     * @protected
     */
    protected _openTask(id: string): void {
        TaskPanel.open(id, (): void => {
            this._reloadLater.trigger();
        }, (processId: string): void => {
            Nav.load(new ProcessDetail(processId)).then();
        }).catch((e: unknown): void => {
            Toast.error(e);
        });
    }

}