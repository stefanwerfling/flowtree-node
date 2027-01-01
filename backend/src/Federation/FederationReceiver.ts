import {
    Logger,
    Protocol,
    type RemoteStepRequest,
    type RemoteStepResult,
    SchemaNodeHeartbeat,
    SchemaNodeHello,
    SchemaRemoteCancel,
    SchemaRemoteStepRequest,
    SchemaRemoteStepResult,
    type NodeHeartbeat,
    type NodeHello,
    type StepExecutor
} from '@stefanwerfling/flowtree';
import {FederationRejection} from './FederationRejection.js';
import {FederationEndpoint, type FederationTransport} from './FederationTransport.js';
import type {Peer} from './Peer.js';

/**
 * Options of FederationReceiver.
 */
export type FederationReceiverOptions = {

    /**
     * Runs steps of peers with the handlers + vault of this node.
     */
    executor: StepExecutor;
    transport: FederationTransport;

    /**
     * Owner side: apply a step result (ProcessEngine.complete()).
     */
    complete: (result: RemoteStepResult) => Promise<boolean>;

    /**
     * Handler of type + version is registered here.
     */
    canRun: (type: string, version: number) => boolean;

    /**
     * Steps of peers running at the same time (per worker), default 16.
     */
    maxRunning?: number;

    /**
     * Steps per second a peer may send to this worker (token bucket), default 50; burst default 2 x rate.
     */
    peerRate?: number;
    peerBurst?: number;
    now?: () => number;

    /**
     * Delays (ms) of the attempts to deliver a result, default 0, 1 s, 4 s, 15 s, 60 s.
     */
    resultDelays?: readonly number[];
    logger?: Logger;
};

/**
 * FederationReceiver - handles the messages of authenticated peers (the route verified the signature):
 * - hello / heartbeat: validated, the caller applies them to the PeerDirectory of every worker
 * - step: validated + scope checked (owner = sender, entry type allowed for the peer, handler present), accepted at
 *   once, executed in the background; the result goes back to the owner (/federation/result, with retries)
 * - result: owner side, the executing node must be the sender
 * - cancel: aborts a running step (ctx.signal of the handler), its result is not delivered
 * Limits per worker: maxRunning steps at the same time, peerRate / peerBurst steps per second and peer (429).
 */
export class FederationReceiver {

    protected _options: FederationReceiverOptions;

    protected _logger: Logger;

    /**
     * Request id -> sender + abort, running steps of peers on this worker.
     */
    protected _running: Map<string, {peer: string; abort: AbortController;}> = new Map<string, {peer: string; abort: AbortController;}>();

    /**
     * Token buckets per peer.
     */
    protected _buckets: Map<string, {tokens: number; at: number;}> = new Map<string, {tokens: number; at: number;}>();

    protected _pending: Set<Promise<void>> = new Set<Promise<void>>();

    /**
     * Constructor.
     * @param {FederationReceiverOptions} options
     */
    public constructor(options: FederationReceiverOptions) {
        this._options = options;
        this._logger = options.logger ?? Logger.getChildLogger('FederationReceiver');
    }

    /**
     * Running steps of peers.
     * @returns {number}
     */
    public running(): number {
        return this._running.size;
    }

    /**
     * Validate a hello of the peer.
     * @param {Peer} peer
     * @param {unknown} data
     * @returns {NodeHello}
     */
    public hello(peer: Peer, data: unknown): NodeHello {
        const hello = this._assert(() => Protocol.assert(SchemaNodeHello, data, 'node hello'));

        this._sameNode(peer, hello.node, 'hello');

        return hello;
    }

    /**
     * Validate a heartbeat of the peer.
     * @param {Peer} peer
     * @param {unknown} data
     * @returns {NodeHeartbeat}
     */
    public heartbeat(peer: Peer, data: unknown): NodeHeartbeat {
        const beat = this._assert(() => Protocol.assert(SchemaNodeHeartbeat, data, 'node heartbeat'));

        this._sameNode(peer, beat.node, 'heartbeat');

        return beat;
    }

    /**
     * Accept a step of the peer and run it in the background.
     * @param {Peer} peer
     * @param {unknown} data
     * @returns {string} request id
     */
    public step(peer: Peer, data: unknown): string {
        const request = this._assert(() => Protocol.assert(SchemaRemoteStepRequest, data, 'remote step request'));

        this._sameNode(peer, request.owner, 'step owner');

        if (peer.entryTypes !== null && !peer.entryTypes.includes(request.entry.type)) {
            throw new FederationRejection(403, `peer "${peer.id}" may not run entry type "${request.entry.type}" here`);
        }

        if (!this._options.canRun(request.entry.type, request.entry.typeVersion)) {
            throw new FederationRejection(400, `no handler for "${request.entry.type}" version ${request.entry.typeVersion} on this node`);
        }

        if (this._running.has(request.request)) {
            throw new FederationRejection(409, `request ${request.request} is already running`);
        }

        if (this._running.size >= (this._options.maxRunning ?? 16)) {
            throw new FederationRejection(503, 'too many running steps');
        }

        if (!this._take(peer.id)) {
            throw new FederationRejection(429, `peer "${peer.id}" sends steps faster than ${this._options.peerRate ?? 50}/s`);
        }

        const abort = new AbortController();

        this._running.set(request.request, {peer: peer.id, abort: abort});

        const job = this._run(peer, request, abort.signal).finally(() => {
            this._running.delete(request.request);
            this._pending.delete(job);
        });

        this._pending.add(job);

        return request.request;
    }

