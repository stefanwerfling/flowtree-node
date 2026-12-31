import {DBHelper} from '@stefanwerfling/figtree';
import {
    FormValidator,
    ParamPath,
    type ProcessEngine,
    type ProcessState,
    StopReason,
    type TaskFieldError,
    type TaskInfo,
    type TaskOutcome,
    TaskPriority,
    type Token
} from '@stefanwerfling/flowtree';
import {
    Right,
    type Role,
    ROLE_RIGHTS,
    TaskChange,
    type TaskCandidates,
    type TaskDetail,
    type ProcessListTask,
    type TaskListItem,
    type TaskListRequest,
    TaskScope,
    TaskStatus
} from 'flowtree-node-schemas';
import {type EntityManager, In, type SelectQueryBuilder} from 'typeorm';
import {TaskCandidateEntity} from '../Db/Entities/TaskCandidateEntity.js';
import {TaskEntity} from '../Db/Entities/TaskEntity.js';
import {UserEntity} from '../Db/Entities/UserEntity.js';
import type {MariaDbProcessStore} from '../Engine/MariaDbProcessStore.js';
import {TaskCandidateKind, TaskIndex} from '../Engine/TaskIndex.js';
import {EventHub} from './EventHub.js';
import {GroupService} from './GroupService.js';
import {TaskServiceError} from './TaskServiceError.js';

/**
 * The user working on tasks (from the session, never from a request).
 */
export type TaskViewer = {
    id: string;
    username: string;
    role: Role;
    groups: string[];
    admin: boolean;
};

/**
 * Result of a submission.
 */
export type TaskSubmitResult = {
    ok: boolean;
    errors: TaskFieldError[];
};

/**
 * TaskService - task lists, claim / release, submit (resumes the process), reassign. Access: candidates (user name,
 * group name, role; no candidates = every user with task_work), the claimer, and task_admin (all tasks). The task
 * index itself is written by TaskIndex on every process save.
 */
export class TaskService {

    /**
     * Statuses of unfinished tasks.
     */
    public static readonly ACTIVE: readonly TaskStatus[] = [TaskStatus.open, TaskStatus.claimed];

    protected _engine: ProcessEngine;

    protected _store: MariaDbProcessStore;

    protected _now: () => number;

    /**
     * Constructor.
     * @param {ProcessEngine} engine
     * @param {MariaDbProcessStore} store
     * @param {Function} now
     */
    public constructor(engine: ProcessEngine, store: MariaDbProcessStore, now: () => number = Date.now) {
        this._engine = engine;
        this._store = store;
        this._now = now;
    }

    /**
     * Viewer of a logged in user.
     * @param {string} userId
     * @returns {Promise<TaskViewer>}
     * @throws {TaskServiceError} unknown / disabled user
     */
    public static async viewer(userId: string): Promise<TaskViewer> {
        const user = await (await DBHelper.getRepository(UserEntity)).findOne({where: {id: userId}});

        if (user === null || user.disabled) {
            throw new TaskServiceError(TaskServiceError.FORBIDDEN, 'unknown or disabled user');
        }

        const role = user.role as Role;

        return {
            id: user.id,
            username: user.username,
            role: role,
            groups: await GroupService.namesOf(user.id),
            admin: ROLE_RIGHTS[role]?.includes(Right.task_admin) ?? false
        };
    }

    /**
     * Claim needed before submitting: the task asks for it and it is not assigned to exactly one user.
     * @param {TaskInfo|null} info
     * @param {TaskCandidates} candidates
     * @returns {boolean}
     */
    public static needsClaim(info: TaskInfo | null, candidates: TaskCandidates): boolean {
        if (info === null || !info.claim) {
            return false;
        }

        return !(candidates.users.length === 1 && candidates.groups.length === 0 && candidates.roles.length === 0);
    }

    /**
     * Viewer is a candidate.
     * @param {TaskViewer} viewer
     * @param {TaskCandidates} candidates
     * @returns {boolean}
     */
    public static isCandidate(viewer: TaskViewer, candidates: TaskCandidates): boolean {
        if (candidates.users.length === 0 && candidates.groups.length === 0 && candidates.roles.length === 0) {
            return true;
        }

        return candidates.users.includes(viewer.username) ||
            candidates.roles.includes(viewer.role) ||
            candidates.groups.some((g: string): boolean => viewer.groups.includes(g));
    }

