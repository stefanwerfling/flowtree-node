import {ClusterEvents, DBHelper} from '@stefanwerfling/figtree';
import type {PeerSaveRequest} from 'flowtree-node-schemas';
import {PeerEntity} from '../Db/Entities/PeerEntity.js';
import {VaultCrypto} from '../Engine/VaultCrypto.js';
import {FederationSigner} from '../Federation/FederationSigner.js';
import type {Peer, PeerSource} from '../Federation/Peer.js';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';

/**
 * Stored peer without keys (API).
 */
export type PeerRow = {
    id: string;
    url: string;
    enabled: boolean;
    entryTypes: string[] | null;
    tlsInsecure: boolean;
    hasKeyIn: boolean;
    hasKeyOut: boolean;
    created: number;
    updated: number;
};

/**
 * Federation peers: stored in MariaDB with encrypted keys, kept decrypted in memory on every worker (the signature
 * check and the router need them synchronously). reload() after changes, on all workers via ClusterEvents.
 */
export class PeerService implements PeerSource {

    /**
     * Peers changed: reload on every worker.
     */
    public static readonly CHANNEL = 'flowtree:peers';

    protected static _instance: PeerService | null = null;

    protected _crypto: VaultCrypto;

    protected _peers: Map<string, Peer> = new Map<string, Peer>();

    protected _listeners: ((peers: readonly Peer[]) => void)[] = [];

    /**
     * Constructor.
     * @param {VaultCrypto} crypto
     */
    public constructor(crypto: VaultCrypto) {
        this._crypto = crypto;
    }

    /**
     * Service of this process (created on first use with the vault key of the config).
     * @returns {PeerService}
     */
    public static getInstance(): PeerService {
        PeerService._instance ??= new PeerService(VaultCrypto.fromSecret(FlowtreeNodeConfig.options().vault_key ?? ''));

        return PeerService._instance;
    }

    /**
     * Normalized base URL.
     * @param {string} url
     * @returns {string}
     * @throws {Error} invalid
     */
    public static normalizeUrl(url: string): string {
        let parsed: URL;

        try {
            parsed = new URL(url.trim());
        } catch {
            throw new Error(`peer url "${url}" is not a URL`);
        }

        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            throw new Error('peer url: http or https only');
        }

        if (parsed.search !== '' || parsed.hash !== '' || parsed.username !== '' || parsed.password !== '') {
            throw new Error('peer url: no query, fragment or credentials');
        }

        return parsed.toString().replace(/\/+$/u, '');
    }

    /**
     * Listen for reloads.
     * @param {Function} listener
     */
    public onChange(listener: (peers: readonly Peer[]) => void): void {
        this._listeners.push(listener);
    }

    /**
     * Load all peers (decrypts the keys).
     */
    public async reload(): Promise<void> {
        const rows = await (await DBHelper.getRepository(PeerEntity)).find();
        const peers = new Map<string, Peer>();

        for (const row of rows) {
            peers.set(row.id, {
                id: row.id,
                url: row.url,
                enabled: row.enabled,
                entryTypes: row.entryTypes === null ? null : JSON.parse(row.entryTypes) as string[],
                tlsInsecure: row.tlsInsecure,
                keyIn: row.keyInEnc === null ? null : this._crypto.decrypt(PeerService._aad(row.id, 'in'), row.keyInEnc) as string,
                keyOut: row.keyOutEnc === null ? null : this._crypto.decrypt(PeerService._aad(row.id, 'out'), row.keyOutEnc) as string
            });
        }

        this._peers = peers;

        const list = [...peers.values()];

        for (const listener of this._listeners) {
            listener(list);
        }
    }

    public peer(id: string): Peer | null {
        return this._peers.get(id) ?? null;
    }

    public peers(): readonly Peer[] {
        return [...this._peers.values()];
    }

    /**
     * Incoming key of an enabled peer.
     * @param {string} id
     * @returns {string|null}
     */
    public keyIn(id: string): string | null {
        const peer = this._peers.get(id);

        return peer?.enabled === true ? peer.keyIn : null;
    }

    /**
     * Stored peers without keys.
     * @returns {Promise<PeerRow[]>}
     */
    public async list(): Promise<PeerRow[]> {
        const rows = await (await DBHelper.getRepository(PeerEntity)).find({order: {id: 'ASC'}});

        return rows.map((r: PeerEntity): PeerRow => ({
            id: r.id,
            url: r.url,
            enabled: r.enabled,
            entryTypes: r.entryTypes === null ? null : JSON.parse(r.entryTypes) as string[],
            tlsInsecure: r.tlsInsecure,
            hasKeyIn: r.keyInEnc !== null,
            hasKeyOut: r.keyOutEnc !== null,
            created: r.created,
            updated: r.updated
        }));
    }

    /**
     * Create or update (keys write only, kept without).
     * @param {PeerSaveRequest} data
     * @param {string} self id of this node
     * @throws {Error} validation
     */
    public async save(data: PeerSaveRequest, self: string): Promise<void> {
        if (!/^[A-Za-z0-9._:-]{1,128}$/u.test(data.id)) {
            throw new Error('peer id: 1-128 characters of A-Z a-z 0-9 . _ : -');
        }

        if (data.id === self) {
            throw new Error('a node can not be its own peer');
        }

        for (const key of [data.keyIn, data.keyOut]) {
            if (key !== undefined && key.length < FederationSigner.MIN_KEY_LENGTH) {
                throw new Error(`peer keys need at least ${FederationSigner.MIN_KEY_LENGTH} characters`);
            }
        }

        if (data.keyIn !== undefined && data.keyIn === data.keyOut) {
            throw new Error('use different keys for both directions');
        }

        const repository = await DBHelper.getRepository(PeerEntity);
        let row = await repository.findOne({where: {id: data.id}});
        const now = Date.now();

        if (row === null) {
            row = new PeerEntity();
            row.id = data.id;
            row.created = now;
            row.keyInEnc = null;
            row.keyOutEnc = null;
        }

        row.url = PeerService.normalizeUrl(data.url);
        row.enabled = data.enabled;
        row.entryTypes = data.entryTypes === null ? null : JSON.stringify([...new Set(data.entryTypes.map((t: string): string => t.trim()).filter((t: string): boolean => t !== ''))]);
        row.tlsInsecure = data.tlsInsecure;

        if (data.keyIn !== undefined) {
            row.keyInEnc = this._crypto.encrypt(PeerService._aad(data.id, 'in'), data.keyIn);
        }

        if (data.keyOut !== undefined) {
            row.keyOutEnc = this._crypto.encrypt(PeerService._aad(data.id, 'out'), data.keyOut);
        }

        row.updated = now;
        await repository.save(row);
        PeerService.changed();
    }

    /**
     * Delete.
     * @param {string} id
     */
    public async delete(id: string): Promise<void> {
        await (await DBHelper.getRepository(PeerEntity)).delete({id: id});
        PeerService.changed();
    }

    /**
     * Tell all workers to reload.
     */
    public static changed(): void {
        ClusterEvents.emitSafe(PeerService.CHANNEL, {});
    }

    /**
     * Associated data of a key (binds the ciphertext to peer + direction; "#" and "/" never occur in credential ids).
     * @param {string} id
     * @param {string} direction
     * @returns {string}
     */
    protected static _aad(id: string, direction: 'in' | 'out'): string {
        return `#peer/${id}/${direction}`;
    }

}