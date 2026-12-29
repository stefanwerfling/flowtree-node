import {randomUUID} from 'node:crypto';
import type {RedisClient} from '@stefanwerfling/figtree';
import type {Lease} from '@stefanwerfling/flowtree';

/**
 * Process lease in Redis (SET NX PX + compare-and-set / compare-and-delete), valid for all workers and hosts on the
 * same Redis.
 */
export class RedisLease implements Lease {

    public readonly processId: string;

    public readonly token: string;

    protected _expiresAt: number;

    protected _client: RedisClient;

    protected _namespace: string;

    /**
     * Try to take a lease.
     * @param {RedisClient} client
     * @param {string} namespace
     * @param {string} processId
     * @param {number} ttlMs
     * @returns {Promise<RedisLease|null>}
     */
    public static async acquire(client: RedisClient, namespace: string, processId: string, ttlMs: number): Promise<RedisLease | null> {
        const token = randomUUID();
        const ok = await client.setIfAbsent(processId, token, namespace, ttlMs);

        return ok ? new RedisLease(client, namespace, processId, token, Date.now() + ttlMs) : null;
    }

    protected constructor(client: RedisClient, namespace: string, processId: string, token: string, expiresAt: number) {
        this._client = client;
        this._namespace = namespace;
        this.processId = processId;
        this.token = token;
        this._expiresAt = expiresAt;
    }

    public get expiresAt(): number {
        return this._expiresAt;
    }

    public async renew(ttlMs: number): Promise<boolean> {
        const ok = await this._client.compareAndSet(this.processId, this.token, this.token, this._namespace, ttlMs);

        if (ok) {
            this._expiresAt = Date.now() + ttlMs;
        }

        return ok;
    }

    public async release(): Promise<void> {
        await this._client.deleteIfEqual(this.processId, this.token, this._namespace);
    }

}