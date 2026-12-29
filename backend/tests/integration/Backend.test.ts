import {DBHelper, MemoryClusterQueue, RedisClient, RedisClusterQueue} from '@stefanwerfling/figtree';
import {
    EntryHandlerRegistry,
    ProcessEngine,
    type ProcessState,
    ProcessStatus,
    registerBasicHandlers,
    StoreException,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import {Role} from 'flowtree-node-schemas';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {MariaDbProcessStore} from '../../src/Engine/MariaDbProcessStore.js';
import {RedisExecutionQueue} from '../../src/Engine/RedisExecutionQueue.js';
import {RedisLease} from '../../src/Engine/RedisLease.js';
import {VaultCredentialProvider} from '../../src/Engine/VaultCredentialProvider.js';
import {VaultCrypto} from '../../src/Engine/VaultCrypto.js';
import {CredentialEntity} from '../../src/Db/Entities/CredentialEntity.js';
import {PeerEntity} from '../../src/Db/Entities/PeerEntity.js';
import {PeerService} from '../../src/Services/PeerService.js';
import {UserService} from '../../src/Services/UserService.js';
import {connectRedis, setupDatabase, SKIP_INTEGRATION, testNamespace, waitFor} from '../helpers/env.js';

const definition = (id: string, version: number = 1): WorkflowDefinition => ({
    format: 2,
    id: id,
    version: version,
    name: `${id} 😀`,
    entries: [
        {id: 's', type: 'Start', typeVersion: 1, config: {}},
        {id: 'w', type: 'Wait', typeVersion: 1, config: {event: 'approved'}},
        {id: 'e', type: 'End', typeVersion: 1, config: {}}
    ],
    edges: [
        {from: {entry: 's', port: 'action'}, to: {entry: 'w'}},
        {from: {entry: 'w', port: 'action'}, to: {entry: 'e'}}
    ]
});

describe.skipIf(SKIP_INTEGRATION)('flowtree-node backend on MariaDB + Redis', () => {
    let redis: RedisClient;
    let store: MariaDbProcessStore;
    const namespace = testNamespace('backend');
    const queues: RedisClusterQueue[] = [];

    const engine = (queue: RedisExecutionQueue | null = null): ProcessEngine => {
        let q = queue;

        if (q === null) {
            const cq = new RedisClusterQueue(redis, `q${queues.length}`, {namespace: namespace, retryDelayMs: 50});

            queues.push(cq);
            q = new RedisExecutionQueue(cq);
        }

        return new ProcessEngine({store: store, queue: q, runtime: {handlers: registerBasicHandlers(new EntryHandlerRegistry()), nodeId: 'test'}});
    };

    beforeAll(async() => {
        await setupDatabase();
        redis = await connectRedis();
        store = new MariaDbProcessStore(async(id: string, ttlMs: number) => RedisLease.acquire(redis, `${namespace}:lease`, id, ttlMs), 2);
    });

    afterAll(async() => {
        await Promise.all(queues.map(async(q) => q.purge()));
        await redis?.disconnect();
        await DBHelper.closeAllSources();
    });

    it('stores definitions as immutable versions (utf8mb4)', async() => {
        await store.saveDefinition(definition('wf-a'));
        await store.saveDefinition(definition('wf-a', 2), {createdBy: 'anna'}, 'h2');

        expect((await store.loadDefinition('wf-a'))?.version).toBe(2);
        expect((await store.loadDefinition('wf-a', 1))?.name).toBe('wf-a 😀');
        expect(await store.loadDefinition('nope')).toBeNull();
        await expect(store.saveDefinition(definition('wf-a'))).rejects.toThrow(StoreException);
    });

    it('runs a process end to end over the Redis queue and checks revisions', async() => {
        const events: [string, ProcessStatus][] = [];

        store.onChange((s: ProcessState) => events.push([s.id, s.status]));

        const e = engine();
        const consumer = await e.listen({concurrency: 2});
        const started = await e.start('wf-a', {params: {order: 1, text: 'grüße 😀'}, tenant: 't1'});

        await waitFor(async() => (await e.get(started.id))?.status === ProcessStatus.waiting);

        expect(await store.count({workflow: 'wf-a', entry: 'w', reason: 'wait' as never})).toBe(1);
        expect(await store.count({tenant: 't2'})).toBe(0);

        const stale = (await store.load(started.id)) as ProcessState;

        expect(await e.resume(started.id, 'approved', {by: 'anna'})).toBe(1);
        await waitFor(async() => (await e.get(started.id))?.status === ProcessStatus.ended);

        const ended = await e.get(started.id);

        expect(ended?.result).toEqual({order: 1, text: 'grüße 😀', by: 'anna'});
        expect(events.some(([id, s]) => id === started.id && s === ProcessStatus.ended)).toBe(true);
        await expect(store.save(stale)).rejects.toThrow(StoreException);
        await consumer.stop();
    });

    it('finds with paging, filters, lists and deletes trees', async() => {
        const e = engine(new RedisExecutionQueue(new MemoryClusterQueue()));
        const ids: string[] = [];

        for (let i = 0; i < 5; i++) {
            // eslint-disable-next-line no-await-in-loop -- sequential creation
            ids.push((await e.start('wf-a', {tenant: i % 2 === 0 ? 'even' : 'odd'})).id);
        }

        const found: string[] = [];

        for await (const s of store.find({tenant: 'even'})) {
            found.push(s.id);
        }

        expect(found.sort()).toEqual([ids[0], ids[2], ids[4]].sort());
        expect(await store.count({status: [ProcessStatus.new, ProcessStatus.ended]})).toBeGreaterThanOrEqual(6);
        expect(await store.count({status: []})).toBe(0);

        const page = await store.list({workflow: 'wf-a', search: ids[1]}, 0, 10);

        expect(page.total).toBe(1);
        expect(page.rows[0].process.id).toBe(ids[1]);
        expect((await store.countByStatus('wf-a'))[ProcessStatus.new]).toBe(5);

        const child = (await store.load(ids[0])) as ProcessState;

        await store.save({...child, id: `${ids[0]}-child`, revision: 0, parentId: ids[0], rootId: ids[0]});
        await store.delete(ids[0]);
        expect(await store.load(ids[0])).toBeNull();
        expect(await store.load(`${ids[0]}-child`)).toBeNull();
    });

    it('leases are exclusive across clients and renewable', async() => {
        const other = await connectRedis();
        const a = await store.lease('p-lease', 1000);
        const competitor = new MariaDbProcessStore(async(id: string, ttl: number) => RedisLease.acquire(other, `${namespace}:lease`, id, ttl));

        expect(a).not.toBeNull();
        expect(await competitor.lease('p-lease', 1000)).toBeNull();
        expect(await a?.renew(1000)).toBe(true);
        await a?.release();

        const b = await competitor.lease('p-lease', 1000);

        expect(b).not.toBeNull();
        expect(await a?.renew(1000)).toBe(false);
        await b?.release();
        await other.disconnect();
    });

    it('vault resolves only matching type and tenant', async() => {
        const crypto = VaultCrypto.fromSecret('integration key');
        const audit: boolean[] = [];
        const repository = await DBHelper.getRepository(CredentialEntity);

        await repository.insert({id: 'smtp', type: 'smtp', name: 'Mail', tenants: JSON.stringify(['t1']), valueEnc: crypto.encrypt('smtp', {pw: 'x'}), created: 1, updated: 1});

        const vault = new VaultCredentialProvider(crypto, (_r, _s, granted) => audit.push(granted));
        const scope = {node: 'n', tenant: 't1', process: 'p', workflow: 'w', entry: 'e'};

        await vault.reload();
        expect(vault.has({id: 'smtp', type: 'smtp'})).toBe(true);
        expect(vault.has({id: 'smtp', type: 'api'})).toBe(false);
        expect((await vault.resolve({id: 'smtp', type: 'smtp'}, scope)).reveal()).toEqual({pw: 'x'});
        await expect(vault.resolve({id: 'smtp', type: 'smtp'}, {...scope, tenant: 't2'})).rejects.toThrow('not allowed for tenant');
        await expect(vault.resolve({id: 'none', type: 'smtp'}, scope)).rejects.toThrow('unknown');
        expect(audit).toEqual([true, false, false]);
    });

    it('stores peers with encrypted keys per direction', async() => {
        const peers = new PeerService(VaultCrypto.fromSecret('integration key'));
        const keyIn = 'i'.repeat(43);
        const keyOut = 'o'.repeat(43);

        await expect(peers.save({id: 'self', url: 'https://x', enabled: true, entryTypes: null, tlsInsecure: false}, 'self')).rejects.toThrow('own peer');
        await expect(peers.save({id: 'n2', url: 'ftp://x', enabled: true, entryTypes: null, tlsInsecure: false}, 'self')).rejects.toThrow('http or https');
        await expect(peers.save({id: 'n2', url: 'https://x', enabled: true, entryTypes: null, tlsInsecure: false, keyIn: 'short'}, 'self')).rejects.toThrow('at least');
        await peers.save({id: 'n2', url: 'https://node-2:3000/', enabled: true, entryTypes: ['Upper', ' Upper', ''], tlsInsecure: false, keyIn: keyIn, keyOut: keyOut}, 'self');
        await peers.reload();

        expect(peers.peer('n2')).toEqual({id: 'n2', url: 'https://node-2:3000', enabled: true, entryTypes: ['Upper'], tlsInsecure: false, keyIn: keyIn, keyOut: keyOut});
        expect(peers.keyIn('n2')).toBe(keyIn);

        const row = await (await DBHelper.getRepository(PeerEntity)).findOneOrFail({where: {id: 'n2'}});

        expect(row.keyInEnc).not.toContain(keyIn);
        expect(row.keyInEnc).not.toBe(row.keyOutEnc);

        // keys are kept when not sent, disabling hides the incoming key
        await peers.save({id: 'n2', url: 'https://node-2:3000', enabled: false, entryTypes: null, tlsInsecure: true}, 'self');
        await peers.reload();
        expect(peers.peer('n2')?.keyOut).toBe(keyOut);
        expect(peers.keyIn('n2')).toBeNull();
        expect((await peers.list())[0]).toMatchObject({id: 'n2', enabled: false, hasKeyIn: true, hasKeyOut: true, entryTypes: null});

        await peers.delete('n2');
        await peers.reload();
        expect(peers.peers()).toEqual([]);
    });

    it('creates the first admin, logs in and protects the last admin', async() => {
        await UserService.ensureAdmin('admin-password');
        await UserService.ensureAdmin('ignored');

        const admin = await UserService.login('admin', 'admin-password');

        expect(admin?.role).toBe(Role.admin);
        expect(await UserService.login('admin', 'wrong')).toBeNull();
        expect(await UserService.login('nobody', 'x')).toBeNull();
        await expect(UserService.save({id: admin?.id, username: 'admin', role: Role.viewer, disabled: false})).rejects.toThrow('last active admin');

        const viewer = await UserService.save({username: 'vera', role: Role.viewer, disabled: false, password: 'viewer-pass'});

        await expect(UserService.save({username: 'vera', role: Role.viewer, disabled: false, password: 'xxxxxxxx'})).rejects.toThrow('taken');
        await expect(UserService.delete(admin?.id ?? '', admin?.id ?? '')).rejects.toThrow('yourself');
        await UserService.changePassword(viewer.id, 'viewer-pass', 'new-password');
        expect(await UserService.login('vera', 'new-password')).not.toBeNull();
        await UserService.delete(viewer.id, admin?.id ?? '');
        expect((await UserService.list()).map((u) => u.username)).toEqual(['admin']);
    });
});