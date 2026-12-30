import {randomUUID} from 'node:crypto';
import type {ProcessState, TaskInfo, Token} from '@stefanwerfling/flowtree';
import {TaskChange, TaskStatus} from 'flowtree-node-schemas';
import {type EntityManager, In} from 'typeorm';
import {TaskCandidateEntity} from '../Db/Entities/TaskCandidateEntity.js';
import {TaskEntity} from '../Db/Entities/TaskEntity.js';
import type {ProcessStoreHook} from './MariaDbProcessStore.js';

/**
 * Change of a task row (for events).
 */
export type TaskIndexChange = {
    id: string;
    process: string;
    workflow: string;
    change: TaskChange;
};

/**
 * Candidate kinds.
 */
export enum TaskCandidateKind {
    user = 'user',
    group = 'group',
    role = 'role'
}

/**
 * Task of a waiting token.
 */
type WaitingTask = {
    token: Token;
    task: TaskInfo;
};

/**
 * TaskIndex - keeps table `task` (+ `task_candidate`) in step with the tokens that wait for a user task
 * (`token.wait.task`), in the transaction of MariaDbProcessStore.save():
 * - a new waiting task → row `open` with its candidates
 * - a pending submission (outcome set by TaskService) whose token waits for the event again with errors → the
 *   submission was rejected by the entry: pending fields cleared
 * - a row whose task is gone → `done` (submission pending and the token left the entry), `expired` (due passed) or
 *   `cancelled` (token cancelled / process ended otherwise / entry failed)
 * Rows of deleted processes are removed.
 */
export class TaskIndex implements ProcessStoreHook {

    /**
     * Max. length of a candidate value / title.
     */
    public static readonly VALUE_LENGTH = 128;
    public static readonly TITLE_LENGTH = 255;

    /**
     * Event of a final status.
     */
    public static readonly CHANGE: Readonly<Record<string, TaskChange>> = {
        [TaskStatus.done]: TaskChange.done,
        [TaskStatus.expired]: TaskChange.expired,
        [TaskStatus.cancelled]: TaskChange.cancelled
    };

    protected _emit: (changes: TaskIndexChange[]) => void;

    /**
     * Constructor.
     * @param {Function} emit called after the commit with the changes (not called when there are none)
     */
    public constructor(emit: (changes: TaskIndexChange[]) => void) {
        this._emit = emit;
    }

    /**
     * Key of a task: token + creation time (a token can wait for several user tasks one after the other).
     * @param {string} tokenId
     * @param {number} created
     * @returns {string}
     */
    public static key(tokenId: string, created: number): string {
        return `${tokenId}#${created}`;
    }

    /**
     * Waiting tasks of a state.
     * @param {ProcessState} state
     * @returns {WaitingTask[]}
     */
    public static waiting(state: ProcessState): WaitingTask[] {
        const result: WaitingTask[] = [];

        for (const token of state.tokens) {
            const task = token.wait?.task;

            if (task !== undefined) {
                result.push({token: token, task: task});
            }
        }

        return result;
    }

    /**
     * Candidate rows of a task.
     * @param {string} taskId
     * @param {{users: string[]; groups: string[]; roles: string[];}} assignees
     * @returns {TaskCandidateEntity[]}
     */
    public static candidates(taskId: string, assignees: {users: readonly string[]; groups: readonly string[]; roles: readonly string[];}): TaskCandidateEntity[] {
        const rows = new Map<string, TaskCandidateEntity>();
        const add = (kind: TaskCandidateKind, values: readonly string[]): void => {
            for (const raw of values) {
                const value = raw.trim().slice(0, TaskIndex.VALUE_LENGTH);

                if (value !== '') {
                    const row = new TaskCandidateEntity();

                    row.taskId = taskId;
                    row.kind = kind;
                    row.value = value;
                    rows.set(`${kind}:${value}`, row);
                }
            }
        };

        add(TaskCandidateKind.user, assignees.users);
        add(TaskCandidateKind.group, assignees.groups);
        add(TaskCandidateKind.role, assignees.roles);

        return [...rows.values()];
    }

