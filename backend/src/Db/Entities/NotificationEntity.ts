import {BaseEntity, Column, Entity, PrimaryColumn} from 'typeorm';
import {NumberTransformer} from '../NumberTransformer.js';

/**
 * Message of the Notify entry to one user.
 */
@Entity({name: 'notification'})
export class NotificationEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 36})
    public id!: string;

    @Column({type: 'varchar', length: 36, name: 'user_id'})
    public userId!: string;

    @Column({type: 'varchar', length: 255})
    public title!: string;

    @Column({type: 'text', nullable: true})
    public text!: string | null;

    /**
     * info, success, warning or danger.
     */
    @Column({type: 'varchar', length: 16})
    public level!: string;

    @Column({type: 'varchar', length: 64, name: 'process_id', nullable: true})
    public processId!: string | null;

    @Column({type: 'varchar', length: 128, name: 'workflow_id', nullable: true})
    public workflowId!: string | null;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public created!: number;

    @Column({type: 'bigint', name: 'read_at', nullable: true, transformer: NumberTransformer})
    public readAt!: number | null;

}