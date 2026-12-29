import {DBHelper} from '@stefanwerfling/figtree';
import {type CredentialProvider, type CredentialRef, type CredentialScope, Secret} from '@stefanwerfling/flowtree';
import {CredentialEntity} from '../Db/Entities/CredentialEntity.js';
import type {VaultCrypto} from './VaultCrypto.js';

/**
 * Index entry (no value).
 */
type IndexEntry = {type: string; tenants: string[] | null;};

/**
 * Audit callback.
 */
export type VaultAudit = (ref: CredentialRef, scope: CredentialScope, granted: boolean, reason?: string) => void;

/**
 * Credential vault of the node: values AES-256-GCM encrypted in MariaDB, decrypted only in resolve() on the executing
 * node. has() is sync (router / compiler), so ids + types are kept in an index that reload() refreshes (after
 * changes, via ClusterEvents on all workers).
 */
export class VaultCredentialProvider implements CredentialProvider {

    protected _crypto: VaultCrypto;

    protected _index: Map<string, IndexEntry> = new Map<string, IndexEntry>();

    protected _audit: VaultAudit | null;

    /**
     * Constructor.
     * @param {VaultCrypto} crypto
     * @param {VaultAudit|null} audit
     */
    public constructor(crypto: VaultCrypto, audit: VaultAudit | null = null) {
        this._crypto = crypto;
        this._audit = audit;
    }

    /**
     * Load the index.
     */
    public async reload(): Promise<void> {
        const repository = await DBHelper.getRepository(CredentialEntity);
        const rows = await repository.find({select: {id: true, type: true, tenants: true}});
        const index = new Map<string, IndexEntry>();

        for (const row of rows) {
            index.set(row.id, {type: row.type, tenants: row.tenants === null ? null : JSON.parse(row.tenants) as string[]});
        }

        this._index = index;
    }

    public has(ref: CredentialRef): boolean {
        return this._index.get(ref.id)?.type === ref.type;
    }

    public list(): readonly CredentialRef[] {
        return [...this._index.entries()].map(([id, e]: [string, IndexEntry]): CredentialRef => ({id: id, type: e.type}));
    }

    public async resolve(ref: CredentialRef, scope: CredentialScope): Promise<Secret> {
        const deny = (reason: string): never => {
            this._audit?.(ref, scope, false, reason);
            throw new Error(`credential "${ref.id}" (${ref.type}) is not available on node "${scope.node}": ${reason}`);
        };

        const repository = await DBHelper.getRepository(CredentialEntity);
        const row = await repository.findOne({where: {id: ref.id}});

        if (row === null) {
            return deny('unknown');
        }

        if (row.type !== ref.type) {
            return deny(`type is ${row.type}`);
        }

        const tenants = row.tenants === null ? null : JSON.parse(row.tenants) as string[];

        if (tenants !== null && (scope.tenant === null || !tenants.includes(scope.tenant))) {
            return deny(`not allowed for tenant ${scope.tenant ?? '(none)'}`);
        }

        const value = this._crypto.decrypt(row.id, row.valueEnc);

        this._audit?.(ref, scope, true);

        return new Secret(value);
    }

}