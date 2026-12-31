import {Card2, CardBodyType2} from 'bambooo';
import {Right, type TaskListItem, TaskScope, TaskStatus} from 'flowtree-node-schemas';
import {Task as TaskApi} from '../Api/Task';
import {Session} from '../Session';
import {Format} from '../Utils/Format';
import {Html} from '../Utils/Html';
import {SimpleTable} from '../Utils/SimpleTable';
import {TaskEvents} from './TaskEvents';
import {TaskFormat} from './TaskFormat';
import {TaskPanel} from './TaskPanel';
import {I18n} from '../I18n/I18n';

/**
 * Card "Tasks" of the process detail: the user tasks of one process (open and finished, who, when, outcome).
 * task_admin sees all of them; other users the ones of their inbox and queue. Hidden while there are none.
 */
export class ProcessTaskCard {

    /**
     * All states.
     */
    public static readonly ALL_STATUS: TaskStatus[] = Object.values(TaskStatus);

    /**
     * Card.
     * @protected
     */
    protected _card: Card2;

    /**
     * Table.
     * @protected
     */
    protected _table: SimpleTable;

    /**
     * Unsubscribe.
     * @protected
     */
    protected _off: () => void;

    /**
     * Constructor.
     * @param {JQuery} target
     * @param {string} _processId
     */
    public constructor(target: JQuery, protected readonly _processId: string) {
        this._card = new Card2({title: I18n.t('Tasks'), bodyType: CardBodyType2.table});
        this._card.appendTo(target);
        this._card.getElement().addClass('d-none');
        this._table = new SimpleTable([I18n.t('Task'), I18n.t('Entry'), I18n.t('Status'), I18n.t('Priority'), I18n.t('Due'), I18n.t('Claimed / done by'), I18n.t('Outcome'), I18n.t('Created'), I18n.t('Finished')]);
        this._card.getBodyElement().append(this._table.getResponsiveElement());
        this._off = TaskEvents.on((event): void => {
            if (event.process === this._processId) {
                this.reload().then();
            }
        });
    }

    /**
     * Tasks of the process for the current user.
     * @returns {Promise<TaskListItem[]>}
     */
    public async load(): Promise<TaskListItem[]> {
        const base = {process: this._processId, status: ProcessTaskCard.ALL_STATUS, limit: 500};

        if (Session.hasRight(Right.task_admin)) {
            return (await TaskApi.list({...base, scope: TaskScope.all})).list;
        }

        const [mine, queue] = await Promise.all([
            TaskApi.list({...base, scope: TaskScope.mine}),
            TaskApi.list({...base, scope: TaskScope.queue})
        ]);
        const byId = new Map<string, TaskListItem>();

        for (const item of [...mine.list, ...queue.list]) {
            byId.set(item.id, item);
        }

        return [...byId.values()];
    }

    /**
     * Load and render.
     */
    public async reload(): Promise<void> {
        if (!Session.hasRight(Right.task_work)) {
            return;
        }

        let list: TaskListItem[];

        try {
            list = await this.load();
        } catch (e) {
            console.error(e);
            return;
        }

        this._table.clear();
        this._card.getElement().toggleClass('d-none', list.length === 0);

        const me = Session.getUser()?.id;

        for (const item of list.sort((a, b): number => b.created - a.created)) {
            const active = TaskFormat.ACTIVE.includes(item.status);
            const byId = item.completedBy ?? item.claimedBy;
            const byName = item.completedByName ?? item.claimedByName;

            this._table.addRow([
                Html.link(item.title, (): void => {
                    TaskPanel.open(item.id, (): void => {
                        this.reload().then();
                    }).catch((e: unknown): void => {
                        console.error(e);
                    });
                }),
                Html.code(item.entry),
                TaskFormat.status(item.status),
                TaskFormat.priority(item.priority),
                active ? TaskFormat.due(item.due, item.status) : Format.dateTimeShort(item.due),
                byName === null ? null : Html.text(byId === me ? I18n.t('you') : byName),
                item.outcome,
                Format.dateTimeShort(item.created),
                Format.dateTimeShort(item.completedAt)
            ]);
        }
    }

    /**
     * Stop listening.
     */
    public destroy(): void {
        this._off();
    }

}