import {
    Badge2,
    ButtonClass2,
    ButtonDefault2,
    Card2,
    CardBodyType2,
    ContentCol2,
    ContentColSize2,
    ContentRow2,
    EmptyState2,
    Switch2
} from 'bambooo';
import {type MyProcessItem, Right, type StartableWorkflow, type TaskListItem, TaskScope} from 'flowtree-node-schemas';
import {Start as StartApi} from '../Api/Start';
import {Task as TaskApi} from '../Api/Task';
import {Nav} from '../Nav';
import {Session} from '../Session';
import {StartDialog} from '../Start/StartDialog';
import {TaskEvents} from '../Task/TaskEvents';
import {TaskFormat} from '../Task/TaskFormat';
import {TaskPanel} from '../Task/TaskPanel';
import {Debounce} from '../Utils/Debounce';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {StatusStyle} from '../Utils/StatusStyle';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';
import {Inbox} from './Inbox';
import {ProcessDetail} from './ProcessDetail';

/**
 * Home of participants: my open tasks, the workflows I may start (start form) and my processes (started by me or
 * of workflows I may follow). Tasks and processes reload on task events.
 */
export class Home extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'home';

    /**
     * Tasks shown per scope.
     */
    public static readonly TASKS = 5;

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Home.NAME;

    /**
     * Cards.
     * @protected
     */
    protected _taskCard: Card2 | null = null;
    protected _startCard: Card2 | null = null;
    protected _processCard: Card2 | null = null;

    /**
     * Process table and its wrapper.
     * @protected
     */
    protected _processTable: SimpleTable | null = null;
    protected _processBox: JQuery | null = null;
    protected _processEmpty: EmptyState2 | null = null;

    /**
     * Show ended processes.
     * @protected
     */
    protected _ended: Switch2 | null = null;

    /**
     * Reload after events.
     * @protected
     */
    protected _reloadLater: Debounce = new Debounce((): void => {
        this._loadTasks().then();
        this._loadProcesses().then();
    }, 300);

    /**
     * Load the page.
     */
    public override async loadContent(): Promise<void> {
        this._setTitle('Home');

        const row = new ContentRow2(this.getContent());

        if (Session.hasRight(Right.task_work)) {
            this._taskCard = new Card2({title: 'My tasks', bodyType: CardBodyType2.none});
            this._taskCard.appendTo(new ContentCol2(row, ContentColSize2.colLg6).getElement());

            const inbox = jQuery('<button type="button" class="btn btn-sm btn-outline-primary"/>').append(Html.icon('fa-inbox'), ' Inbox').on('click', (): void => {
                Nav.load(new Inbox()).then();
            });

            this._taskCard.getToolsElement().append(inbox);
        }

        this._startCard = new Card2({title: 'Start a workflow', bodyType: CardBodyType2.none});
        this._startCard.appendTo(new ContentCol2(row, ContentColSize2.colLg6).getElement());

        this._processCard = new Card2({title: 'My processes', bodyType: CardBodyType2.table});
        this._processCard.appendTo(this._addColumn());

        this._ended = new Switch2({label: 'Ended', enable: false});
        this._ended.getElement().addClass('d-inline-block mb-0 align-middle');
        this._ended.setChangeFn((): void => {
            this._loadProcesses().then();
        });
        this._processCard.getToolsElement().append(this._ended.getElement());

        this._processTable = new SimpleTable(['Workflow', 'Status', 'Open tasks', 'Started by', 'Started', 'Updated']);
        this._processBox = this._processTable.getResponsiveElement();
        this._processCard.getBodyElement().append(this._processBox);
        this._processEmpty = new EmptyState2({icon: 'fa-solid fa-gears', title: 'No processes', text: ''});
        this._processEmpty.getElement().addClass('d-none');
        this._processCard.getBodyElement().append(this._processEmpty.getElement());

        if (this._taskCard !== null) {
            const off = TaskEvents.on((): void => {
                this._reloadLater.trigger();
            });

            this._onUnload(off);
        }

        this._onUnload((): void => {
            this._reloadLater.cancel();
        });

        await Promise.all([this._loadTasks(), this._loadStarts(), this._loadProcesses()]);
    }

    /**
     * My open tasks: counts and the first ones of mine and my queues.
     * @protected
     */
    protected async _loadTasks(): Promise<void> {
        const card = this._taskCard;

        if (card === null) {
            return;
        }

        try {
            const [count, mine, queue] = await Promise.all([
                TaskApi.count(),
                TaskApi.list({scope: TaskScope.mine, limit: Home.TASKS}),
                TaskApi.list({scope: TaskScope.queue, limit: Home.TASKS})
            ]);
            const body = card.getBodyElement().empty();
            const list = Inbox.sort([...mine.list, ...queue.list], false).slice(0, Home.TASKS);

            const stats = jQuery('<div class="d-flex flex-wrap gap-4 mb-3"/>').appendTo(body);

            Home._stat(stats, 'Mine', count.mine);
            Home._stat(stats, 'Queue', count.queue);
            Home._stat(stats, 'Overdue', count.overdue, count.overdue > 0 ? 'text-danger' : '');

            if (list.length === 0) {
                body.append(new EmptyState2({icon: 'fa-solid fa-inbox', title: 'Nothing to do', text: 'New tasks for you or your groups show up here.'}).getElement());
                return;
            }

            const group = jQuery('<div class="list-group list-group-flush"/>').appendTo(body);

            for (const item of list) {
                group.append(this._taskItem(item));
            }
        } catch (e) {
            Toast.error(e);
        }
    }

    /**
     * One task in the list (click: task panel).
     * @param {TaskListItem} item
     * @returns {JQuery}
     * @protected
     */
    protected _taskItem(item: TaskListItem): JQuery {
        const el = jQuery('<button type="button" class="list-group-item list-group-item-action d-flex justify-content-between align-items-start gap-2"/>');
        const text = jQuery('<div class="text-start"/>').appendTo(el);

        text.append(jQuery('<div class="fw-semibold"/>').text(item.title), Html.muted(item.workflowName).addClass('small'));

        const badges = jQuery('<div class="d-flex flex-column align-items-end gap-1 small"/>').appendTo(el);

        badges.append(TaskFormat.status(item.status));

        if (item.due !== null) {
            badges.append(TaskFormat.due(item.due, item.status));
        }

        el.on('click', (): void => {
            TaskPanel.open(item.id, (): void => {
                this._reloadLater.trigger();
            }, Session.hasRight(Right.process_read) ? (processId: string): void => {
                Nav.load(new ProcessDetail(processId)).then();
            } : null).catch((e: unknown): void => {
                Toast.error(e);
            });
        });

        return el;
    }

    /**
     * Workflows I may start.
     * @protected
     */
    protected async _loadStarts(): Promise<void> {
        const card = this._startCard;

        if (card === null) {
            return;
        }

        card.showLoading();

        try {
            const list = await StartApi.list();
            const body = card.getBodyElement().empty();

            if (list.length === 0) {
                body.append(new EmptyState2({
                    icon: 'fa-solid fa-play',
                    title: 'No workflow to start',
                    text: 'Workflows show up here when you have a start permission for them.'
                }).getElement());
                return;
            }

            const group = jQuery('<div class="list-group list-group-flush"/>').appendTo(body);

            for (const item of list) {
                group.append(this._startItem(item));
            }
        } catch (e) {
            Toast.error(e);
        } finally {
            card.hideLoading();
        }
    }

    /**
     * One startable workflow.
     * @param {StartableWorkflow} item
     * @returns {JQuery}
     * @protected
     */
    protected _startItem(item: StartableWorkflow): JQuery {
        const el = jQuery('<div class="list-group-item d-flex justify-content-between align-items-center gap-2"/>');
        const text = jQuery('<div/>').appendTo(el);

        text.append(jQuery('<div class="fw-semibold"/>').text(item.name));

        if (item.description !== undefined) {
            text.append(Html.muted(item.description).addClass('small d-block'));
        }

        const button = new ButtonDefault2({title: 'Start', btnClass: ButtonClass2.primary, icon: 'fa-play'});

        button.getElement().addClass('btn-sm text-nowrap');
        button.setOnClickFn((): void => {
            StartDialog.open(item).then((id: string | null): void => {
                if (id !== null) {
                    Toast.success(`${item.name}: started`);
                    this._loadProcesses().then();
                }
            }).catch((e: unknown): void => {
                Toast.error(e);
            });
        });
        el.append(button.getElement());

        return el;
    }

    /**
     * My processes.
     * @protected
     */
    protected async _loadProcesses(): Promise<void> {
        const table = this._processTable;

        if (table === null) {
            return;
        }

        const ended = this._ended?.isEnable() === true;

        this._processCard?.showLoading();

        try {
            const result = await StartApi.processes({ended: ended});

            table.clear();

            for (const item of result.list) {
                this._processRow(table, item);
            }

            const empty = result.list.length === 0;

            this._processBox?.toggleClass('d-none', empty);
            this._processEmpty?.getElement().toggleClass('d-none', !empty);
            this._processEmpty?.setText(ended ? 'No ended processes.' : 'Processes you start show up here.');

            if (result.total > result.list.length) {
                table.addRow([Html.muted(`${result.list.length} of ${result.total} shown`), null, null, null, null, null]);
            }
        } catch (e) {
            Toast.error(e);
        } finally {
            this._processCard?.hideLoading();
        }
    }

    /**
     * One process row (link to the detail with process_read).
     * @param {SimpleTable} table
     * @param {MyProcessItem} item
     * @protected
     */
    protected _processRow(table: SimpleTable, item: MyProcessItem): void {
        const name = Session.hasRight(Right.process_read) ?
            Html.link(item.workflowName, (): void => {
                Nav.load(new ProcessDetail(item.id)).then();
            }) :
            Html.text(item.workflowName);
        const me = item.mine ? 'you' : item.startedBy;

        table.addRow([
            jQuery('<span/>').append(name, ' ', Html.muted(item.id.slice(0, 8)).addClass('small')),
            new Badge2({text: item.status, type: StatusStyle.process(item.status)}).getElement(),
            item.openTasks === 0 ? Html.muted('–') : Html.text(item.openTasks),
            me === null ? Html.muted('–') : Html.text(me),
            Format.dateTimeShort(item.created),
            Format.dateTimeShort(item.updated)
        ]);
    }

    /**
     * Number with a label.
     * @param {JQuery} target
     * @param {string} label
     * @param {number} value
     * @param {string} cssClass
     * @protected
     */
    protected static _stat(target: JQuery, label: string, value: number, cssClass: string = ''): void {
        jQuery('<div/>').append(
            jQuery('<div class="fs-4 fw-semibold lh-1"/>').addClass(cssClass).text(value),
            Html.muted(label).addClass('small')
        ).appendTo(target);
    }

}