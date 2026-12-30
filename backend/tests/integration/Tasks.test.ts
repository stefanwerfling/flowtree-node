import {DBHelper, MemoryClusterQueue, type RedisClient} from '@stefanwerfling/figtree';
import {
    type Consumer,
    EntryHandlerRegistry,
    ProcessEngine,
    type ProcessState,
    ProcessStatus,
    registerBasicHandlers,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import {Role, TaskChange, TaskScope, TaskStatus} from 'flowtree-node-schemas';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {TaskEntity} from '../../src/Db/Entities/TaskEntity.js';
import {MariaDbProcessStore} from '../../src/Engine/MariaDbProcessStore.js';
import {RedisExecutionQueue} from '../../src/Engine/RedisExecutionQueue.js';
import {RedisLease} from '../../src/Engine/RedisLease.js';
import {TaskIndex, type TaskIndexChange} from '../../src/Engine/TaskIndex.js';
import {GroupService} from '../../src/Services/GroupService.js';
import {TaskService, type TaskViewer} from '../../src/Services/TaskService.js';
import {TaskServiceError} from '../../src/Services/TaskServiceError.js';
import {UserService} from '../../src/Services/UserService.js';
import {connectRedis, setupDatabase, SKIP_INTEGRATION, testNamespace, waitFor} from '../helpers/env.js';

const approval = (id: string, due: Record<string, number> = {seconds: 3600}): WorkflowDefinition => ({
    format: 2,
    id: id,
    version: 1,
    name: `Approval ${id}`,
    entries: [
        {id: 's', type: 'Start', typeVersion: 1, config: {}},
        {
            id: 't',
            type: 'UserTask',
            typeVersion: 1,
            config: {
                title: 'Approve order {{params.order}}',
                form: {fields: [{key: 'comment', type: 'text', label: 'Comment', required: true}]},
                outcomes: [{id: 'approve', label: 'Approve'}, {id: 'reject', label: 'Reject', validate: false}],
                assignees: {groups: ['sales']},
                due: due
            }
        },
        {id: 'ok', type: 'Set', typeVersion: 1, config: {values: {approved: true}}},
        {id: 'late', type: 'Set', typeVersion: 1, config: {values: {late: true}}},
        {id: 'e', type: 'End', typeVersion: 1, config: {}}
    ],
    edges: [
        {from: {entry: 's', port: 'action'}, to: {entry: 't'}},
        {from: {entry: 't', port: 'approve'}, to: {entry: 'ok'}},
        {from: {entry: 't', port: 'reject'}, to: {entry: 'e'}},
        {from: {entry: 't', port: 'timeout'}, to: {entry: 'late'}},
        {from: {entry: 'ok', port: 'action'}, to: {entry: 'e'}},
        {from: {entry: 'late', port: 'action'}, to: {entry: 'e'}}
    ]
});

const kind = async(p: Promise<unknown>): Promise<string> => {
    try {
        await p;
    } catch (e) {
        return e instanceof TaskServiceError ? e.kind : `other: ${String(e)}`;
    }

    return 'ok';
};

describe.skipIf(SKIP_INTEGRATION)('user tasks on MariaDB + Redis', () => {
    let redis: RedisClient;
    let store: MariaDbProcessStore;
    let engine: ProcessEngine;
    let consumer: Consumer;
    let tasks: TaskService;
    const changes: TaskIndexChange[] = [];
    const viewers: Record<string, TaskViewer> = {};
    const namespace = testNamespace('tasks');

    const taskOf = async(processId: string): Promise<TaskEntity> => {
        let row: TaskEntity | null = null;

        await waitFor(async() => {
            row = await (await DBHelper.getRepository(TaskEntity)).findOne({where: {processId: processId}, order: {created: 'DESC'}});
            return row !== null;
        });

        return row as unknown as TaskEntity;
    };

    const statusOf = async(id: string): Promise<TaskEntity> => (await DBHelper.getRepository(TaskEntity)).findOneOrFail({where: {id: id}});

    const waitStatus = async(processId: string, status: ProcessStatus): Promise<ProcessState> => {
        await waitFor(async() => (await engine.get(processId))?.status === status);
        return (await engine.get(processId)) as ProcessState;
    };

    beforeAll(async() => {
        await setupDatabase();
        redis = await connectRedis();
        store = new MariaDbProcessStore(async(id: string, ttlMs: number) => RedisLease.acquire(redis, `${namespace}:lease`, id, ttlMs));
        store.addHook(new TaskIndex((c) => changes.push(...c)));
        engine = new ProcessEngine({
            store: store,
            queue: new RedisExecutionQueue(new MemoryClusterQueue()),
            runtime: {handlers: registerBasicHandlers(new EntryHandlerRegistry()), nodeId: 'test'}
        });
        consumer = await engine.listen({concurrency: 2});
        tasks = new TaskService(engine, store);

        const users: [string, Role][] = [['anna', Role.user], ['bert', Role.user], ['olga', Role.operator], ['vera', Role.viewer]];
        const ids: Record<string, string> = {};

        for (const [name, role] of users) {
            // eslint-disable-next-line no-await-in-loop -- few users
            ids[name] = (await UserService.save({username: name, role: role, disabled: false, password: 'password-123'})).id;
        }

        await GroupService.save({name: 'sales', description: 'Sales', members: [ids.anna, ids.bert]});

        for (const name of Object.keys(ids)) {
            // eslint-disable-next-line no-await-in-loop -- few users
            viewers[name] = await TaskService.viewer(ids[name]);
        }

        await engine.deploy(approval('approval'));
        await engine.deploy(approval('short', {until: Date.now() + 400}));
    });

    afterAll(async() => {
        await consumer?.stop();
        await redis?.disconnect();
        await DBHelper.closeAllSources();
    });

    it('manages groups and resolves the groups of a user', async() => {
        const list = await GroupService.list();

        expect(list.map((g) => [g.name, g.members.length])).toEqual([['sales', 2]]);
        expect(viewers.anna).toMatchObject({username: 'anna', role: Role.user, groups: ['sales'], admin: false});
        expect(viewers.olga.admin).toBe(true);
        await expect(GroupService.save({name: 'x', members: []})).rejects.toThrow(/group name/u);
        await expect(GroupService.save({name: 'sales', members: []})).rejects.toThrow(/taken/u);
        await expect(GroupService.save({name: 'other', members: ['nope']})).rejects.toThrow(/unknown user/u);
    });

    it('indexes a task, lists it for candidates only, claims and submits it', async() => {
        const started = await engine.start('approval', {params: {order: 'A-7'}});
        const row = await taskOf(started.id);

        expect(row).toMatchObject({status: TaskStatus.open, title: 'Approve order A-7', entryId: 't', workflowId: 'approval'});
        expect(changes).toContainEqual({id: row.id, process: started.id, workflow: 'approval', change: TaskChange.created});

        // visibility
        expect(await tasks.count(viewers.anna)).toEqual({mine: 0, queue: 1, overdue: 0});
        expect((await tasks.count(viewers.vera)).queue).toBe(0);
        expect((await tasks.list(viewers.olga, {scope: TaskScope.all})).total).toBe(1);
        expect(await kind(tasks.list(viewers.anna, {scope: TaskScope.all}))).toBe(TaskServiceError.FORBIDDEN);
        expect(await kind(tasks.get(viewers.vera, row.id))).toBe(TaskServiceError.NOT_FOUND);

        const detail = await tasks.get(viewers.anna, row.id, new Map([['approval', 'Approval']]));

        expect(detail).toMatchObject({workflowName: 'Approval', needsClaim: true, canClaim: true, canSubmit: false, candidates: {groups: ['sales']}});
        expect(detail.info?.form?.fields[0].key).toBe('comment');
        expect(JSON.stringify(detail)).not.toContain('"order"');

        // claim first, then only the claimer
        expect(await kind(tasks.submit(viewers.anna, row.id, 'approve', {comment: 'x'}))).toBe(TaskServiceError.CONFLICT);
        await tasks.claim(viewers.anna, row.id);
        expect(await kind(tasks.claim(viewers.bert, row.id))).toBe(TaskServiceError.CONFLICT);
        expect(await kind(tasks.get(viewers.bert, row.id))).toBe(TaskServiceError.NOT_FOUND);
        expect(await kind(tasks.release(viewers.bert, row.id))).toBe(TaskServiceError.FORBIDDEN);
        expect(await tasks.count(viewers.anna)).toEqual({mine: 1, queue: 0, overdue: 0});
        expect((await tasks.get(viewers.anna, row.id)).canSubmit).toBe(true);

        // server-side checks: nothing reaches the process
        expect(await tasks.submit(viewers.anna, row.id, 'approve', {comment: ''})).toEqual({ok: false, errors: [{key: 'comment', message: 'Required'}]});
        expect((await tasks.submit(viewers.anna, row.id, 'delete', {})).ok).toBe(false);
        expect((await statusOf(row.id)).outcome).toBeNull();

        expect(await tasks.submit(viewers.anna, row.id, 'approve', {comment: 'fine', extra: 1})).toEqual({ok: true, errors: []});

        const ended = await waitStatus(started.id, ProcessStatus.ended);

        expect(ended.result).toMatchObject({order: 'A-7', approved: true, task: {outcome: 'approve', values: {comment: 'fine'}, by: viewers.anna.id}});
        expect(await statusOf(row.id)).toMatchObject({status: TaskStatus.done, outcome: 'approve', completedBy: viewers.anna.id, claimedBy: viewers.anna.id});
        expect(changes).toContainEqual({id: row.id, process: started.id, workflow: 'approval', change: TaskChange.done});
        expect(await kind(tasks.submit(viewers.anna, row.id, 'approve', {comment: 'again'}))).toBe(TaskServiceError.CONFLICT);

        // audit: the claimer still sees the finished task in "mine"
        const done = await tasks.list(viewers.anna, {scope: TaskScope.mine, status: [TaskStatus.done]});

        expect(done.list.map((t) => [t.id, t.completedByName, t.outcome])).toContainEqual([row.id, 'anna', 'approve']);
    });

    it('clears a pending submission the entry rejected and reassigns (task_admin)', async() => {
        const started = await engine.start('approval', {params: {order: 'B-1'}});
        const row = await taskOf(started.id);

        // a submission that skipped the server check (pending marker set, invalid data): the entry waits again
        await (await DBHelper.getRepository(TaskEntity)).update({id: row.id}, {outcome: 'approve', completedBy: viewers.anna.id, completedAt: 1});
        expect(await engine.resume(started.id, 'task', {task: {outcome: 'approve', values: {}}}, row.tokenId)).toBe(1);

        await waitFor(async() => (await statusOf(row.id)).outcome === null);

        const state = (await engine.get(started.id)) as ProcessState;

        expect(state.tokens[0].wait?.task?.errors).toEqual([{key: 'comment', message: 'Required'}]);
        expect((await statusOf(row.id)).status).toBe(TaskStatus.open);

        // reassign to bert directly
        expect(await kind(tasks.assign(viewers.anna, row.id, undefined, viewers.bert.id))).toBe(TaskServiceError.FORBIDDEN);
        await tasks.assign(viewers.olga, row.id, {users: ['bert'], groups: [], roles: []}, viewers.bert.id);
        expect((await tasks.count(viewers.bert)).mine).toBe(1);
        expect((await tasks.count(viewers.anna)).queue).toBe(0);

        // reject skips the required check
        expect((await tasks.submit(viewers.bert, row.id, 'reject', {})).ok).toBe(true);
        expect((await waitStatus(started.id, ProcessStatus.ended)).result).toMatchObject({task: {outcome: 'reject', values: {}}});
        expect((await statusOf(row.id)).status).toBe(TaskStatus.done);
    });

    it('marks tasks expired on the due time and cancelled with the process, removes them with it', async() => {
        const late = await engine.start('short');
        const lateRow = await taskOf(late.id);

        await new Promise((r) => {
            setTimeout(r, 500);
        });
        await engine.tick();
        expect((await waitStatus(late.id, ProcessStatus.ended)).result).toMatchObject({late: true});
        expect((await statusOf(lateRow.id)).status).toBe(TaskStatus.expired);

        const cancelled = await engine.start('approval', {params: {order: 'C-1'}});
        const cancelledRow = await taskOf(cancelled.id);

        await engine.cancel(cancelled.id);
        await waitFor(async() => (await statusOf(cancelledRow.id)).status === TaskStatus.cancelled);
        expect(changes).toContainEqual({id: cancelledRow.id, process: cancelled.id, workflow: 'approval', change: TaskChange.cancelled});

        await store.delete(cancelled.id);
        expect(await (await DBHelper.getRepository(TaskEntity)).countBy({id: cancelledRow.id})).toBe(0);
    });

    it('removes a deleted user from its groups', async() => {
        await UserService.delete(viewers.bert.id, viewers.olga.id);
        expect((await GroupService.list())[0].members).toEqual([viewers.anna.id]);
        expect(await GroupService.namesOf(viewers.bert.id)).toEqual([]);
    });
});