    /**
     * Task list.
     * @param {TaskViewer} viewer
     * @param {TaskListRequest} request
     * @param {Map<string, string>} workflowNames
     * @returns {Promise<{total: number; list: TaskListItem[];}>}
     */
    public async list(viewer: TaskViewer, request: TaskListRequest, workflowNames: ReadonlyMap<string, string> = new Map()): Promise<{total: number; list: TaskListItem[];}> {
        const query = await this._scoped(viewer, request.scope);
        const status = request.status ?? TaskService.ACTIVE;

        if (status.length === 0) {
            return {total: 0, list: []};
        }

        query.andWhere('t.status IN (:...status)', {status: status});

        if (request.workflow !== undefined) {
            query.andWhere('t.workflow_id = :workflow', {workflow: request.workflow});
        }

        if (request.process !== undefined) {
            query.andWhere('t.process_id = :process', {process: request.process});
        }

        if (request.overdue === true) {
            query.andWhere('t.due IS NOT NULL AND t.due < :now', {now: this._now()});
        }

        const limit = Math.min(500, Math.max(1, request.limit ?? 50));
        const [rows, total] = await query
        .orderBy('CASE WHEN t.due IS NULL THEN 1 ELSE 0 END', 'ASC')
        .addOrderBy('t.due', 'ASC')
        .addOrderBy('t.created', 'ASC')
        .skip(Math.max(0, request.offset ?? 0))
        .take(limit)
        .getManyAndCount();

        return {total: total, list: await this._items(rows, workflowNames)};
    }

    /**
     * Counts for the bell.
     * @param {TaskViewer} viewer
     * @returns {Promise<{mine: number; queue: number; overdue: number;}>}
     */
    public async count(viewer: TaskViewer): Promise<{mine: number; queue: number; overdue: number;}> {
        const now = this._now();
        const active = (q: SelectQueryBuilder<TaskEntity>): SelectQueryBuilder<TaskEntity> => q.andWhere('t.status IN (:...status)', {status: TaskService.ACTIVE});
        const mine = await active(await this._scoped(viewer, TaskScope.mine)).getCount();
        const queue = await active(await this._scoped(viewer, TaskScope.queue)).getCount();
        const overdue = await active(await this._scoped(viewer, TaskScope.mine)).andWhere('t.due IS NOT NULL AND t.due < :now', {now: now}).getCount() +
            await active(await this._scoped(viewer, TaskScope.queue)).andWhere('t.due IS NOT NULL AND t.due < :now', {now: now}).getCount();

        return {mine: mine, queue: queue, overdue: overdue};
    }

    /**
     * Task with its form.
     * @param {TaskViewer} viewer
     * @param {string} id
     * @param {Map<string, string>} workflowNames
     * @returns {Promise<TaskDetail>}
     * @throws {TaskServiceError}
     */
    public async get(viewer: TaskViewer, id: string, workflowNames: ReadonlyMap<string, string> = new Map()): Promise<TaskDetail> {
        const row = await this._row(id);
        const candidates = await this._candidates(row.id);

        this._assertVisible(viewer, row, candidates);

        const [item] = await this._items([row], workflowNames, new Map([[row.id, candidates]]));
        const state = await this._engine.get(row.processId);
        const waiting = state === null ? null : this._waiting(state, row);
        const info = waiting?.task ?? null;
        const needsClaim = TaskService.needsClaim(info, candidates);
        const active = TaskService.ACTIVE.includes(row.status as TaskStatus) && row.outcome === null;
        const candidate = TaskService.isCandidate(viewer, candidates);

        return {
            ...item,
            info: info,
            needsClaim: needsClaim,
            canClaim: active && row.claimedBy === null && candidate,
            canSubmit: active && waiting !== null && waiting.ready && (row.claimedBy === viewer.id || (row.claimedBy === null && !needsClaim && candidate))
        };
    }

