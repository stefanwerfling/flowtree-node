import {BaseEntity, Entity, Index, PrimaryColumn} from 'typeorm';

/**
 * Candidate of a task: kind user (user name), group (group name) or role.
 */
@Entity({name: 'task_candidate'})
@Index('idx_task_candidate_value', ['kind', 'value'])
export class TaskCandidateEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 36, name: 'task_id'})
    public taskId!: string;

    @PrimaryColumn({type: 'varchar', length: 8})
    public kind!: string;

    @PrimaryColumn({type: 'varchar', length: 128})
    public value!: string;

}