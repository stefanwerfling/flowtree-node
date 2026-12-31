import {BaseEntity, Entity, Index, PrimaryColumn} from 'typeorm';

/**
 * Permission on a workflow: kind user (user name), group (group name) or role; right start or read.
 * Kept outside the definition (which knows no users), not versioned.
 */
@Entity({name: 'workflow_permission'})
@Index('idx_workflow_permission_value', ['kind', 'value'])
export class WorkflowPermissionEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 128, name: 'workflow_id'})
    public workflowId!: string;

    @PrimaryColumn({type: 'varchar', length: 8})
    public kind!: string;

    @PrimaryColumn({type: 'varchar', length: 128})
    public value!: string;

    @PrimaryColumn({type: 'varchar', length: 8})
    public right!: string;

}