    /**
     * Claim (fails when someone else holds it).
     * @param {TaskViewer} viewer
     * @param {string} id
     * @throws {TaskServiceError}
     */
    public async claim(viewer: TaskViewer, id: string): Promise<void> {
        const row = await this._row(id);

        if (!TaskService.isCandidate(viewer, await this._candidates(id))) {
            throw new TaskServiceError(TaskServiceError.FORBIDDEN, 'you are not a candidate of this task');
        }

        const result = await (await DBHelper.getRepository(TaskEntity)).createQueryBuilder()
        .update(TaskEntity)
        .set({status: TaskStatus.claimed, claimedBy: viewer.id, claimedAt: this._now(), updated: this._now()})
        .where('id = :id AND status = :open AND claimed_by IS NULL AND outcome IS NULL', {id: id, open: TaskStatus.open})
        .execute();

        if (result.affected !== 1) {
            throw new TaskServiceError(TaskServiceError.CONFLICT, 'the task is claimed by someone else or no longer open');
        }

        EventHub.task(row.id, row.processId, row.workflowId, TaskChange.updated);
    }

    /**
     * Release a claim (the claimer or task_admin).
     * @param {TaskViewer} viewer
     * @param {string} id
     * @throws {TaskServiceError}
     */
    public async release(viewer: TaskViewer, id: string): Promise<void> {
        const row = await this._row(id);

        if (row.claimedBy !== viewer.id && !viewer.admin) {
            throw new TaskServiceError(TaskServiceError.FORBIDDEN, 'only the claimer can release the task');
        }

        const result = await (await DBHelper.getRepository(TaskEntity)).createQueryBuilder()
        .update(TaskEntity)
        .set({status: TaskStatus.open, claimedBy: null, claimedAt: null, updated: this._now()})
        .where('id = :id AND status = :claimed AND outcome IS NULL', {id: id, claimed: TaskStatus.claimed})
        .execute();

        if (result.affected !== 1) {
            throw new TaskServiceError(TaskServiceError.CONFLICT, 'the task is not claimed or already submitted');
        }

        EventHub.task(row.id, row.processId, row.workflowId, TaskChange.updated);
    }

    /**
     * Submit: checked against the stored task (outcome, form), then the process is resumed; the entry checks again.
     * @param {TaskViewer} viewer
     * @param {string} id
     * @param {string} outcomeId
     * @param {Record<string, unknown>} values
     * @returns {Promise<TaskSubmitResult>}
     * @throws {TaskServiceError}
     */
    public async submit(viewer: TaskViewer, id: string, outcomeId: string, values: Readonly<Record<string, unknown>>): Promise<TaskSubmitResult> {
        const row = await this._row(id);

        if (!TaskService.ACTIVE.includes(row.status as TaskStatus) || row.outcome !== null) {
            throw new TaskServiceError(TaskServiceError.CONFLICT, 'the task is already done');
        }

        const candidates = await this._candidates(id);
        const state = await this._engine.get(row.processId);
        const waiting = state === null ? null : this._waiting(state, row);

        if (state === null || waiting === null || !waiting.ready) {
            throw new TaskServiceError(TaskServiceError.CONFLICT, 'the task is no longer waiting');
        }

        const info = waiting.task;

        if (row.claimedBy !== null && row.claimedBy !== viewer.id) {
            throw new TaskServiceError(TaskServiceError.FORBIDDEN, 'the task is claimed by someone else');
        }

        if (row.claimedBy === null) {
            if (!TaskService.isCandidate(viewer, candidates)) {
                throw new TaskServiceError(TaskServiceError.FORBIDDEN, 'you are not a candidate of this task');
            }

            if (TaskService.needsClaim(info, candidates)) {
                throw new TaskServiceError(TaskServiceError.CONFLICT, 'claim the task first');
            }
        }

        const outcome = info.outcomes.find((o: TaskOutcome): boolean => o.id === outcomeId);

        if (outcome === undefined) {
            return {ok: false, errors: [{key: '', message: `Unknown outcome "${outcomeId}"`}]};
        }

        let checked: Record<string, unknown> = {};

        if (info.form !== undefined) {
            const validation = FormValidator.validate(info.form, values, {required: outcome.validate !== false});

            if (!validation.ok) {
                return {ok: false, errors: validation.errors};
            }

            checked = validation.values;
        }

        const now = this._now();
        const reserved = await (await DBHelper.getRepository(TaskEntity)).createQueryBuilder()
        .update(TaskEntity)
        .set({outcome: outcome.id, completedBy: viewer.id, completedAt: now, updated: now})
        .where('id = :id AND outcome IS NULL AND status IN (:...active) AND (claimed_by IS NULL OR claimed_by = :me)', {id: id, active: TaskService.ACTIVE, me: viewer.id})
        .execute();

        if (reserved.affected !== 1) {
            throw new TaskServiceError(TaskServiceError.CONFLICT, 'the task was submitted or claimed by someone else');
        }

        const key = await this._resultKey(state, row.entryId);
        const data = ParamPath.set({}, key, {outcome: outcome.id, values: checked, by: viewer.id, at: now});
        let resumed = 0;

        try {
            resumed = await this._engine.resume(row.processId, 'task', data, row.tokenId);
        } finally {
            if (resumed === 0) {
                await (await DBHelper.getRepository(TaskEntity)).update({id: id, completedBy: viewer.id}, {outcome: null, completedBy: null, completedAt: null, updated: this._now()});
            }
        }

        if (resumed === 0) {
            throw new TaskServiceError(TaskServiceError.CONFLICT, 'the task is no longer waiting');
        }

        EventHub.task(row.id, row.processId, row.workflowId, TaskChange.updated);

        return {ok: true, errors: []};
    }

