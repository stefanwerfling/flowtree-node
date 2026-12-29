/**
 * Federation peer in memory (with plain keys — never logged or returned by the API).
 */
export type Peer = {
    readonly id: string;

    /**
     * Base URL without trailing slash.
     */
    readonly url: string;
    readonly enabled: boolean;

    /**
     * Entry types the peer may run on this node, null = all.
     */
    readonly entryTypes: readonly string[] | null;
    readonly tlsInsecure: boolean;
    readonly keyIn: string | null;
    readonly keyOut: string | null;
};

/**
 * Source of the configured peers.
 */
export type PeerSource = {
    peer(id: string): Peer | null;
    peers(): readonly Peer[];
};