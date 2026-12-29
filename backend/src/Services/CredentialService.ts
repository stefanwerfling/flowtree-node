import {DBHelper} from '@stefanwerfling/figtree';
import type {CredentialEntry, CredentialSaveRequest} from 'flowtree-node-schemas';
import {CredentialEntity} from '../Db/Entities/CredentialEntity.js';
import {VaultCrypto} from '../Engine/VaultCrypto.js';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {EventHub} from './EventHub.js';

/**
 * Credential administration (values are write only).
 */
export class CredentialService {

    protected static _crypto: VaultCrypto | null = null;

    /**
     * All credentials without values.
     * @returns {Promise<CredentialEntry[]>}
     */
    public static async list(): Promise<CredentialEntry[]> {
        const rows = await (await DBHelper.getRepository(CredentialEntity)).find({
            select: {id: true, type: true, name: true, tenants: true, created: true, updated: true},
            order: {id: 'ASC'}
        });

        return rows.map((r: CredentialEntity): CredentialEntry => ({
            id: r.id,
            type: r.type,
            name: r.name,
            tenants: r.tenants === null ? null : JSON.parse(r.tenants) as string[],
            created: r.created,
            updated: r.updated
        }));
    }

    /**
     * Create or update.
     * @param {CredentialSaveRequest} data
     * @throws {Error} validation
     */
    public static async save(data: CredentialSaveRequest): Promise<void> {
        if (!/^[A-Za-z0-9._:-]{1,128}$/u.test(data.id)) {
            throw new Error('credential id: 1-128 characters of A-Z a-z 0-9 . _ : -');
        }

        if (data.type.trim() === '') {
            throw new Error('credential type is empty');
        }

        const repository = await DBHelper.getRepository(CredentialEntity);
        let row = await repository.findOne({where: {id: data.id}});
        const now = Date.now();

        if (row === null) {
            if (data.value === undefined) {
                throw new Error('a new credential needs a value');
            }

            row = new CredentialEntity();
            row.id = data.id;
            row.created = now;
        }

        if (data.value !== undefined) {
            row.valueEnc = CredentialService._vault().encrypt(data.id, data.value);
        }

        row.type = data.type.trim();
        row.name = data.name;
        row.tenants = data.tenants === null ? null : JSON.stringify(data.tenants);
        row.updated = now;

        await repository.save(row);
        EventHub.credentials();
    }

    /**
     * Delete.
     * @param {string} id
     */
    public static async delete(id: string): Promise<void> {
        await (await DBHelper.getRepository(CredentialEntity)).delete({id: id});
        EventHub.credentials();
    }

    /**
     * Vault crypto from the config.
     * @returns {VaultCrypto}
     */
    protected static _vault(): VaultCrypto {
        CredentialService._crypto ??= VaultCrypto.fromSecret(FlowtreeNodeConfig.options().vault_key ?? '');

        return CredentialService._crypto;
    }

}