    public async saved(manager: EntityManager, state: ProcessState, now: number): Promise<(() => void) | void> {
        const waiting = TaskIndex.waiting(state);
        const open = await manager.find(TaskEntity, {where: {processId: state.id, status: In([TaskStatus.open, TaskStatus.claimed])}});

        if (waiting.length === 0 && open.length === 0) {
            return undefined;
        }

        const changes: TaskIndexChange[] = [];
        const rows = new Map(open.map((r: TaskEntity): [string, TaskEntity] => [TaskIndex.key(r.tokenId, r.created), r]));
        const change = (row: TaskEntity, kind: TaskChange): void => {
            changes.push({id: row.id, process: row.processId, workflow: row.workflowId, change: kind});
        };

        for (const {token, task} of waiting) {
            const key = TaskIndex.key(token.id, task.created);
            const row = rows.get(key);

            if (row === undefined) {
                // eslint-disable-next-line no-await-in-loop -- one insert per new task
                const created = await this._insert(manager, state, token, task, now);

                if (created !== null) {
                    change(created, TaskChange.created);
                }

                continue;
            }

            rows.delete(key);

            // pending submission rejected by the entry: it waits for the event again, with errors
            if (row.outcome !== null && token.wait?.event !== null && (task.errors?.length ?? 0) > 0) {
                // eslint-disable-next-line no-await-in-loop -- one update per changed task
                await manager.update(TaskEntity, {id: row.id}, {outcome: null, completedBy: null, completedAt: null, updated: now});
                change(row, TaskChange.updated);
            }
        }

        // tasks no longer waited for
        for (const row of rows.values()) {
            const token = state.tokens.find((t: Token): boolean => t.id === row.tokenId);
            // the token went on (another entry, or a new task of the same entry in a loop); still at the entry without
            // a task = the entry failed on the rerun
            const next = token?.wait?.task;
            const left = token === undefined || token.entry !== row.entryId || (next !== undefined && next.created !== row.created);
            let status: TaskStatus;

            if (row.outcome !== null && left) {
                status = TaskStatus.done;
            } else if (row.due !== null && row.due <= now) {
                status = TaskStatus.expired;
            } else {
                status = TaskStatus.cancelled;
            }

            const values: Partial<TaskEntity> = {status: status, updated: now};

            if (status !== TaskStatus.done) {
                Object.assign(values, {outcome: null, completedBy: null, completedAt: now});
            }

            // eslint-disable-next-line no-await-in-loop -- one update per finished task
            await manager.update(TaskEntity, {id: row.id}, values);
            change(row, TaskIndex.CHANGE[status]);
        }

        if (changes.length === 0) {
            return undefined;
        }

        return (): void => this._emit(changes);
    }

    public async deleted(manager: EntityManager, processIds: string[]): Promise<void> {
        const ids = (await manager.createQueryBuilder(TaskEntity, 't').select('t.id').where('t.process_id IN (:...ids)', {ids: processIds}).getMany())
        .map((t: TaskEntity): string => t.id);

        if (ids.length > 0) {
            await manager.createQueryBuilder().delete().from(TaskCandidateEntity).where('task_id IN (:...ids)', {ids: ids}).execute();
            await manager.createQueryBuilder().delete().from(TaskEntity).where('id IN (:...ids)', {ids: ids}).execute();
        }
    }

    /**
     * Insert the row of a new task (null when a row with the same key exists already, e.g. finished).
     * @param {EntityManager} manager
     * @param {ProcessState} state
     * @param {Token} token
     * @param {TaskInfo} task
     * @param {number} now
     * @returns {Promise<TaskEntity|null>}
     * @protected
     */
    protected async _insert(manager: EntityManager, state: ProcessState, token: Token, task: TaskInfo, now: number): Promise<TaskEntity | null> {
        const exists = await manager.existsBy(TaskEntity, {processId: state.id, tokenId: token.id, created: task.created});

        if (exists) {
            return null;
        }

        const row = new TaskEntity();

        row.id = randomUUID();
        row.processId = state.id;
        row.tokenId = token.id;
        row.entryId = token.entry;
        row.workflowId = state.workflow;
        row.tenant = state.tenant;
        row.title = task.title.slice(0, TaskIndex.TITLE_LENGTH);
        row.priority = task.priority;
        row.due = task.due;
        row.created = task.created;
        row.status = TaskStatus.open;
        row.claimedBy = null;
        row.claimedAt = null;
        row.completedBy = null;
        row.completedAt = null;
        row.outcome = null;
        row.updated = now;

        await manager.insert(TaskEntity, row);

        const candidates = TaskIndex.candidates(row.id, task.assignees);

        if (candidates.length > 0) {
            await manager.insert(TaskCandidateEntity, candidates);
        }

        return row;
    }

}