    /**
     * Reassign (task_admin): replace the candidates and / or hand the task to a user.
     * @param {TaskViewer} viewer
     * @param {string} id
     * @param {TaskCandidates|undefined} candidates
     * @param {string|null|undefined} claimedBy
     * @throws {TaskServiceError}
     */
    public async assign(viewer: TaskViewer, id: string, candidates?: TaskCandidates, claimedBy?: string | null): Promise<void> {
        if (!viewer.admin) {
            throw new TaskServiceError(TaskServiceError.FORBIDDEN, 'reassigning needs the right task_admin');
        }

        const row = await this._row(id);

        if (!TaskService.ACTIVE.includes(row.status as TaskStatus) || row.outcome !== null) {
            throw new TaskServiceError(TaskServiceError.CONFLICT, 'the task is already done');
        }

        if (typeof claimedBy === 'string' && await (await DBHelper.getRepository(UserEntity)).countBy({id: claimedBy}) !== 1) {
            throw new TaskServiceError(TaskServiceError.NOT_FOUND, `unknown user ${claimedBy}`);
        }

        const source = await DBHelper.getDataSource();
        const now = this._now();

        await source.transaction(async(manager: EntityManager): Promise<void> => {
            if (candidates !== undefined) {
                await manager.delete(TaskCandidateEntity, {taskId: id});

                const rows = TaskIndex.candidates(id, candidates);

                if (rows.length > 0) {
                    await manager.insert(TaskCandidateEntity, rows);
                }
            }

            if (claimedBy === undefined) {
                await manager.update(TaskEntity, {id: id}, {updated: now});
            } else {
                await manager.update(TaskEntity, {id: id}, typeof claimedBy === 'string' ?
                    {status: TaskStatus.claimed, claimedBy: claimedBy, claimedAt: now, updated: now} :
                    {status: TaskStatus.open, claimedBy: null, claimedAt: null, updated: now});
            }
        });

        EventHub.task(row.id, row.processId, row.workflowId, TaskChange.updated);
    }

