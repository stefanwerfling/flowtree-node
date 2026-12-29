import {BaseEntity, Column, Entity, PrimaryColumn} from 'typeorm';
import {NumberTransformer} from '../NumberTransformer.js';

/**
 * Credential of the vault: the value is AES-256-GCM encrypted (VaultCrypto).
 */
@Entity({name: 'credential'})
export class CredentialEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 128})
    public id!: string;

    @Column({type: 'varchar', length: 64})
    public type!: string;

    @Column({type: 'varchar', length: 255})
    public name!: string;

    /**
     * JSON array of tenants, null = all.
     */
    @Column({type: 'text', nullable: true})
    public tenants!: string | null;

    /**
     * v1:<iv>:<tag>:<ciphertext> (base64).
     */
    @Column({type: 'text', name: 'value_enc'})
    public valueEnc!: string;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public created!: number;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public updated!: number;

}