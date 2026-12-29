import {BaseEntity, Column, Entity, Index, PrimaryGeneratedColumn} from 'typeorm';

/**
 * Query index of the tokens of a process (where are tokens, why do they stop). Rewritten on every save.
 */
@Entity({name: 'process_token'})
export class ProcessTokenEntity extends BaseEntity {

    @PrimaryGeneratedColumn()
    public id!: number;

    @Index('idx_process_token_process')
    @Column({type: 'varchar', length: 64, name: 'process_id'})
    public processId!: string;

    @Column({type: 'varchar', length: 64, name: 'token_id'})
    public tokenId!: string;

    @Index('idx_process_token_entry')
    @Column({type: 'varchar', length: 128})
    public entry!: string;

    @Column({type: 'varchar', length: 16})
    public status!: string;

    @Index('idx_process_token_reason')
    @Column({type: 'varchar', length: 32, nullable: true})
    public reason!: string | null;

}