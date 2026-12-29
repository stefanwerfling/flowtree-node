import {BaseEntity, Column, Entity, PrimaryColumn} from 'typeorm';
import {BoolTransformer, NumberTransformer} from '../NumberTransformer.js';

/**
 * Federation peer: another flowtree node. One key per direction, both AES-256-GCM encrypted (VaultCrypto) because
 * HMAC needs the plain key on both sides.
 */
@Entity({name: 'peer'})
export class PeerEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 128})
    public id!: string;

    @Column({type: 'varchar', length: 512})
    public url!: string;

    @Column({type: 'tinyint', transformer: BoolTransformer})
    public enabled!: boolean;

    /**
     * JSON array of entry types the peer may run here, null = all.
     */
    @Column({type: 'text', name: 'entry_types', nullable: true})
    public entryTypes!: string | null;

    @Column({type: 'tinyint', name: 'tls_insecure', transformer: BoolTransformer})
    public tlsInsecure!: boolean;

    /**
     * Key of requests from the peer (encrypted), null = not set.
     */
    @Column({type: 'text', name: 'key_in_enc', nullable: true})
    public keyInEnc!: string | null;

    /**
     * Key of requests to the peer (encrypted), null = not set.
     */
    @Column({type: 'text', name: 'key_out_enc', nullable: true})
    public keyOutEnc!: string | null;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public created!: number;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public updated!: number;

}