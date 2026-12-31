import {DBHelper} from '@stefanwerfling/figtree';
import {
    type Lease,
    type ProcessFilter,
    type ProcessState,
    type ProcessStore,
    StopReason,
    StoreException,
    type Token,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import type {EntityManager, SelectQueryBuilder} from 'typeorm';
import {ProcessEntity} from '../Db/Entities/ProcessEntity.js';
import {ProcessTokenEntity} from '../Db/Entities/ProcessTokenEntity.js';
import {WorkflowDefinitionEntity} from '../Db/Entities/WorkflowDefinitionEntity.js';

/**
 * Takes a process lease (RedisLease in production, in-memory in tests).
 */
export type LeaseProvider = (processId: string, ttlMs: number) => Promise<Lease | null>;

/**
 * Called after a process was stored / deleted.
 */
export type ProcessChangeListener = (state: ProcessState, deleted: boolean) => void;

/**
 * Extra index kept in the transaction of save() / delete() (e.g. the task index). save() may return a callback that
 * runs after the commit (events).
 */
export type ProcessStoreHook = {
    saved(manager: EntityManager, state: ProcessState, now: number): Promise<(() => void) | void>;
    deleted(manager: EntityManager, processIds: string[]): Promise<void>;
};

/**
 * Process row for the list API (without parsing the state).
 */
export type ProcessRow = {
    process: ProcessEntity;
    tokens: ProcessTokenEntity[];
};

/**
 * Who stored a definition (for the version list).
 */
export type DefinitionMeta = {
    createdBy?: string | null;
};

/**
 * ProcessStore on MariaDB (TypeORM): table `process` with the state JSON and query columns, `process_token` as query
 * index (entry, stop reason), `workflow_definition` with the immutable versions. Optimistic concurrency via the
 * revision column; leases come from the LeaseProvider (Redis).
 */
export class MariaDbProcessStore implements ProcessStore {

    protected _lease: LeaseProvider;

    protected _listeners: ProcessChangeListener[] = [];

    protected _hooks: ProcessStoreHook[] = [];

    protected _pageSize: number;

    /**
     * Meta key of the user id that started a process from the start page.
     */
    public static readonly META_STARTED_BY = 'startedBy';

    /**
     * User id that started the process (column started_by), null for other triggers.
     * @param {ProcessState} state
     * @returns {string|null}
     */
    public static startedBy(state: ProcessState): string | null {
        const value = state.meta[MariaDbProcessStore.META_STARTED_BY];

        return typeof value === 'string' && value !== '' ? value : null;
    }

    /**
     * Summary columns of a state for the list: times, entries reached (null without run data), first error.
     * @param {ProcessState} state
     * @returns {object}
     */
    public static summary(state: ProcessState): {began: number | null; ended: number | null; runTime: number; reached: number | null; error: string | null;} {
        let reached: number | null = null;

        if (state.trace !== undefined && state.trace.length > 0) {
            const entries = new Set<string>(state.trace.map((r): string => r.entry));

            for (const token of state.tokens) {
                entries.add(token.entry);
            }

            reached = entries.size;
        }

        const failed = state.tokens.find((t): boolean => t.stop?.reason === StopReason.error);
        const message = failed === undefined ? null : failed.stop?.error?.message ?? failed.stop?.message ?? null;

        return {
            began: state.stats.began,
            ended: state.stats.ended,
            runTime: Math.max(0, Math.round(state.stats.runTime)),
            reached: reached,
            error: message === null ? null : message.slice(0, 512)
        };
    }

    /**
     * Constructor.
     * @param {LeaseProvider} lease
     * @param {number} pageSize rows per query in find()
     */
    public constructor(lease: LeaseProvider, pageSize: number = 200) {
        this._lease = lease;
        this._pageSize = pageSize;
    }

    /**
     * Listen to changes (events for UI / WebSocket).
     * @param {ProcessChangeListener} listener
     */
    public onChange(listener: ProcessChangeListener): void {
        this._listeners.push(listener);
    }

    /**
     * Add an index kept in the same transaction.
     * @param {ProcessStoreHook} hook
     */
    public addHook(hook: ProcessStoreHook): void {
        this._hooks.push(hook);
    }

    public async save(state: ProcessState): Promise<void> {
        const source = await DBHelper.getDataSource();
        const revision = state.revision + 1;
        const now = Date.now();
        const json = JSON.stringify({...state, revision: revision});
        const after: (() => void)[] = [];

        await source.transaction(async(manager: EntityManager): Promise<void> => {
            const values = {
                workflowId: state.workflow,
                version: state.version,
                status: state.status,
                tenant: state.tenant,
                parentId: state.parentId,
                rootId: state.rootId,
                triggerSource: state.triggerSource,
                startedBy: MariaDbProcessStore.startedBy(state),
                wakeAt: state.wakeAt,
                ...MariaDbProcessStore.summary(state),
                revision: revision,
                tokens: state.tokens.length,
                updated: now,
                state: json
            };

            if (state.revision === 0) {
                const exists = await manager.existsBy(ProcessEntity, {id: state.id});

                if (exists) {
                    throw new StoreException(`Process "${state.id}" already exists`, StoreException.CONFLICT);
                }

                await manager.insert(ProcessEntity, {id: state.id, created: now, ...values});
            } else {
                const result = await manager.createQueryBuilder()
                .update(ProcessEntity)
                .set(values)
                .where('id = :id AND revision = :revision', {id: state.id, revision: state.revision})
                .execute();

                if (result.affected !== 1) {
                    throw new StoreException(`Process "${state.id}" was changed or deleted (revision ${state.revision})`, StoreException.CONFLICT);
                }
            }

            await manager.delete(ProcessTokenEntity, {processId: state.id});

            if (state.tokens.length > 0) {
                await manager.insert(ProcessTokenEntity, state.tokens.map((t: Token) => ({
                    processId: state.id,
                    tokenId: t.id,
                    entry: t.entry,
                    status: t.status,
                    reason: t.stop?.reason ?? null
                })));
            }

            for (const hook of this._hooks) {
                // eslint-disable-next-line no-await-in-loop -- hooks share the transaction, one after the other
                const done = await hook.saved(manager, state, now);

                if (typeof done === 'function') {
                    after.push(done);
                }
            }
        });

        for (const done of after) {
            done();
        }

        // eslint-disable-next-line require-atomic-updates -- the caller owns the state under its lease; revision is the stored one
        state.revision = revision;
        this._emit(state, false);
    }

    public async load(id: string): Promise<ProcessState | null> {
        const repository = await DBHelper.getRepository(ProcessEntity);
        const row = await repository.findOne({where: {id: id}, select: {id: true, state: true}});

        return row === null ? null : JSON.parse(row.state) as ProcessState;
    }

    public async delete(id: string): Promise<void> {
        const source = await DBHelper.getDataSource();
        const states: ProcessState[] = [];

        await source.transaction(async(manager: EntityManager): Promise<void> => {
            const rows = await manager.createQueryBuilder(ProcessEntity, 'p')
            .select(['p.id', 'p.state'])
            .where('p.id = :id OR p.root_id = :id', {id: id})
            .getMany();

            for (const row of rows) {
                states.push(JSON.parse(row.state) as ProcessState);
            }

            const ids = rows.map((r: ProcessEntity): string => r.id);

            if (ids.length > 0) {
                await manager.createQueryBuilder().delete().from(ProcessTokenEntity).where('process_id IN (:...ids)', {ids: ids}).execute();
                await manager.createQueryBuilder().delete().from(ProcessEntity).where('id IN (:...ids)', {ids: ids}).execute();

                for (const hook of this._hooks) {
                    // eslint-disable-next-line no-await-in-loop -- hooks share the transaction, one after the other
                    await hook.deleted(manager, ids);
                }
            }
        });

        for (const state of states) {
            this._emit(state, true);
        }
    }

    public async* find(filter: ProcessFilter): AsyncIterable<ProcessState> {
        let after = '';

        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- keyset pagination, one page after the other
            const rows = await (await this._query(filter))
            .select(['p.id', 'p.state'])
            .andWhere('p.id > :after', {after: after})
            .orderBy('p.id', 'ASC')
            .take(this._pageSize)
            .getMany();

            for (const row of rows) {
                yield JSON.parse(row.state) as ProcessState;
            }

            if (rows.length < this._pageSize) {
                return;
            }

            after = rows[rows.length - 1].id;
        }
    }

    public async count(filter: ProcessFilter): Promise<number> {
        return (await this._query(filter)).getCount();
    }

    public async lease(id: string, ttlMs: number): Promise<Lease | null> {
        return this._lease(id, ttlMs);
    }

    public async saveDefinition(def: WorkflowDefinition, meta: DefinitionMeta = {}, hash: string = ''): Promise<void> {
        const repository = await DBHelper.getRepository(WorkflowDefinitionEntity);
        const exists = await repository.existsBy({workflowId: def.id, version: def.version});

        if (exists) {
            throw new StoreException(`Workflow "${def.id}" version ${def.version} already exists`, StoreException.CONFLICT);
        }

        await repository.insert({
            workflowId: def.id,
            version: def.version,
            name: def.name,
            tenant: def.tenant ?? null,
            hash: hash,
            definition: JSON.stringify(def),
            created: Date.now(),
            createdBy: meta.createdBy ?? null
        });
    }

    public async loadDefinition(id: string, version?: number): Promise<WorkflowDefinition | null> {
        const repository = await DBHelper.getRepository(WorkflowDefinitionEntity);
        const row = await repository.findOne({
            where: version === undefined ? {workflowId: id} : {workflowId: id, version: version},
            order: {version: 'DESC'}
        });

        return row === null ? null : JSON.parse(row.definition) as WorkflowDefinition;
    }

    /**
     * Process rows for the list API.
     * @param {ProcessFilter & {search?: string}} filter
     * @param {number} offset
     * @param {number} limit
     * @returns {Promise<{rows: ProcessRow[]; total: number}>}
     */
    public async list(filter: ProcessFilter & {search?: string; roots?: boolean;}, offset: number, limit: number): Promise<{rows: ProcessRow[]; total: number;}> {
        const query = await this._query(filter);

        if (filter.roots === true) {
            query.andWhere('p.parent_id IS NULL');
        }

        if (filter.search !== undefined && filter.search !== '') {
            query.andWhere('p.id LIKE :search', {search: `${filter.search.replace(/[%_\\]/gu, '\\$&')}%`});
        }

        const [processes, total] = await query
        .select(['p.id', 'p.workflowId', 'p.version', 'p.status', 'p.tenant', 'p.parentId', 'p.rootId', 'p.wakeAt', 'p.began', 'p.ended', 'p.runTime', 'p.reached', 'p.error', 'p.revision', 'p.tokens', 'p.created', 'p.updated'])
        .orderBy('p.updated', 'DESC')
        .skip(offset)
        .take(limit)
        .getManyAndCount();

        const ids = processes.map((p: ProcessEntity): string => p.id);
        const tokens = ids.length === 0 ? [] : await (await DBHelper.getRepository(ProcessTokenEntity)).createQueryBuilder('t')
        .where('t.process_id IN (:...ids)', {ids: ids})
        .getMany();

        return {
            rows: processes.map((p: ProcessEntity): ProcessRow => ({process: p, tokens: tokens.filter((t: ProcessTokenEntity): boolean => t.processId === p.id)})),
            total: total
        };
    }

    /**
     * Child processes per parent.
     * @param {string[]} parents
     * @returns {Promise<Map<string, number>>}
     */
    public async childCounts(parents: string[]): Promise<Map<string, number>> {
        const result = new Map<string, number>();

        if (parents.length === 0) {
            return result;
        }

        const rows = await (await DBHelper.getRepository(ProcessEntity)).createQueryBuilder('p')
        .select('p.parent_id', 'parent')
        .addSelect('COUNT(*)', 'count')
        .where('p.parent_id IN (:...parents)', {parents: parents})
        .groupBy('p.parent_id')
        .getRawMany<{parent: string; count: string | number;}>();

        for (const row of rows) {
            result.set(row.parent, Number(row.count));
        }

        return result;
    }

    /**
     * Processes per status.
     * @param {string} workflow
     * @returns {Promise<Record<string, number>>}
     */
    public async countByStatus(workflow?: string): Promise<Record<string, number>> {
        const repository = await DBHelper.getRepository(ProcessEntity);
        const query = repository.createQueryBuilder('p').select('p.status', 'status').addSelect('COUNT(*)', 'count').groupBy('p.status');

        if (workflow !== undefined) {
            query.where('p.workflow_id = :workflow', {workflow: workflow});
        }

        const rows = await query.getRawMany<{status: string; count: string | number;}>();
        const result: Record<string, number> = {};

        for (const row of rows) {
            result[row.status] = Number(row.count);
        }

        return result;
    }

    /**
     * Query with the filter conditions.
     * @param {ProcessFilter} filter
     * @returns {Promise<SelectQueryBuilder<ProcessEntity>>}
     */
    protected async _query(filter: ProcessFilter): Promise<SelectQueryBuilder<ProcessEntity>> {
        const repository = await DBHelper.getRepository(ProcessEntity);
        const query = repository.createQueryBuilder('p').where('1 = 1');

        if (filter.status !== undefined) {
            const list = typeof filter.status === 'string' ? [filter.status] : [...filter.status];

            if (list.length === 0) {
                query.andWhere('1 = 0');
            } else {
                query.andWhere('p.status IN (:...status)', {status: list});
            }
        }

        const columns: [keyof ProcessFilter, string][] = [
            ['workflow', 'workflow_id'],
            ['parentId', 'parent_id'],
            ['rootId', 'root_id'],
            ['triggerSource', 'trigger_source'],
            ['tenant', 'tenant']
        ];

        for (const [key, column] of columns) {
            if (filter[key] !== undefined) {
                query.andWhere(`p.${column} = :${key}`, {[key]: filter[key]});
            }
        }

        if (filter.dueBefore !== undefined) {
            query.andWhere('p.wake_at IS NOT NULL AND p.wake_at <= :due', {due: filter.dueBefore});
        }

        if (filter.entry !== undefined) {
            query.andWhere('EXISTS (SELECT 1 FROM process_token te WHERE te.process_id = p.id AND te.entry = :entry)', {entry: filter.entry});
        }

        if (filter.reason !== undefined) {
            query.andWhere('EXISTS (SELECT 1 FROM process_token tr WHERE tr.process_id = p.id AND tr.reason = :reason)', {reason: filter.reason});
        }

        return query;
    }

    /**
     * Notify listeners (errors are not the store's problem).
     * @param {ProcessState} state
     * @param {boolean} deleted
     */
    protected _emit(state: ProcessState, deleted: boolean): void {
        for (const listener of this._listeners) {
            try {
                listener(state, deleted);
            } catch {
                // listeners must not break the store
            }
        }
    }

}