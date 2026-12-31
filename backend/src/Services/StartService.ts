import {DBHelper} from '@stefanwerfling/figtree';
import {
    type EntryDefinition,
    FormValidator,
    type ProcessEngine,
    ProcessStatus,
    type StartConfig,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import {
    type MyProcessItem,
    type MyProcessListRequest,
    PermissionKind,
    PermissionRight,
    Right,
    ROLE_RIGHTS,
    type StartableWorkflow,
    type StartRunRequest,
    type StartRunResponse,
    TaskStatus,
    type WorkflowPermission
} from 'flowtree-node-schemas';
import {StatusCodes} from 'figtree-schemas';
import {Brackets, In} from 'typeorm';
import {ProcessEntity} from '../Db/Entities/ProcessEntity.js';
import {TaskEntity} from '../Db/Entities/TaskEntity.js';
import {UserEntity} from '../Db/Entities/UserEntity.js';
import {WorkflowPermissionEntity} from '../Db/Entities/WorkflowPermissionEntity.js';
import {MariaDbProcessStore} from '../Engine/MariaDbProcessStore.js';
import type {TaskViewer} from './TaskService.js';
import {TaskServiceError} from './TaskServiceError.js';
import {WorkflowService} from './WorkflowService.js';

/**
 * StartService - start permissions per workflow (table workflow_permission, kept outside the versioned definition),
 * the workflows a user may start (with the start form of the `Start` entry), starting with a validated form, and the
 * processes on the home page (started by me, or of a workflow I have `read` on).
 *
 * Permissions match by user name, group name or role. No permission = only users with process_control may start
 * (they may start every workflow anyway).
 */
export class StartService {

    /**
     * Entry type with a start form.
     */
    public static readonly START_TYPE = 'Start';

    /**
     * Trigger source of a start from the start page.
     */
    public static readonly TRIGGER = 'user';

    /**
     * Default / max. rows of the process list.
     */
    public static readonly LIMIT = 50;
    public static readonly MAX_LIMIT = 200;

    /**
     * Statuses of processes that ended.
     */
    public static readonly ENDED: readonly ProcessStatus[] = [ProcessStatus.ended, ProcessStatus.aborted];

    protected _engine: ProcessEngine;

    protected _store: MariaDbProcessStore;

    /**
     * Constructor.
     * @param {ProcessEngine} engine
     * @param {MariaDbProcessStore} store
     */
    public constructor(engine: ProcessEngine, store: MariaDbProcessStore) {
        this._engine = engine;
        this._store = store;
    }

    /**
     * Permissions of a workflow.
     * @param {string} workflowId
     * @returns {Promise<WorkflowPermission[]>}
     */
    public static async permissions(workflowId: string): Promise<WorkflowPermission[]> {
        const rows = await (await DBHelper.getRepository(WorkflowPermissionEntity)).find({
            where: {workflowId: workflowId},
            order: {right: 'DESC', kind: 'ASC', value: 'ASC'}
        });

        return rows.map((r: WorkflowPermissionEntity): WorkflowPermission => ({
            kind: r.kind as PermissionKind,
            value: r.value,
            right: r.right as PermissionRight
        }));
    }

    /**
     * Replace the permissions of a workflow.
     * @param {string} workflowId
     * @param {WorkflowPermission[]} list
     * @returns {Promise<void>}
     */
    public static async savePermissions(workflowId: string, list: readonly WorkflowPermission[]): Promise<void> {
        const rows = new Map<string, WorkflowPermissionEntity>();

        for (const p of list) {
            const value = p.value.trim();

            if (value === '') {
                throw new Error(`${p.right} permission: the ${p.kind} is empty`);
            }

            if (value.length > 128) {
                throw new Error(`${p.right} permission: "${value.slice(0, 20)}…" is too long`);
            }

            const row = new WorkflowPermissionEntity();

            row.workflowId = workflowId;
            row.kind = p.kind;
            row.value = value;
            row.right = p.right;
            rows.set(`${p.kind}:${value}:${p.right}`, row);
        }

        const source = await DBHelper.getDataSource();

        await source.transaction(async(manager): Promise<void> => {
            await manager.delete(WorkflowPermissionEntity, {workflowId: workflowId});

            if (rows.size > 0) {
                await manager.insert(WorkflowPermissionEntity, [...rows.values()]);
            }
        });
    }

    /**
     * The viewer matches one of the permissions with the right.
     * @param {TaskViewer} viewer
     * @param {WorkflowPermission[]} list
     * @param {PermissionRight} right
     * @returns {boolean}
     */
    public static matches(viewer: TaskViewer, list: readonly WorkflowPermission[], right: PermissionRight): boolean {
        return list.some((p: WorkflowPermission): boolean => {
            if (p.right !== right) {
                return false;
            }

            switch (p.kind) {
                case PermissionKind.user:
                    return p.value === viewer.username;

                case PermissionKind.group:
                    return viewer.groups.includes(p.value);

                case PermissionKind.role:
                    return p.value === viewer.role;

                default:
                    return false;
            }
        });
    }

    /**
     * The viewer may start every workflow (process_control).
     * @param {TaskViewer} viewer
     * @returns {boolean}
     */
    public static startsAll(viewer: TaskViewer): boolean {
        return ROLE_RIGHTS[viewer.role]?.includes(Right.process_control) ?? false;
    }

    /**
     * Workflow ids the viewer has a right on (by permission).
     * @param {TaskViewer} viewer
     * @param {PermissionRight} right
     * @returns {Promise<Set<string>>}
     */
    public static async workflowsWith(viewer: TaskViewer, right: PermissionRight): Promise<Set<string>> {
        const query = (await DBHelper.getRepository(WorkflowPermissionEntity)).createQueryBuilder('p')
        .select('DISTINCT p.workflow_id', 'id')
        .where('p.right = :right', {right: right})
        .andWhere(new Brackets((q): void => {
            q.where('p.kind = :user AND p.value = :username', {user: PermissionKind.user, username: viewer.username})
            .orWhere('p.kind = :role AND p.value = :roleName', {role: PermissionKind.role, roleName: viewer.role});

            if (viewer.groups.length > 0) {
                q.orWhere('p.kind = :group AND p.value IN (:...groups)', {group: PermissionKind.group, groups: viewer.groups});
            }
        }));

        const rows = await query.getRawMany<{id: string;}>();

        return new Set(rows.map((r): string => r.id));
    }

    /**
     * Start entries of a definition (type Start) as start page items.
     * @param {WorkflowDefinition} definition
     * @returns {StartableWorkflow[]}
     */
    public static startsOf(definition: WorkflowDefinition): StartableWorkflow[] {
        const starts = definition.entries.filter((e: EntryDefinition): boolean => e.type === StartService.START_TYPE);

        return starts.map((entry: EntryDefinition): StartableWorkflow => {
            const config = (entry.config ?? {}) as StartConfig;
            const item: StartableWorkflow = {
                workflow: definition.id,
                version: definition.version,
                name: starts.length > 1 ? `${definition.name}: ${entry.name ?? entry.id}` : definition.name,
                start: entry.id
            };

            if (definition.description !== undefined && definition.description !== '') {
                item.description = definition.description;
            }

            if (config.description !== undefined && config.description !== '') {
                item.intro = config.description;
            }

            if (config.form !== undefined && config.form.fields.length > 0) {
                item.form = config.form;
            }

            return item;
        });
    }

    /**
     * Workflows the viewer may start.
     * @param {TaskViewer} viewer
     * @returns {Promise<StartableWorkflow[]>}
     */
    public async startable(viewer: TaskViewer): Promise<StartableWorkflow[]> {
        const all = StartService.startsAll(viewer);
        const allowed = all ? null : await StartService.workflowsWith(viewer, PermissionRight.start);
        const result: StartableWorkflow[] = [];

        for (const summary of await WorkflowService.list()) {
            if (allowed === null || allowed.has(summary.id)) {
                // eslint-disable-next-line no-await-in-loop -- one definition per allowed workflow, small lists
                const definition = await this._store.loadDefinition(summary.id);

                if (definition !== null) {
                    result.push(...StartService.startsOf(definition));
                }
            }
        }

        return result;
    }

    /**
     * Start from the start page: permission, start form (FormValidator), then the process with the values as params.
     * @param {TaskViewer} viewer
     * @param {StartRunRequest} request
     * @returns {Promise<StartRunResponse>}
     * @throws {TaskServiceError} unknown workflow / entry, no permission
     */
    public async start(viewer: TaskViewer, request: StartRunRequest): Promise<StartRunResponse> {
        if (!StartService.startsAll(viewer) && !StartService.matches(viewer, await StartService.permissions(request.workflow), PermissionRight.start)) {
            throw new TaskServiceError(TaskServiceError.FORBIDDEN, `you may not start workflow "${request.workflow}"`);
        }

        const definition = await this._store.loadDefinition(request.workflow);

        if (definition === null) {
            throw new TaskServiceError(TaskServiceError.NOT_FOUND, `workflow "${request.workflow}" not found`);
        }

        const item = StartService.startsOf(definition).find((s: StartableWorkflow): boolean => s.start === request.start);

        if (item === undefined) {
            throw new TaskServiceError(TaskServiceError.NOT_FOUND, `workflow "${request.workflow}" has no start entry "${request.start}"`);
        }

        let params: Record<string, unknown> = {};

        if (item.form !== undefined) {
            const checked = FormValidator.validate(item.form, request.values);

            if (!checked.ok) {
                return {statusCode: StatusCodes.OK, ok: false, errors: checked.errors};
            }

            params = checked.values;
        }

        const state = await this._engine.start(definition.id, {
            version: definition.version,
            start: item.start,
            params: params,
            tenant: definition.tenant ?? null,
            triggerSource: StartService.TRIGGER,
            meta: {[MariaDbProcessStore.META_STARTED_BY]: viewer.id}
        });

        return {statusCode: StatusCodes.OK, ok: true, id: state.id, errors: []};
    }

    /**
     * Processes on the home page: started by the viewer, or root processes of workflows with `read`.
     * @param {TaskViewer} viewer
     * @param {MyProcessListRequest} request
     * @param {Map<string, string>} workflowNames
     * @returns {Promise<{total: number; list: MyProcessItem[];}>}
     */
    public async processes(viewer: TaskViewer, request: MyProcessListRequest, workflowNames: ReadonlyMap<string, string> = new Map()): Promise<{total: number; list: MyProcessItem[];}> {
        const readable = [...await StartService.workflowsWith(viewer, PermissionRight.read)];
        const limit = Math.min(Math.max(1, Math.floor(request.limit ?? StartService.LIMIT)), StartService.MAX_LIMIT);
        const query = (await DBHelper.getRepository(ProcessEntity)).createQueryBuilder('p')
        .select(['p.id', 'p.workflowId', 'p.status', 'p.startedBy', 'p.created', 'p.updated'])
        .where(new Brackets((q): void => {
            q.where('p.started_by = :me', {me: viewer.id});

            if (readable.length > 0) {
                q.orWhere('p.workflow_id IN (:...readable) AND p.parent_id IS NULL', {readable: readable});
            }
        }))
        .andWhere(`p.status ${request.ended === true ? 'IN' : 'NOT IN'} (:...ended)`, {ended: StartService.ENDED})
        .orderBy('p.updated', 'DESC')
        .take(limit);

        const [rows, total] = await query.getManyAndCount();

        if (rows.length === 0) {
            return {total: total, list: []};
        }

        const ids = rows.map((r: ProcessEntity): string => r.id);
        const tasks = await (await DBHelper.getRepository(TaskEntity)).createQueryBuilder('t')
        .select('t.process_id', 'id')
        .addSelect('COUNT(*)', 'count')
        .where('t.process_id IN (:...ids)', {ids: ids})
        .andWhere('t.status IN (:...status)', {status: [TaskStatus.open, TaskStatus.claimed]})
        .groupBy('t.process_id')
        .getRawMany<{id: string; count: string | number;}>();
        const open = new Map(tasks.map((t): [string, number] => [t.id, Number(t.count)]));

        const starterIds = [...new Set(rows.map((r: ProcessEntity): string | null => r.startedBy).filter((id): id is string => id !== null))];
        const starters = starterIds.length === 0 ? [] : await (await DBHelper.getRepository(UserEntity)).find({where: {id: In(starterIds)}, select: {id: true, username: true}});
        const names = new Map(starters.map((u: UserEntity): [string, string] => [u.id, u.username]));

        return {
            total: total,
            list: rows.map((r: ProcessEntity): MyProcessItem => ({
                id: r.id,
                workflow: r.workflowId,
                workflowName: workflowNames.get(r.workflowId) ?? r.workflowId,
                status: r.status as ProcessStatus,
                mine: r.startedBy === viewer.id,
                startedBy: r.startedBy === null ? null : names.get(r.startedBy) ?? null,
                openTasks: open.get(r.id) ?? 0,
                created: r.created,
                updated: r.updated
            }))
        };
    }

}