    /**
     * Owner side: result of a step that ran on the peer.
     * @param {Peer} peer
     * @param {unknown} data
     * @returns {Promise<boolean>} false: late / unknown answer
     */
    public async result(peer: Peer, data: unknown): Promise<boolean> {
        const result = this._assert(() => Protocol.assert(SchemaRemoteStepResult, data, 'remote step result'));

        this._sameNode(peer, result.node, 'result node');

        return this._options.complete(result);
    }

    /**
     * Validate a cancel of the peer.
     * @param {Peer} _peer
     * @param {unknown} data
     * @returns {string} request id
     */
    public cancelRequest(_peer: Peer, data: unknown): string {
        return this._assert(() => Protocol.assert(SchemaRemoteCancel, data, 'remote cancel')).request;
    }

    /**
     * Drop the result of a running step (any worker may get the cancel: call it on all).
     * @param {string} peerId sender of the cancel
     * @param {string} request
     * @returns {boolean} running here
     */
    public cancel(peerId: string, request: string): boolean {
        const running = this._running.get(request);

        if (running?.peer !== peerId) {
            return false;
        }

        running.abort.abort(new Error(`cancelled by "${peerId}"`));

        return true;
    }

    /**
     * Wait for the running steps and result deliveries (shutdown, tests).
     */
    public async idle(): Promise<void> {
        while (this._pending.size > 0) {
            // eslint-disable-next-line no-await-in-loop -- until nothing is pending
            await Promise.allSettled([...this._pending]);
        }
    }

    /**
     * Execute and deliver the result.
     * @param {Peer} peer
     * @param {RemoteStepRequest} request
     */
    protected async _run(peer: Peer, request: RemoteStepRequest, signal: AbortSignal): Promise<void> {
        const result = await this._options.executor.execute(request, {signal: signal});
        const delays = this._options.resultDelays ?? [0, 1000, 4000, 15_000, 60_000];

        for (const [attempt, delay] of delays.entries()) {
            // eslint-disable-next-line no-await-in-loop -- delivery attempts one after another
            await FederationReceiver._sleep(delay);

            if (signal.aborted) {
                this._logger.info(`federation: result of ${request.request} for "${peer.id}" dropped (cancelled)`);
                return;
            }

            try {
                // eslint-disable-next-line no-await-in-loop -- delivery attempts one after another
                await this._options.transport.send(peer, FederationEndpoint.result, result);
                return;
            } catch (e) {
                this._logger.warning(`federation: result of ${request.request} to "${peer.id}" (attempt ${attempt + 1}/${delays.length}) failed: ${e instanceof Error ? e.message : String(e)}`);
            }
        }

        this._logger.severe(`federation: result of ${request.request} (process ${request.process}) could not be delivered to "${peer.id}"`);
    }

    /**
     * Take a token of the bucket of a peer.
     * @param {string} peerId
     * @returns {boolean} false: rate exceeded
     */
    protected _take(peerId: string): boolean {
        const rate = this._options.peerRate ?? 50;
        const burst = this._options.peerBurst ?? rate * 2;
        const now = (this._options.now ?? Date.now)();
        const bucket = this._buckets.get(peerId) ?? {tokens: burst, at: now};

        const refill = (now - bucket.at) / 1000 * rate;

        bucket.tokens = Math.min(burst, bucket.tokens + refill);
        bucket.at = now;
        this._buckets.set(peerId, bucket);

        if (bucket.tokens < 1) {
            return false;
        }

        bucket.tokens -= 1;

        return true;
    }

    /**
     * Sender must be the node named in the message.
     * @param {Peer} peer
     * @param {string} node
     * @param {string} what
     */
    protected _sameNode(peer: Peer, node: string, what: string): void {
        if (peer.id !== node) {
            throw new FederationRejection(403, `${what} "${node}" is not the sender "${peer.id}"`);
        }
    }

    /**
     * Validation errors -> 400.
     * @param {Function} check
     * @returns {T}
     */
    protected _assert<T>(check: () => T): T {
        try {
            return check();
        } catch (e) {
            throw new FederationRejection(400, e instanceof Error ? e.message : String(e));
        }
    }

    /**
     * Sleep.
     * @param {number} ms
     * @returns {Promise<void>}
     */
    protected static async _sleep(ms: number): Promise<void> {
        if (ms <= 0) {
            return;
        }

        await new Promise<void>((resolve) => {
            setTimeout(resolve, ms);
        });
    }

}