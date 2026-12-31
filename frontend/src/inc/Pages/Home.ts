import {
    ActionList2,
    type ActionListItem2,
    ButtonClass2,
    Card2,
    CardBodyType2,
    DashboardGrid2,
    type DashboardGridItem2,
    DashboardSize2,
    StatTile2,
    Switch2
} from 'bambooo';
import {type MyProcessItem, Right, type StartableWorkflow, TaskScope} from 'flowtree-node-schemas';
import {Start as StartApi} from '../Api/Start';
import {Task as TaskApi} from '../Api/Task';
import {DashboardLayout} from '../Dashboard/DashboardLayout';
import {I18n} from '../I18n/I18n';
import {Nav} from '../Nav';
import {Session} from '../Session';
import {StartDialog} from '../Start/StartDialog';
import {TaskBell} from '../Task/TaskBell';
import {TaskEvents} from '../Task/TaskEvents';
import {TaskPanel} from '../Task/TaskPanel';
import {Debounce} from '../Utils/Debounce';
import {Format} from '../Utils/Format';
import {StatusStyle} from '../Utils/StatusStyle';
import {Toast} from '../Utils/Toast';
import {BasePage} from './BasePage';
import {Inbox} from './Inbox';
import {ProcessDetail} from './ProcessDetail';

/**
 * Home of participants, a dashboard grid (layout per user, editable): task counters, my open tasks, the workflows I
 * may start (start form) and my processes (started by me or of workflows I may follow). Tasks and processes reload on
 * task events.
 */
export class Home extends BasePage {

    /**
     * Page name (menu).
     */
    public static readonly NAME = 'home';

    /**
     * Tasks shown.
     */
    public static readonly TASKS = 5;

    /**
     * Name.
     * @protected
     */
    protected override _name: string = Home.NAME;

    /**
     * Counter tiles.
     * @protected
     */
    protected _mineTile: StatTile2 | null = null;
    protected _queueTile: StatTile2 | null = null;
    protected _overdueTile: StatTile2 | null = null;
    protected _runningTile: StatTile2 | null = null;

    /**
     * Lists.
     * @protected
     */
    protected _taskList: ActionList2 | null = null;
    protected _startList: ActionList2 | null = null;
    protected _processList: ActionList2 | null = null;

    /**
     * Cards with a loading overlay.
     * @protected
     */
    protected _startCard: Card2 | null = null;
    protected _processCard: Card2 | null = null;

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
        this._setTitle(I18n.t('Home'));

        const tasks = Session.hasRight(Right.task_work);
        const items: DashboardGridItem2[] = [];

        if (tasks) {
            this._mineTile = new StatTile2({label: I18n.t('My tasks'), icon: 'fa-solid fa-user-check', color: 'primary', onClick: (): void => {
                Nav.load(new Inbox(TaskScope.mine)).then();
            }});
            this._queueTile = new StatTile2({label: I18n.t('Queue'), icon: 'fa-solid fa-users', color: 'info', onClick: (): void => {
                Nav.load(new Inbox(TaskScope.queue)).then();
            }});
            this._overdueTile = new StatTile2({label: I18n.t('Overdue'), icon: 'fa-solid fa-clock', color: 'danger'});

            items.push(
                {id: 'mine', size: DashboardSize2.S, title: I18n.t('My tasks'), content: this._mineTile},
                {id: 'queue', size: DashboardSize2.S, title: I18n.t('Queue'), content: this._queueTile},
                {id: 'overdue', size: DashboardSize2.S, title: I18n.t('Overdue'), content: this._overdueTile}
            );
        }

        this._runningTile = new StatTile2({label: I18n.t('My running processes'), icon: 'fa-solid fa-gears', color: 'success'});
        items.push({id: 'running', size: DashboardSize2.S, title: I18n.t('My running processes'), content: this._runningTile});

        if (tasks) {
            const card = Home._card(I18n.t('My tasks'));
            const inbox = jQuery('<button type="button" class="btn btn-sm btn-outline-primary"/>')
            .append(jQuery('<i class="fa-solid fa-inbox me-1" aria-hidden="true"/>'), jQuery('<span/>').text(I18n.t('Inbox')))
            .on('click', (): void => {
                Nav.load(new Inbox()).then();
            });

            card.getToolsElement().append(inbox);
            this._taskList = new ActionList2({emptyIcon: 'fa-solid fa-inbox'});
            this._taskList.setEmptyText(I18n.t('New tasks for you or your groups show up here.'), I18n.t('Nothing to do'));
            card.getBodyElement().append(this._taskList.getElement());
            items.push({id: 'tasks', size: DashboardSize2.M, title: I18n.t('My tasks'), content: card});
        }

        this._startCard = Home._card(I18n.t('Start a workflow'));
        this._startList = new ActionList2({emptyIcon: 'fa-solid fa-play'});
        this._startList.setEmptyText(I18n.t('Workflows show up here when you have a start permission for them.'), I18n.t('No workflow to start'));
        this._startCard.getBodyElement().append(this._startList.getElement());
        items.push({id: 'start', size: DashboardSize2.M, title: I18n.t('Start a workflow'), content: this._startCard});

        this._processCard = Home._card(I18n.t('My processes'));
        this._ended = new Switch2({label: I18n.t('Ended'), enable: false});
        this._ended.getElement().addClass('d-inline-block mb-0 align-middle');
        this._ended.setChangeFn((): void => {
            this._loadProcesses().then();
        });
        this._processCard.getToolsElement().append(this._ended.getElement());
        this._processList = new ActionList2({emptyIcon: 'fa-solid fa-gears'});
        this._processCard.getBodyElement().append(this._processList.getElement());
        items.push({id: 'processes', size: DashboardSize2.L, title: I18n.t('My processes'), content: this._processCard});

