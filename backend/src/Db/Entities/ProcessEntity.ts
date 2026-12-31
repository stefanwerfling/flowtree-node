import {BaseEntity, Column, Entity, Index, PrimaryColumn} from 'typeorm';
import {NumberTransformer} from '../NumberTransformer.js';

/**
 * Stored process: the ProcessState JSON plus the columns the queries need.
 */
@Entity({name: 'process'})
export class ProcessEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 64})
    public id!: string;

    @Index('idx_process_workflow')
    @Column({type: 'varchar', length: 128, name: 'workflow_id'})
    public workflowId!: string;

    @Column({type: 'int'})
    public version!: number;

    @Index('idx_process_status')
    @Column({type: 'varchar', length: 16})
    public status!: string;

    @Column({type: 'varchar', length: 128, nullable: true})
    public tenant!: string | null;

    @Index('idx_process_parent')
    @Column({type: 'varchar', length: 64, nullable: true, name: 'parent_id'})
    public parentId!: string | null;

    @Index('idx_process_root')
    @Column({type: 'varchar', length: 64, nullable: true, name: 'root_id'})
    public rootId!: string | null;

    @Column({type: 'varchar', length: 128, nullable: true, name: 'trigger_source'})
    public triggerSource!: string | null;

    // user id of a start from the start page (state.meta.startedBy)
    @Index('idx_process_started_by')
    @Column({type: 'varchar', length: 36, nullable: true, name: 'started_by'})
    public startedBy!: string | null;

    @Index('idx_process_wake')
    @Column({type: 'bigint', nullable: true, name: 'wake_at', transformer: NumberTransformer})
    public wakeAt!: number | null;

    // summary for the list, filled on save (null for rows saved before)
    @Column({type: 'bigint', nullable: true, transformer: NumberTransformer})
    public began!: number | null;

    @Column({type: 'bigint', nullable: true, transformer: NumberTransformer})
    public ended!: number | null;

    @Column({type: 'bigint', name: 'run_time', default: 0, transformer: NumberTransformer})
    public runTime!: number;

    // entries reached (trace + token positions), null without run data
    @Column({type: 'int', nullable: true})
    public reached!: number | null;

    // first error message of a stopped token
    @Column({type: 'varchar', length: 512, nullable: true})
    public error!: string | null;

    @Column({type: 'int'})
    public revision!: number;

    @Column({type: 'int'})
    public tokens!: number;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public created!: number;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public updated!: number;

    @Column({type: 'longtext'})
    public state!: string;

}