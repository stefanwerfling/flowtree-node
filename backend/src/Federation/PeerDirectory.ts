import type {NodeDirectory, NodeHeartbeat, NodeHello, NodeInfo} from '@stefanwerfling/flowtree';
import type {PeerSource} from './Peer.js';

/**
 * Announced state of a peer.
 */
export type PeerAnnouncement = {
    seen: number;
    version: string;
    load: number;
    draining: boolean;
    handlers: Record<string, number[]>;
    credentials: string[];
    labels: Record<string, string>;
};

/**
 * PeerDirectory - NodeDirectory for the PlacementRouter: this node (live info) + the peers that announced themselves
 * (NodeHello, NodeHeartbeat) recently. Peers that are disabled, unknown or not seen within the stale time are left
 * out, so steps are never routed to them. nodes() is sync and cheap (called per routed step).
 */
export class PeerDirectory implements NodeDirectory {

    public readonly self: string;

    protected _selfInfo: () => NodeInfo;

    protected _peers: PeerSource;

    protected _staleMs: number;

    protected _now: () => number;

    protected _announced: Map<string, PeerAnnouncement> = new Map<string, PeerAnnouncement>();

    /**
     * Constructor.
     * @param {string} self
     * @param {Function} selfInfo info of this node
     * @param {PeerSource} peers configured peers
     * @param {number} staleMs
     * @param {Function} now
     */
    public constructor(self: string, selfInfo: () => NodeInfo, peers: PeerSource, staleMs: number, now: () => number = Date.now) {
        this.self = self;
        this._selfInfo = selfInfo;
        this._peers = peers;
        this._staleMs = staleMs;
        this._now = now;
    }

    /**
     * Apply a hello (full announcement).
     * @param {NodeHello} hello
     * @param {number} at
     */
    public hello(hello: NodeHello, at: number = this._now()): void {
        const handlers: Record<string, number[]> = {};

        for (const h of hello.handlers) {
            handlers[h.type] = [...h.versions];
        }

        this._announced.set(hello.node, {
            seen: at,
            version: hello.version,
            load: PeerDirectory._load(hello.load),
            draining: this._announced.get(hello.node)?.draining ?? false,
            handlers: handlers,
            credentials: hello.credentials.map((c): string => c.id),
            labels: {...hello.labels}
        });
    }

    /**
     * Apply a heartbeat (ignored before the first hello).
     * @param {NodeHeartbeat} beat
     * @param {number} at
     * @returns {boolean} false without a hello before
     */
    public heartbeat(beat: NodeHeartbeat, at: number = this._now()): boolean {
        const known = this._announced.get(beat.node);

        if (known === undefined) {
            return false;
        }

        known.seen = at;
        known.load = PeerDirectory._load(beat.load);
        known.draining = beat.draining === true;

        return true;
    }

    /**
     * Forget a peer.
     * @param {string} id
     */
    public forget(id: string): void {
        this._announced.delete(id);
    }

    /**
     * Announced state of a peer.
     * @param {string} id
     * @returns {PeerAnnouncement|null}
     */
    public announcement(id: string): PeerAnnouncement | null {
        return this._announced.get(id) ?? null;
    }

    /**
     * Peer announced itself within the stale time.
     * @param {string} id
     * @returns {boolean}
     */
    public online(id: string): boolean {
        const a = this._announced.get(id);

        return a !== undefined && this._now() - a.seen <= this._staleMs;
    }

    public nodes(): readonly NodeInfo[] {
        const list: NodeInfo[] = [this._selfInfo()];

        for (const [id, a] of this._announced) {
            const peer = this._peers.peer(id);

            if (peer !== null && peer.enabled && peer.keyOut !== null && id !== this.self && this.online(id)) {
                list.push({id: id, handlers: a.handlers, credentials: a.credentials, labels: a.labels, load: a.load, draining: a.draining});
            }
        }

        return list;
    }

    /**
     * Clamp a load value.
     * @param {number} load
     * @returns {number}
     */
    protected static _load(load: number): number {
        return Number.isFinite(load) ? Math.min(1, Math.max(0, load)) : 1;
    }

}