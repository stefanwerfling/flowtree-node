import {
    type CredentialProvider,
    type CredentialRef,
    type EntryHandlerRegistry,
    Logger,
    type NodeHeartbeat,
    type NodeHello,
    type NodeInfo,
    PlacementRouter,
    Protocol,
    type RemoteStepResult,
    SchemaNodeHello,
    StepExecutor
} from '@stefanwerfling/flowtree';
import {FederationReceiver} from './FederationReceiver.js';
import {FederationRemoteExecutor} from './FederationRemoteExecutor.js';
import {FederationEndpoint, type FederationTransport} from './FederationTransport.js';
import type {Peer, PeerSource} from './Peer.js';
import {PeerDirectory} from './PeerDirectory.js';

/**
 * Announcement / cancel that every worker of this node applies (ClusterEvents in flowtree-node).
 */
export type FederationEvent =
    {kind: 'hello'; at: number; hello: NodeHello;} |
    {kind: 'heartbeat'; at: number; beat: NodeHeartbeat;} |
    {kind: 'cancel'; from: string; request: string;};

/**
 * Options of Federation.
 */
export type FederationOptions = {
    self: string;
    version: string;
    peers: PeerSource;
    handlers: EntryHandlerRegistry;
    credentials: CredentialProvider & {list(): readonly CredentialRef[];};
    transport: FederationTransport;

    /**
     * Owner side: apply a step result (ProcessEngine.complete()).
     */
    complete: (result: RemoteStepResult) => Promise<boolean>;

    /**
     * Deliver an event to every worker of this node (including this one).
     */
    broadcast: (event: FederationEvent) => void;
    labels?: Record<string, string>;

    /**
     * Load 0..1 of this node.
     */
    load?: () => number;
    staleMs?: number;
    maxRunning?: number;
    peerRate?: number;
    peerBurst?: number;
    resultDelays?: readonly number[];
    now?: () => number;
    logger?: Logger;
};

/**
 * Federation of one node: PeerDirectory + PlacementRouter (where steps run), FederationRemoteExecutor (send steps),
 * FederationReceiver (steps of peers, results, announcements) and the hello exchange. Transport and broadcast are
 * injected (HTTP + ClusterEvents in flowtree-node, direct calls in tests).
 */
export class Federation {

    public readonly directory: PeerDirectory;

    public readonly router: PlacementRouter;

    public readonly executor: FederationRemoteExecutor;

    public readonly receiver: FederationReceiver;

    protected _options: FederationOptions;

    protected _now: () => number;

    protected _logger: Logger;

    /**
     * Constructor.
     * @param {FederationOptions} options
     */
    public constructor(options: FederationOptions) {
        this._options = options;
        this._now = options.now ?? Date.now;
        this._logger = options.logger ?? Logger.getChildLogger('Federation');
        this.directory = new PeerDirectory(options.self, (): NodeInfo => this.selfInfo(), options.peers, options.staleMs ?? 60_000, this._now);
        this.router = new PlacementRouter(this.directory);
        this.executor = new FederationRemoteExecutor(options.peers, options.transport);
        this.receiver = new FederationReceiver({
            executor: new StepExecutor({node: options.self, handlers: options.handlers, credentials: options.credentials, now: this._now}),
            transport: options.transport,
            complete: options.complete,
            canRun: (type: string, version: number): boolean => options.handlers.resolve(type, version) !== null,
            maxRunning: options.maxRunning,
            peerRate: options.peerRate,
            peerBurst: options.peerBurst,
            now: this._now,
            resultDelays: options.resultDelays,
            logger: this._logger
        });
    }

    /**
     * Entry types + versions of this node.
     * @returns {Record<string, number[]>}
     */
    public handlerMap(): Record<string, number[]> {
        const map: Record<string, number[]> = {};

        for (const handler of this._options.handlers.list()) {
            map[handler.type] ??= this._options.handlers.versions(handler.type);
        }

        return map;
    }

    /**
     * This node for the router.
     * @returns {NodeInfo}
     */
    public selfInfo(): NodeInfo {
        return {
            id: this._options.self,
            handlers: this.handlerMap(),
            credentials: this._options.credentials.list().map((c: CredentialRef): string => c.id),
            labels: this._options.labels ?? {},
            load: this._options.load?.() ?? 0
        };
    }

    /**
     * Hello of this node.
     * @returns {NodeHello}
     */
    public hello(): NodeHello {
        return {
            protocol: Protocol.VERSION,
            node: this._options.self,
            version: this._options.version,
            handlers: Object.entries(this.handlerMap()).map(([type, versions]: [string, number[]]) => ({type: type, versions: versions})),
            credentials: [...this._options.credentials.list()],
            labels: {...this._options.labels ?? {}},
            limits: {maxConcurrency: this._options.maxRunning ?? 16},
            load: this._options.load?.() ?? 0
        };
    }

    /**
     * Apply an event (on every worker).
     * @param {FederationEvent} event
     */
    public apply(event: FederationEvent): void {
        switch (event.kind) {
            case 'hello':
                this.directory.hello(event.hello, event.at);
                break;

            case 'heartbeat':
                this.directory.heartbeat(event.beat, event.at);
                break;

            case 'cancel':
                this.receiver.cancel(event.from, event.request);
                break;
        }
    }

    /**
     * Incoming hello of a peer: broadcast it, answer with the own hello.
     * @param {Peer} peer
     * @param {unknown} data
     * @returns {NodeHello}
     */
    public onHello(peer: Peer, data: unknown): NodeHello {
        this._options.broadcast({kind: 'hello', at: this._now(), hello: this.receiver.hello(peer, data)});

        return this.hello();
    }

    /**
     * Incoming heartbeat of a peer.
     * @param {Peer} peer
     * @param {unknown} data
     */
    public onHeartbeat(peer: Peer, data: unknown): void {
        this._options.broadcast({kind: 'heartbeat', at: this._now(), beat: this.receiver.heartbeat(peer, data)});
    }

    /**
     * Incoming cancel of a peer (the step may run on any worker).
     * @param {Peer} peer
     * @param {unknown} data
     */
    public onCancel(peer: Peer, data: unknown): void {
        this._options.broadcast({kind: 'cancel', from: peer.id, request: this.receiver.cancelRequest(peer, data)});
    }

    /**
     * Send the own hello to every enabled peer with an outgoing key; the answers (their hellos) are applied too.
     * @returns {Promise<string[]>} peers that answered
     */
    public async announce(): Promise<string[]> {
        const hello = this.hello();
        const peers = this._options.peers.peers().filter((p: Peer): boolean => p.enabled && p.keyOut !== null);
        const answered: string[] = [];

        await Promise.all(peers.map(async(peer: Peer): Promise<void> => {
            try {
                const reply = Protocol.assert(SchemaNodeHello, await this._options.transport.send(peer, FederationEndpoint.hello, hello), 'node hello');

                if (reply.node !== peer.id) {
                    throw new Error(`answered as "${reply.node}"`);
                }

                this._options.broadcast({kind: 'hello', at: this._now(), hello: reply});
                answered.push(peer.id);
            } catch (e) {
                this._logger.warning(`federation: hello to "${peer.id}" failed: ${e instanceof Error ? e.message : String(e)}`);
            }
        }));

        return answered.sort();
    }

}