    /**
     * Query of the tasks a viewer may see in a scope.
     * @param {TaskViewer} viewer
     * @param {TaskScope} scope
     * @returns {Promise<SelectQueryBuilder<TaskEntity>>}
     * @throws {TaskServiceError} scope all without task_admin
     * @protected
     */
    protected async _scoped(viewer: TaskViewer, scope: TaskScope): Promise<SelectQueryBuilder<TaskEntity>> {
        const query = (await DBHelper.getRepository(TaskEntity)).createQueryBuilder('t');
        const params = {
            me: viewer.id,
            username: viewer.username,
            role: viewer.role,
            // IN () is not valid SQL
            groups: viewer.groups.length === 0 ? ['\u0000'] : viewer.groups,
            kUser: TaskCandidateKind.user,
            kGroup: TaskCandidateKind.group,
            kRole: TaskCandidateKind.role
        };
        const direct = 'EXISTS (SELECT 1 FROM task_candidate cu WHERE cu.task_id = t.id AND cu.kind = :kUser AND cu.value = :username)';
        const shared = '(EXISTS (SELECT 1 FROM task_candidate cs WHERE cs.task_id = t.id AND ' +
            '((cs.kind = :kGroup AND cs.value IN (:...groups)) OR (cs.kind = :kRole AND cs.value = :role))) ' +
            'OR NOT EXISTS (SELECT 1 FROM task_candidate cn WHERE cn.task_id = t.id))';

        switch (scope) {
            case TaskScope.mine:
                return query.where(`(t.claimed_by = :me OR t.completed_by = :me OR (t.claimed_by IS NULL AND ${direct}))`, params);

            case TaskScope.queue:
                return query.where(`(t.claimed_by IS NULL AND NOT ${direct} AND ${shared})`, params);

            default:
                if (!viewer.admin) {
                    throw new TaskServiceError(TaskServiceError.FORBIDDEN, 'all tasks need the right task_admin');
                }

                return query.where('1 = 1');
        }
    }

    /**
     * Row by id.
     * @param {string} id
     * @returns {Promise<TaskEntity>}
     * @throws {TaskServiceError}
     * @protected
     */
    protected async _row(id: string): Promise<TaskEntity> {
        const row = await (await DBHelper.getRepository(TaskEntity)).findOne({where: {id: id}});

        if (row === null) {
            throw new TaskServiceError(TaskServiceError.NOT_FOUND, `unknown task ${id}`);
        }

        return row;
    }

    /**
     * Candidates of a task.
     * @param {string} id
     * @returns {Promise<TaskCandidates>}
     * @protected
     */
    protected async _candidates(id: string): Promise<TaskCandidates> {
        return (await this._candidateMap([id])).get(id) ?? {users: [], groups: [], roles: []};
    }

    /**
     * Candidates of several tasks.
     * @param {string[]} ids
     * @returns {Promise<Map<string, TaskCandidates>>}
     * @protected
     */
    protected async _candidateMap(ids: string[]): Promise<Map<string, TaskCandidates>> {
        const map = new Map<string, TaskCandidates>();

        if (ids.length === 0) {
            return map;
        }

        const rows = await (await DBHelper.getRepository(TaskCandidateEntity)).find({where: {taskId: In(ids)}, order: {value: 'ASC'}});

        for (const row of rows) {
            let entry = map.get(row.taskId);

            if (entry === undefined) {
                entry = {users: [], groups: [], roles: []};
                map.set(row.taskId, entry);
            }

            if (row.kind === TaskCandidateKind.user) {
                entry.users.push(row.value);
            } else if (row.kind === TaskCandidateKind.group) {
                entry.groups.push(row.value);
            } else {
                entry.roles.push(row.value);
            }
        }

        return map;
    }

    /**
     * May see a task.
     * @param {TaskViewer} viewer
     * @param {TaskEntity} row
     * @param {TaskCandidates} candidates
     * @throws {TaskServiceError}
     * @protected
     */
    protected _assertVisible(viewer: TaskViewer, row: TaskEntity, candidates: TaskCandidates): void {
        if (viewer.admin || row.claimedBy === viewer.id || row.completedBy === viewer.id) {
            return;
        }

        // a claimed task of someone else is not shown to other candidates
        if (row.claimedBy === null && TaskService.isCandidate(viewer, candidates)) {
            return;
        }

        throw new TaskServiceError(TaskServiceError.NOT_FOUND, `unknown task ${row.id}`);
    }