        const grid = new DashboardGrid2({items: items});
        const layout = new DashboardLayout(Home.NAME, grid);

        layout.addTools(this.getContent().getContentFluidElement(), (): void => {
            Nav.load(new Home()).then();
        });
        this.getContent().getContentFluidElement().append(grid.getElement());

        if (tasks) {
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
     * Card of a grid cell (list body without padding).
     * @param {string} title
     * @returns {Card2}
     * @protected
     */
    protected static _card(title: string): Card2 {
        const card = new Card2({title: title, bodyType: CardBodyType2.none});

        card.getElement().addClass('h-100 mb-0');
        card.getBodyElement().addClass('p-0');

        return card;
    }

    /**
     * Counters and the first open tasks of mine and my queues.
     * @protected
     */
    protected async _loadTasks(): Promise<void> {
        const list = this._taskList;

        if (list === null) {
            return;
        }

        try {
            const [count, mine, queue] = await Promise.all([
                TaskApi.count(),
                TaskApi.list({scope: TaskScope.mine, limit: Home.TASKS}),
                TaskApi.list({scope: TaskScope.queue, limit: Home.TASKS})
            ]);

            this._mineTile?.setValue(count.mine);
            this._queueTile?.setValue(count.queue);
            this._overdueTile?.setValue(count.overdue);
            this._overdueTile?.setValueColor(count.overdue > 0 ? 'danger' : '');

            list.setItems(Inbox.sort([...mine.list, ...queue.list], false).slice(0, Home.TASKS).map((item): ActionListItem2 => TaskBell.item(item, (id: string): void => {
                this._openTask(id);
            })));
        } catch (e) {
            Toast.error(e);
        }
    }

    /**
     * Open the task panel.
     * @param {string} id
     * @protected
     */
    protected _openTask(id: string): void {
        TaskPanel.open(id, (): void => {
            this._reloadLater.trigger();
        }, Session.hasRight(Right.process_read) ? (processId: string): void => {
            Nav.load(new ProcessDetail(processId)).then();
        } : null).catch((e: unknown): void => {
            Toast.error(e);
        });
    }

    /**
     * Workflows I may start.
     * @protected
     */
    protected async _loadStarts(): Promise<void> {
        const card = this._startCard;
        const list = this._startList;

        if (card === null || list === null) {
            return;
        }

        card.showLoading();

        try {
            list.setItems((await StartApi.list()).map((item: StartableWorkflow): ActionListItem2 => ({
                id: item.workflow,
                title: item.name,
                subtitle: item.description,
                icon: 'fa-solid fa-diagram-project text-body-secondary',
                actions: [{
                    title: I18n.t('Start'),
                    icon: 'fa-solid fa-play',
                    btnClass: ButtonClass2.primary,
                    onClick: (): void => {
                        this._start(item);
                    }
                }]
            })));
        } catch (e) {
            Toast.error(e);
        } finally {
            card.hideLoading();
        }
    }

    /**
     * Start a workflow (start form dialog).
     * @param {StartableWorkflow} item
     * @protected
     */
    protected _start(item: StartableWorkflow): void {
        StartDialog.open(item).then((id: string | null): void => {
            if (id !== null) {
                Toast.success(I18n.t('%s: started', item.name));
                this._loadProcesses().then();
            }
        }).catch((e: unknown): void => {
            Toast.error(e);
        });
    }

    /**
     * My processes.
     * @protected
     */
    protected async _loadProcesses(): Promise<void> {
        const list = this._processList;

        if (list === null) {
            return;
        }

        const ended = this._ended?.isEnable() === true;

        this._processCard?.showLoading();

        try {
            const [result, running] = await Promise.all([
                StartApi.processes({ended: ended}),
                ended ? StartApi.processes({ended: false, limit: 1}) : null
            ]);

            this._runningTile?.setValue((running ?? result).total);
            list.setEmptyText(ended ? I18n.t('No ended processes.') : I18n.t('Processes you start show up here.'), I18n.t('No processes'));
            list.setItems(result.list.map((item: MyProcessItem): ActionListItem2 => this._processItem(item)));
        } catch (e) {
            Toast.error(e);
        } finally {
            this._processCard?.hideLoading();
        }
    }

    /**
     * One process (opens the detail with process_read).
     * @param {MyProcessItem} item
     * @returns {ActionListItem2}
     * @protected
     */
    protected _processItem(item: MyProcessItem): ActionListItem2 {
        const sub: string[] = [item.id.slice(0, 8)];
        const by = item.mine ? I18n.t('you') : item.startedBy;

        if (by !== null) {
            sub.push(I18n.t('started by %s', by));
        }

        sub.push(I18n.t('started %s', Format.dateTimeShort(item.created)?.text() ?? '-'));

        const result: ActionListItem2 = {
            id: item.id,
            title: item.workflowName,
            subtitle: sub.join(' · '),
            icon: 'fa-solid fa-gears text-body-secondary',
            badges: [{text: StatusStyle.processLabel(item.status), type: StatusStyle.process(item.status)}],
            meta: item.openTasks === 0 ? Format.dateTimeShort(item.updated)?.text() ?? '' : I18n.t('%d open tasks', item.openTasks)
        };

        if (Session.hasRight(Right.process_read)) {
            result.onClick = (): void => {
                Nav.load(new ProcessDetail(item.id)).then();
            };
        }

        return result;
    }

}