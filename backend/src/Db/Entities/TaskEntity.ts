import {BaseEntity, Column, Entity, Index, PrimaryColumn} from 'typeorm';
import {NumberTransformer} from '../NumberTransformer.js';

/**
 * User task of a waiting token (index for lists, claim, audit). Synced by TaskIndex on every process save.
 */
@Entity({name: 'task'})
@Index('uniq_task_token', ['processId', 'tokenId', 'created'], {unique: true})
export class TaskEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 36})
    public id!: string;

    @Column({type: 'varchar', length: 64, name: 'process_id'})
    public processId!: string;

    @Column({type: 'varchar', length: 64, name: 'token_id'})
    public tokenId!: string;

    @Column({type: 'varchar', length: 128, name: 'entry_id'})
    public entryId!: string;

    @Index('idx_task_workflow')
    @Column({type: 'varchar', length: 128, name: 'workflow_id'})
    public workflowId!: string;

    @Column({type: 'varchar', length: 128, nullable: true})
    public tenant!: string | null;

    @Column({type: 'varchar', length: 255})
    public title!: string;

    @Column({type: 'varchar', length: 8})
    public priority!: string;

    @Index('idx_task_due')
    @Column({type: 'bigint', nullable: true, transformer: NumberTransformer})
    public due!: number | null;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public created!: number;

    @Index('idx_task_status')
    @Column({type: 'varchar', length: 16})
    public status!: string;

    @Index('idx_task_claimed')
    @Column({type: 'varchar', length: 36, nullable: true, name: 'claimed_by'})
    public claimedBy!: string | null;

    @Column({type: 'bigint', nullable: true, name: 'claimed_at', transformer: NumberTransformer})
    public claimedAt!: number | null;

    /**
     * Set with the submission (before the process continues), kept when the task is done.
     */
    @Column({type: 'varchar', length: 36, nullable: true, name: 'completed_by'})
    public completedBy!: string | null;

    @Column({type: 'bigint', nullable: true, name: 'completed_at', transformer: NumberTransformer})
    public completedAt!: number | null;

    @Column({type: 'varchar', length: 64, nullable: true})
    public outcome!: string | null;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public updated!: number;

}