    /**
     * The task of a row in the state (null when the token no longer waits for it); ready = waits for the event (not
     * resumed yet).
     * @param {ProcessState} state
     * @param {TaskEntity} row
     * @returns {{task: TaskInfo; ready: boolean;}|null}
     * @protected
     */
    protected _waiting(state: ProcessState, row: TaskEntity): {task: TaskInfo; ready: boolean;} | null {
        const token = state.tokens.find((t: Token): boolean => t.id === row.tokenId);
        const task = token?.wait?.task;

        if (token === undefined || task === undefined || task.created !== row.created) {
            return null;
        }

        return {task: task, ready: token.wait?.event === 'task' && token.stop?.reason === StopReason.wait};
    }

    /**
     * Params key of the submission (config resultKey of the entry, default task).
     * @param {ProcessState} state
     * @param {string} entryId
     * @returns {Promise<string>}
     * @protected
     */
    protected async _resultKey(state: ProcessState, entryId: string): Promise<string> {
        const definition = await this._store.loadDefinition(state.workflow, state.version);
        const entry = definition?.entries.find((e): boolean => e.id === entryId);
        const key = (entry?.config as {resultKey?: unknown;} | undefined)?.resultKey;

        return typeof key === 'string' && key !== '' ? key : 'task';
    }

    /**
     * Open tasks of processes for the process list (who is responsible), without the viewer check: the process list
     * needs process_read and shows titles and names only.
     * @param {string[]} processIds
     * @returns {Promise<Map<string, ProcessListTask[]>>}
     */
    public async openByProcess(processIds: string[]): Promise<Map<string, ProcessListTask[]>> {
        const result = new Map<string, ProcessListTask[]>();

        if (processIds.length === 0) {
            return result;
        }

        const rows = await (await DBHelper.getRepository(TaskEntity)).find({
            where: {processId: In(processIds), status: In([...TaskService.ACTIVE])},
            order: {created: 'ASC'}
        });
        const items = await this._items(rows, new Map());

        rows.forEach((row: TaskEntity, index: number): void => {
            const item = items[index];
            const list = result.get(row.processId) ?? [];

            list.push({
                title: item.title,
                claimedByName: item.claimedByName,
                users: item.candidates.users,
                groups: item.candidates.groups,
                roles: item.candidates.roles
            });
            result.set(row.processId, list);
        });

        return result;
    }

    /**
     * List items of rows.
     * @param {TaskEntity[]} rows
     * @param {Map<string, string>} workflowNames
     * @param {Map<string, TaskCandidates>} known candidates already loaded
     * @returns {Promise<TaskListItem[]>}
     * @protected
     */
    protected async _items(rows: TaskEntity[], workflowNames: ReadonlyMap<string, string>, known?: Map<string, TaskCandidates>): Promise<TaskListItem[]> {
        const candidates = known ?? await this._candidateMap(rows.map((r: TaskEntity): string => r.id));
        const userIds = [...new Set(rows.flatMap((r: TaskEntity): (string | null)[] => [r.claimedBy, r.completedBy]).filter((u): u is string => u !== null))];
        const users = userIds.length === 0 ? [] : await (await DBHelper.getRepository(UserEntity)).find({where: {id: In(userIds)}, select: {id: true, username: true}});
        const names = new Map(users.map((u: UserEntity): [string, string] => [u.id, u.username]));
        const name = (id: string | null): string | null => id === null ? null : names.get(id) ?? null;

        return rows.map((r: TaskEntity): TaskListItem => ({
            id: r.id,
            process: r.processId,
            workflow: r.workflowId,
            workflowName: workflowNames.get(r.workflowId) ?? r.workflowId,
            entry: r.entryId,
            title: r.title,
            priority: Object.values(TaskPriority).includes(r.priority as TaskPriority) ? r.priority as TaskPriority : TaskPriority.normal,
            due: r.due,
            created: r.created,
            status: r.status as TaskStatus,
            claimedBy: r.claimedBy,
            claimedByName: name(r.claimedBy),
            completedBy: r.completedBy,
            completedByName: name(r.completedBy),
            completedAt: r.completedAt,
            outcome: r.outcome,
            candidates: candidates.get(r.id) ?? {users: [], groups: [], roles: []}
        }));
    }

}