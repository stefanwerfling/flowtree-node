import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';

/**
 * Signature headers of a federation request.
 */
export type FederationHeaders = {
    'x-flowtree-node': string;
    'x-flowtree-timestamp': string;
    'x-flowtree-nonce': string;
    'x-flowtree-signature': string;
};

/**
 * Remembers nonces for the replay protection.
 */
export type NonceCache = {

    /**
     * Store the nonce.
     * @returns {Promise<boolean>} false: seen before (replay)
     */
    remember(nonce: string, ttlMs: number): Promise<boolean>;
};

/**
 * Result of verify().
 */
export type VerifyResult = {ok: true; node: string;} | {ok: false; reason: string;};

/**
 * FederationSigner - HMAC-SHA256 request signatures between nodes (on top of TLS): one key per direction and node
 * pair. Signed: version, sender, receiver, timestamp, nonce, method, path and the SHA-256 of the body. The body is
 * the JSON text as sent (JSON.stringify of the parsed body gives the same text for every JSON.stringify sender).
 * Replay protection: timestamp window + nonce cache.
 */
export class FederationSigner {

    public static readonly VERSION = 'v1';

    /**
     * Allowed clock skew (ms) in both directions.
     */
    public static readonly MAX_SKEW_MS = 300_000;

    public static readonly MIN_KEY_LENGTH = 32;

    /**
     * Random key (base64url, 32 bytes).
     * @returns {string}
     */
    public static generateKey(): string {
        return randomBytes(32).toString('base64url');
    }

    /**
     * Signature of a request.
     * @param {string} key
     * @param {string} from sender node
     * @param {string} to receiver node
     * @param {string} timestamp unix ms
     * @param {string} nonce
     * @param {string} method
     * @param {string} path
     * @param {string} body
     * @returns {string}
     */
    public static signature(key: string, from: string, to: string, timestamp: string, nonce: string, method: string, path: string, body: string): string {
        const bodyHash = createHash('sha256').update(body, 'utf8').digest('hex');

        return createHmac('sha256', key)
        .update([FederationSigner.VERSION, from, to, timestamp, nonce, method.toUpperCase(), path, bodyHash].join('\n'), 'utf8')
        .digest('base64url');
    }

    /**
     * Headers for a request.
     * @param {string} key
     * @param {string} from
     * @param {string} to
     * @param {string} method
     * @param {string} path
     * @param {string} body
     * @param {number} now
     * @returns {FederationHeaders}
     */
    public static sign(key: string, from: string, to: string, method: string, path: string, body: string, now: number = Date.now()): FederationHeaders {
        const timestamp = String(now);
        const nonce = randomBytes(16).toString('base64url');

        return {
            'x-flowtree-node': from,
            'x-flowtree-timestamp': timestamp,
            'x-flowtree-nonce': nonce,
            'x-flowtree-signature': FederationSigner.signature(key, from, to, timestamp, nonce, method, path, body)
        };
    }

    /**
     * Verify a request.
     * @param {Record<string, unknown>} headers request headers (lower case names)
     * @param {string} self id of this (the receiving) node
     * @param {Function} keyOf incoming key of a sender, null = unknown / disabled peer
     * @param {string} method
     * @param {string} path
     * @param {string} body
     * @param {NonceCache} nonces
     * @param {number} now
     * @returns {Promise<VerifyResult>}
     */
    public static async verify(
        headers: Record<string, unknown>,
        self: string,
        keyOf: (node: string) => string | null,
        method: string,
        path: string,
        body: string,
        nonces: NonceCache,
        now: number = Date.now()
    ): Promise<VerifyResult> {
        const node = headers['x-flowtree-node'];
        const timestamp = headers['x-flowtree-timestamp'];
        const nonce = headers['x-flowtree-nonce'];
        const signature = headers['x-flowtree-signature'];

        if (typeof node !== 'string' || typeof timestamp !== 'string' || typeof nonce !== 'string' || typeof signature !== 'string') {
            return {ok: false, reason: 'signature headers missing'};
        }

        const key = keyOf(node);

        if (key === null) {
            return {ok: false, reason: `unknown or disabled peer "${node}"`};
        }

        const at = Number(timestamp);

        if (!/^\d{1,16}$/u.test(timestamp) || Math.abs(now - at) > FederationSigner.MAX_SKEW_MS) {
            return {ok: false, reason: 'timestamp outside the allowed window'};
        }

        if (!/^[A-Za-z0-9_-]{16,64}$/u.test(nonce)) {
            return {ok: false, reason: 'invalid nonce'};
        }

        const expected = Buffer.from(FederationSigner.signature(key, node, self, timestamp, nonce, method, path, body));
        const given = Buffer.from(signature);

        if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
            return {ok: false, reason: 'invalid signature'};
        }

        // only valid requests use up a nonce
        if (!await nonces.remember(`${node}:${nonce}`, 2 * FederationSigner.MAX_SKEW_MS)) {
            return {ok: false, reason: 'replayed request'};
        }

        return {ok: true, node: node};
    }

}