import {DBHelper, MemoryClusterQueue, type RedisClient} from '@stefanwerfling/figtree';
import {
    type Consumer,
    EntryHandlerRegistry,
    ProcessEngine,
    ProcessStatus,
    registerBasicHandlers,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import {PermissionKind, PermissionRight, Role} from 'flowtree-node-schemas';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {ProcessEntity} from '../../src/Db/Entities/ProcessEntity.js';
import {MariaDbProcessStore} from '../../src/Engine/MariaDbProcessStore.js';
import {RedisExecutionQueue} from '../../src/Engine/RedisExecutionQueue.js';
import {RedisLease} from '../../src/Engine/RedisLease.js';
import {TaskIndex} from '../../src/Engine/TaskIndex.js';
import {GroupService} from '../../src/Services/GroupService.js';
import {StartService} from '../../src/Services/StartService.js';
import {TaskService, type TaskViewer} from '../../src/Services/TaskService.js';
import {TaskServiceError} from '../../src/Services/TaskServiceError.js';
import {UserService} from '../../src/Services/UserService.js';
import {connectRedis, setupDatabase, SKIP_INTEGRATION, testNamespace, waitFor} from '../helpers/env.js';

const leave = (id: string): WorkflowDefinition => ({
    format: 2,
    id: id,
    version: 1,
    name: `Leave ${id}`,
    description: 'Ask for days off',
    entries: [
        {
            id: 's',
            type: 'Start',
            typeVersion: 1,
            config: {
                description: 'Your request goes to the team lead.',
                form: {fields: [{key: 'days', type: 'number', label: 'Days', required: true, min: 1, max: 30}]}
            }
        },
        {id: 't', type: 'UserTask', typeVersion: 1, config: {title: 'Approve {{params.days}} days', assignees: {groups: ['leads']}}},
        {id: 'e', type: 'End', typeVersion: 1, config: {}}
    ],
    edges: [
        {from: {entry: 's', port: 'action'}, to: {entry: 't'}},
        {from: {entry: 't', port: 'done'}, to: {entry: 'e'}}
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

describe.skipIf(SKIP_INTEGRATION)('start permissions and start forms on MariaDB + Redis', () => {
    let redis: RedisClient;
    let store: MariaDbProcessStore;
    let engine: ProcessEngine;
    let consumer: Consumer;
    let starts: StartService;
    const viewers: Record<string, TaskViewer> = {};
    const namespace = testNamespace('start');

    beforeAll(async() => {
        await setupDatabase();
        redis = await connectRedis();
        store = new MariaDbProcessStore(async(id: string, ttlMs: number) => RedisLease.acquire(redis, `${namespace}:lease`, id, ttlMs));
        store.addHook(new TaskIndex(() => undefined));
        engine = new ProcessEngine({
            store: store,
            queue: new RedisExecutionQueue(new MemoryClusterQueue()),
            runtime: {handlers: registerBasicHandlers(new EntryHandlerRegistry()), nodeId: 'test'}
        });
        consumer = await engine.listen({concurrency: 2});
        starts = new StartService(engine, store);

        const users: [string, Role][] = [['sam', Role.user], ['lisa', Role.user], ['otto', Role.user], ['opal', Role.operator]];
        const ids: Record<string, string> = {};

        for (const [name, role] of users) {
            // eslint-disable-next-line no-await-in-loop -- few users
            ids[name] = (await UserService.save({username: name, role: role, disabled: false, password: 'password-123'})).id;
        }

        await GroupService.save({name: 'leads', description: 'Team leads', members: [ids.lisa]});

        for (const name of Object.keys(ids)) {
            // eslint-disable-next-line no-await-in-loop -- few users
            viewers[name] = await TaskService.viewer(ids[name]);
        }

        await engine.deploy(leave('leave'));
        await engine.deploy(leave('secret'));
        await StartService.savePermissions('leave', [
            {kind: PermissionKind.role, value: Role.user, right: PermissionRight.start},
            {kind: PermissionKind.group, value: 'leads', right: PermissionRight.read},
            {kind: PermissionKind.role, value: Role.user, right: PermissionRight.start}
        ]);
    });

    afterAll(async() => {
        await consumer?.stop();
        await redis?.disconnect();
        await DBHelper.closeAllSources();
    });

    it('stores permissions once and refuses empty values', async() => {
        expect(await StartService.permissions('leave')).toEqual([
            {kind: PermissionKind.role, value: Role.user, right: PermissionRight.start},
            {kind: PermissionKind.group, value: 'leads', right: PermissionRight.read}
        ]);
        expect(await StartService.permissions('secret')).toEqual([]);
        await expect(StartService.savePermissions('secret', [{kind: PermissionKind.user, value: ' ', right: PermissionRight.start}])).rejects.toThrow(/empty/u);
    });

    it('lists the workflows a user may start with their start form', async() => {
        const sam = await starts.startable(viewers.sam);

        expect(sam).toEqual([{
            workflow: 'leave',
            version: 1,
            name: 'Leave leave',
            description: 'Ask for days off',
            start: 's',
            intro: 'Your request goes to the team lead.',
            form: {fields: [{key: 'days', type: 'number', label: 'Days', required: true, min: 1, max: 30}]}
        }]);

        // process_control starts every workflow
        expect((await starts.startable(viewers.opal)).map((s) => s.workflow)).toEqual(['leave', 'secret']);
    });

    it('starts with validated values, refuses bad values and missing permissions', async() => {
        const bad = await starts.start(viewers.sam, {workflow: 'leave', start: 's', values: {days: 40}});

        expect(bad.ok).toBe(false);
        expect(bad.errors.map((e) => e.key)).toEqual(['days']);

        const ok = await starts.start(viewers.sam, {workflow: 'leave', start: 's', values: {days: '3', extra: 'dropped'}});

        expect(ok.ok).toBe(true);

        const id = ok.id as string;

        await waitFor(async() => (await engine.get(id))?.status === ProcessStatus.waiting);

        const state = await engine.get(id);

        expect(state?.tokens[0].params).toEqual({days: 3});
        expect(state?.triggerSource).toBe('user');
        expect((await (await DBHelper.getRepository(ProcessEntity)).findOneByOrFail({id: id})).startedBy).toBe(viewers.sam.id);

        expect(await kind(starts.start(viewers.sam, {workflow: 'secret', start: 's', values: {days: 1}}))).toBe(TaskServiceError.FORBIDDEN);
        expect(await kind(starts.start(viewers.sam, {workflow: 'leave', start: 'x', values: {}}))).toBe(TaskServiceError.NOT_FOUND);
        expect(await kind(starts.start(viewers.opal, {workflow: 'nope', start: 's', values: {}}))).toBe(TaskServiceError.NOT_FOUND);
    });

    it('shows my processes and those of workflows with read', async() => {
        await waitFor(async() => (await starts.processes(viewers.sam, {})).list.some((p) => p.openTasks === 1));

        const sam = await starts.processes(viewers.sam, {}, new Map([['leave', 'Leave leave']]));

        expect(sam.total).toBe(1);
        expect(sam.list[0]).toMatchObject({workflow: 'leave', workflowName: 'Leave leave', status: ProcessStatus.waiting, mine: true, startedBy: 'sam', openTasks: 1});

        const lisa = await starts.processes(viewers.lisa, {});

        expect(lisa.list.map((p) => [p.mine, p.startedBy])).toEqual([[false, 'sam']]);
        expect((await starts.processes(viewers.otto, {})).total).toBe(0);
        expect((await starts.processes(viewers.sam, {ended: true})).total).toBe(0);
    });
});