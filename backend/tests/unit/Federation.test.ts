import {createServer, type IncomingMessage, type Server, type ServerResponse} from 'node:http';
import type {AddressInfo} from 'node:net';
import {
    type EntryHandler,
    EntryHandlerRegistry,
    MemoryCredentialProvider,
    MemoryExecutionQueue,
    MemoryProcessStore,
    Ports,
    ProcessEngine,
    ProcessStatus,
    registerBasicHandlers,
    type RunContext,
    Step,
    type StepResult,
    StopReason,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import {afterEach, describe, expect, it} from 'vitest';
import {Federation, type FederationEvent} from '../../src/Federation/Federation.js';
import {FederationRejection} from '../../src/Federation/FederationRejection.js';
import {FederationSigner, type NonceCache} from '../../src/Federation/FederationSigner.js';
import {FederationEndpoint, federationPath, type FederationTransport} from '../../src/Federation/FederationTransport.js';
import {HttpFederationTransport} from '../../src/Federation/HttpFederationTransport.js';
import type {Peer, PeerSource} from '../../src/Federation/Peer.js';

const KEY_AB = 'a'.repeat(40);
const KEY_BA = 'b'.repeat(40);

const memoryNonces = (): NonceCache => {
    const seen = new Set<string>();

    return {
        remember: async(nonce: string): Promise<boolean> => {
            if (seen.has(nonce)) {
                return false;
            }

            seen.add(nonce);
            return true;
        }
    };
};

const peerSource = (list: Peer[]): PeerSource & {list: Peer[];} => {
    const source = {
        list: list,
        peer: (id: string): Peer | null => source.list.find((p: Peer): boolean => p.id === id) ?? null,
        peers: (): readonly Peer[] => source.list
    };

    return source;
};

/**
 * Upper-cases params.text, needs credential "key" (only on node b).
 */
const upperHandler: EntryHandler = {
    type: 'Upper',
    version: 1,
    credentials: [{name: 'key', type: 'api', required: true}],
    outputs: () => [{name: Ports.ACTION}],
    run: async(ctx: RunContext, params: Record<string, unknown>): Promise<StepResult> => Step.next(Ports.ACTION, {
        ...params,
        text: String(params.text).toUpperCase(),
        key: (await ctx.credentials.get('key')).reveal<string>(),
        remote: ctx.remote
    })
};

const definition = (): WorkflowDefinition => ({
    format: 2,
    id: 'wf',
    version: 1,
    name: 'wf',
    entries: [
        {id: 's', type: 'Start', typeVersion: 1, config: {}},
        {id: 'u', type: 'Upper', typeVersion: 1, config: {}, credentials: {key: {id: 'k1', type: 'api'}}},
        {id: 'e', type: 'End', typeVersion: 1, config: {}}
    ],
    edges: [
        {from: {entry: 's', port: 'action'}, to: {entry: 'u'}},
        {from: {entry: 'u', port: 'action'}, to: {entry: 'e'}}
    ]
});

type TestNode = {
    id: string;
    federation: Federation;
    engine: ProcessEngine;
    queue: MemoryExecutionQueue;
    peers: ReturnType<typeof peerSource>;
};

/**
 * Two nodes a (owner, no Upper handler) and b (Upper + credential k1), connected by a transport that calls the
 * receiving node like the FederationRoute does after the signature check.
 */
type ClusterOptions = {extra?: EntryHandler[]; peerRate?: number; peerBurst?: number;};

const cluster = (scopeOfA: string[] | null = null, options: ClusterOptions = {}): {a: TestNode; b: TestNode;} => {
    const nodes = new Map<string, TestNode>();
    const transport = (from: string): FederationTransport => ({
        send: async(peer: Peer, endpoint: FederationEndpoint, body: unknown): Promise<unknown> => {
            const target = nodes.get(peer.id);
            const sender = target?.peers.peer(from) ?? null;

            if (target === undefined || sender === null || !sender.enabled) {
                throw new Error(`no route ${from} -> ${peer.id}`);
            }

            const data = JSON.parse(JSON.stringify(body)) as unknown;

            switch (endpoint) {
                case FederationEndpoint.hello:
                    return target.federation.onHello(sender, data);

                case FederationEndpoint.heartbeat:
                    target.federation.onHeartbeat(sender, data);
                    return null;

                case FederationEndpoint.step:
                    target.federation.receiver.step(sender, data);
                    return null;

                case FederationEndpoint.result:
                    return target.federation.receiver.result(sender, data);

                case FederationEndpoint.cancel:
                    target.federation.onCancel(sender, data);
                    return null;
            }

            return null;
        }
    });
    const make = (id: string, other: string, handlers: EntryHandlerRegistry, credentials: MemoryCredentialProvider, scope: string[] | null): TestNode => {
        const peers = peerSource([{
            id: other,
            url: `http://${other}`,
            enabled: true,
            entryTypes: scope,
            tlsInsecure: false,
            keyIn: id === 'a' ? KEY_BA : KEY_AB,
            keyOut: id === 'a' ? KEY_AB : KEY_BA
        }]);
        const queue = new MemoryExecutionQueue();
        let federation: Federation | null = null;
        let engine: ProcessEngine | null = null;

        federation = new Federation({
            self: id,
            version: 'test',
            peers: peers,
            handlers: handlers,
            credentials: credentials,
            transport: transport(id),
            complete: async(result): Promise<boolean> => (engine as ProcessEngine).complete(result),
            broadcast: (event: FederationEvent): void => federation?.apply(event),
            labels: {region: id === 'a' ? 'eu' : 'us'},
            resultDelays: [0, 10, 10],
            peerRate: options.peerRate,
            peerBurst: options.peerBurst
        });
        engine = new ProcessEngine({
            store: new MemoryProcessStore(),
            queue: queue,
            runtime: {
                handlers: handlers,
                nodeId: id,
                credentials: credentials,
                router: federation.router,
                capabilities: federation.router,
                remote: federation.executor
            }
        });

        const node = {id: id, federation: federation, engine: engine, queue: queue, peers: peers};

        nodes.set(id, node);

        return node;
    };

    const a = make('a', 'b', registerBasicHandlers(new EntryHandlerRegistry()), new MemoryCredentialProvider([]), null);
    const bHandlers = registerBasicHandlers(new EntryHandlerRegistry()).register(upperHandler);

    for (const handler of options.extra ?? []) {
        bHandlers.register(handler);
    }

    const b = make('b', 'a', bHandlers, new MemoryCredentialProvider([{id: 'k1', type: 'api', value: 'secret-b'}]), scopeOfA);

    return {a: a, b: b};
};

/**
 * Run until both nodes are idle.
 * @param {TestNode[]} nodes
 */
const settle = async(...nodes: TestNode[]): Promise<void> => {
    for (let i = 0; i < 5; i++) {
        // eslint-disable-next-line no-await-in-loop -- rounds until nothing moves
        await Promise.all(nodes.map(async(n: TestNode) => {
            await n.queue.idle();
            await n.federation.receiver.idle();
        }));
    }
};

describe('FederationSigner', () => {
    const body = JSON.stringify({x: 1, text: 'grüße 😀'});
    const keyOf = (node: string): string | null => node === 'a' ? KEY_AB : null;
    const signed = (now: number = Date.now()): Record<string, string> => FederationSigner.sign(KEY_AB, 'a', 'b', 'POST', '/json/v1/federation/step', body, now);

    it('accepts a signed request once', async() => {
        const nonces = memoryNonces();
        const headers = signed();

        expect(await FederationSigner.verify(headers, 'b', keyOf, 'POST', '/json/v1/federation/step', body, nonces)).toEqual({ok: true, node: 'a'});
        expect(await FederationSigner.verify(headers, 'b', keyOf, 'POST', '/json/v1/federation/step', body, nonces)).toMatchObject({ok: false, reason: 'replayed request'});
    });

    it('rejects changed body, path, receiver, key, old timestamps and unknown peers', async() => {
        const check = async(headers: Record<string, string>, opts: {self?: string; path?: string; text?: string; keys?: typeof keyOf;} = {}): ReturnType<typeof FederationSigner.verify> => FederationSigner.verify(
            headers,
            opts.self ?? 'b',
            opts.keys ?? keyOf,
            'POST',
            opts.path ?? '/json/v1/federation/step',
            opts.text ?? body,
            memoryNonces()
        );

        expect(await check(signed(), {text: body.replace('1', '2')})).toMatchObject({ok: false, reason: 'invalid signature'});
        expect(await check(signed(), {path: '/json/v1/federation/result'})).toMatchObject({ok: false, reason: 'invalid signature'});
        expect(await check(signed(), {self: 'c'})).toMatchObject({ok: false, reason: 'invalid signature'});
        expect(await check(signed(), {keys: () => KEY_BA})).toMatchObject({ok: false, reason: 'invalid signature'});
        expect(await check(signed(Date.now() - 600_000))).toMatchObject({ok: false, reason: 'timestamp outside the allowed window'});
        expect(await check(signed(), {keys: () => null})).toMatchObject({ok: false});
        expect(await check({})).toMatchObject({ok: false, reason: 'signature headers missing'});
    });
});

describe('Federation between two nodes', () => {
    it('exchanges hellos and routes a step to the node with handler + credential', async() => {
        const {a, b} = cluster();

        expect(await a.federation.announce()).toEqual(['b']);
        expect(a.federation.directory.online('b')).toBe(true);
        expect(b.federation.directory.announcement('a')?.labels).toEqual({region: 'eu'});
        expect(a.federation.directory.nodes().map((n) => n.id)).toEqual(['a', 'b']);

        await a.engine.deploy(definition());

        const started = await a.engine.start('wf', {params: {text: 'hi'}});

        await a.engine.listen();
        await settle(a, b);

        const state = await a.engine.get(started.id);

        expect(state?.status).toBe(ProcessStatus.ended);
        expect(state?.result).toEqual({text: 'HI', key: 'secret-b', remote: true});
    });

    it('refuses to deploy without a peer and stops node-missing when the peer is gone', async() => {
        const {a} = cluster();

        await expect(a.engine.deploy(definition())).rejects.toThrow(/Upper/u);

        await a.federation.announce();
        await a.engine.deploy(definition());
        a.peers.list = a.peers.list.map((p: Peer) => ({...p, enabled: false}));

        const started = await a.engine.start('wf', {params: {text: 'hi'}});

        await a.engine.listen();
        await a.queue.idle();

        const state = await a.engine.get(started.id);

        expect(state?.tokens[0]?.stop?.reason).toBe(StopReason['node-missing']);
    });

    it('rejects steps outside the scope of the peer and with a foreign owner', async() => {
        const {a, b} = cluster(['Set']);

        await a.federation.announce();

        const request = {
            protocol: 1, request: 'r1', owner: 'a', process: 'p', tenant: null, token: 't', port: 'in', attempt: 0,
            entry: {workflow: 'wf', id: 'u', type: 'Upper', typeVersion: 1, name: null, config: {}, credentials: {}},
            params: {}, global: {}, deadline: null, trace: false
        };
        const sender = b.peers.peer('a') as Peer;

        expect(() => b.federation.receiver.step(sender, request)).toThrow(FederationRejection);
        expect(() => b.federation.receiver.step({...sender, entryTypes: null}, {...request, owner: 'x'})).toThrow(/not the sender/u);
        expect(() => b.federation.receiver.step({...sender, entryTypes: null}, {...request, entry: {...request.entry, type: 'Nope'}})).toThrow(/no handler/u);
        expect(() => b.federation.receiver.step(sender, {protocol: 1})).toThrow(FederationRejection);
    });

    it('leaves disabled peers out of the directory', async() => {
        const {a} = cluster();

        await a.federation.announce();
        a.peers.list = a.peers.list.map((p: Peer) => ({...p, enabled: false}));

        expect(a.federation.directory.nodes().map((n) => n.id)).toEqual(['a']);
    });
});

describe('Federation cancel and limits', () => {
    it('aborts a running step on the peer when the owner cancels the process', async() => {
        let aborted = false;
        let started: () => void = () => undefined;
        const running = new Promise<void>((resolve) => {
            started = resolve;
        });
        const slow: EntryHandler = {
            type: 'Slow',
            version: 1,
            outputs: () => [{name: Ports.ACTION}],
            run: async(ctx: RunContext): Promise<StepResult> => {
                started();
                await new Promise<void>((resolve) => {
                    ctx.signal.addEventListener('abort', () => {
                        aborted = true;
                        resolve();
                    });
                });

                return Step.next(Ports.ACTION, {});
            }
        };
        const {a, b} = cluster(null, {extra: [slow]});
        const def = definition();

        def.entries[1] = {id: 'u', type: 'Slow', typeVersion: 1, config: {}};

        await a.federation.announce();
        await a.engine.deploy(def);

        const process = await a.engine.start('wf');

        await a.engine.listen();
        await running;
        expect(b.federation.receiver.running()).toBe(1);

        await a.engine.cancel(process.id);
        await settle(a, b);

        expect(aborted).toBe(true);
        expect(b.federation.receiver.running()).toBe(0);
        expect((await a.engine.get(process.id))?.status).toBe(ProcessStatus.aborted);
    });

    it('limits the steps per second of a peer', async() => {
        const {a, b} = cluster(null, {peerRate: 1, peerBurst: 2});

        await a.federation.announce();

        const sender = b.peers.peer('a') as Peer;
        const request = (id: string): Record<string, unknown> => ({
            protocol: 1, request: id, owner: 'a', process: 'p', tenant: null, token: 't', port: 'in', attempt: 0,
            entry: {workflow: 'wf', id: 'u', type: 'Upper', typeVersion: 1, name: null, config: {}, credentials: {}},
            params: {text: 'x'}, global: {}, deadline: null, trace: false
        });

        b.federation.receiver.step(sender, request('r1'));
        b.federation.receiver.step(sender, request('r2'));
        expect(() => b.federation.receiver.step(sender, request('r3'))).toThrow(/faster than 1\/s/u);
        await b.federation.receiver.idle();
    });
});

describe('HttpFederationTransport', () => {
    let server: Server | null = null;

    afterEach(async() => {
        await new Promise<void>((resolve) => {
            if (server === null) {
                resolve();
                return;
            }

            server.close(() => resolve());
        });
        server = null;
    });

    it('sends requests the receiver can verify', async() => {
        const nonces = memoryNonces();
        const received: unknown[] = [];

        server = createServer((req: IncomingMessage, res: ServerResponse) => {
            const chunks: Buffer[] = [];

            req.on('data', (c: Buffer) => chunks.push(c));
            req.on('end', () => {
                const text = Buffer.concat(chunks).toString('utf8');
                // like express: parse, then the route signs JSON.stringify(body)
                const parsed = JSON.parse(text) as unknown;

                FederationSigner.verify(req.headers, 'b', (n: string) => n === 'a' ? KEY_AB : null, req.method ?? '', req.url ?? '', JSON.stringify(parsed), nonces).then((v) => {
                    received.push(v);
                    res.writeHead(v.ok ? 200 : 401, {'content-type': 'application/json'});
                    res.end(JSON.stringify(v.ok ? {echo: parsed} : {statusCode: '401', msg: 'invalid federation signature'}));
                }, () => res.end());
            });
        });
        await new Promise<void>((resolve) => {
            server?.listen(0, '127.0.0.1', () => resolve());
        });

        const port = (server.address() as AddressInfo).port;
        const peer: Peer = {id: 'b', url: `http://127.0.0.1:${port}`, enabled: true, entryTypes: null, tlsInsecure: false, keyIn: KEY_BA, keyOut: KEY_AB};
        const transport = new HttpFederationTransport('a', 2000);

        expect(federationPath(FederationEndpoint.step)).toBe('/json/v1/federation/step');
        expect(await transport.send(peer, FederationEndpoint.step, {text: 'grüße 😀', n: 1.5})).toEqual({echo: {text: 'grüße 😀', n: 1.5}});
        await expect(transport.send({...peer, keyOut: KEY_BA}, FederationEndpoint.step, {})).rejects.toThrow(/HTTP 401 invalid federation signature/u);
        await expect(transport.send({...peer, keyOut: null}, FederationEndpoint.step, {})).rejects.toThrow(/no outgoing key/u);
        expect(received[0]).toEqual({ok: true, node: 'a'});
    });
});