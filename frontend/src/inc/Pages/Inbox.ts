import {Card2, CardBodyType2, EmptyState2, Switch2} from 'bambooo';
import {Right, type TaskListItem, TaskScope, TaskStatus} from 'flowtree-node-schemas';
import {Task as TaskApi} from '../Api/Task';
import {Nav} from '../Nav';
import {Session} from '../Session';
import {TaskEvents} from '../Task/TaskEvents';
import {TaskFormat} from '../Task/TaskFormat';
import {TaskPanel} from '../Task/TaskPanel';
import {Debounce} from '../Utils/Debounce';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';
import {ProcessDetail} from './ProcessDetail';

/**
 * Inbox: my tasks, the queue of my groups / role, all tasks (task_admin); overdue first. A row opens the task panel.
 * Reloads on task events.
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
     * Table.
     * @protected
     */
    protected _table: SimpleTable | null = null;

    /**
     * Responsive wrapper of the table (hidden while empty).
     * @protected
     */
    protected _tableBox: JQuery | null = null;

    /**
     * Empty placeholder.
     * @protected
     */
    protected _empty: EmptyState2 | null = null;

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
        this._setTitle('Inbox');

        this._card = new Card2({title: 'Tasks', bodyType: CardBodyType2.table});
        this._card.appendTo(this._addColumn());

        const tools = this._card.getToolsElement();
        const group = jQuery('<div class="btn-group btn-group-sm me-3" role="group"/>').appendTo(tools);
        const scopes: [TaskScope, string][] = [[TaskScope.mine, 'Mine'], [TaskScope.queue, 'Queue']];

        if (Session.hasRight(Right.task_admin)) {
            scopes.push([TaskScope.all, 'All']);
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

        this._finished = new Switch2({label: 'Finished', enable: false});
        this._finished.getElement().addClass('d-inline-block mb-0 align-middle');
        this._finished.setChangeFn((): void => {
            this._reload().then();
        });
        tools.append(this._finished.getElement());

        this._table = new SimpleTable(['Task', 'Workflow', 'Priority', 'Due', 'Status', 'Claimed / done by', 'Created']);
        this._tableBox = this._table.getResponsiveElement();
        this._card.getBodyElement().append(this._tableBox);

        this._empty = new EmptyState2({icon: 'fa-solid fa-inbox', title: 'No tasks', text: ''});
        this._empty.getElement().addClass('d-none');
        this._card.getBodyElement().append(this._empty.getElement());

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
        const table = this._table;

        if (table === null) {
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

            table.clear();

            for (const item of Inbox.sort(result.list, finished)) {
                this._renderRow(table, item);
            }

            const empty = result.list.length === 0;

            this._tableBox?.toggleClass('d-none', empty);
            this._empty?.getElement().toggleClass('d-none', !empty);
            this._empty?.setText(Inbox._emptyText(this._scope, finished));

            if (result.total > result.list.length) {
                table.addRow([Html.muted(`${result.list.length} of ${result.total} shown`), null, null, null, null, null, null]);
            }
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
            return 'No finished tasks.';
        }

        switch (scope) {
            case TaskScope.mine:
                return 'Nothing to do. Tasks assigned to you or claimed by you show up here.';

            case TaskScope.queue:
                return 'The queue is empty. Tasks of your groups and role that nobody claimed show up here.';

            default:
                return 'No open tasks on this node.';
        }
    }

    /**
     * One row (click: task panel).
     * @param {SimpleTable} table
     * @param {TaskListItem} item
     * @protected
     */
    protected _renderRow(table: SimpleTable, item: TaskListItem): void {
        const me = Session.getUser()?.id;
        let by: JQuery | null = null;

        if (item.completedByName !== null) {
            by = Html.text(item.completedBy === me ? 'you' : item.completedByName);
        } else if (item.claimedByName !== null) {
            by = Html.text(item.claimedBy === me ? 'you' : item.claimedByName);
        }

        const title = Html.link(item.title, (): void => {
            this._openTask(item.id);
        });

        const tr = table.addRow([
            jQuery('<span/>').append(title, item.outcome === null ? '' : jQuery('<span/>').append(' ', Html.muted(`→ ${item.outcome}`))),
            Html.text(item.workflowName),
            TaskFormat.priority(item.priority),
            TaskFormat.due(item.due, item.status),
            TaskFormat.status(item.status),
            by,
            Format.dateTimeShort(item.created)
        ]);

        tr.getElement().css('cursor', 'pointer').on('click', (e: JQuery.ClickEvent): void => {
            if (jQuery(e.target).closest('a, button').length === 0) {
                this._openTask(item.id);
            }
        });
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