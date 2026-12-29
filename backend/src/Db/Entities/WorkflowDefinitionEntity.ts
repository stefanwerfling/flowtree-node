import {BaseEntity, Column, Entity, Index, PrimaryGeneratedColumn} from 'typeorm';
import {NumberTransformer} from '../NumberTransformer.js';

/**
 * Stored workflow version (format 2 JSON, immutable).
 */
@Entity({name: 'workflow_definition'})
@Index('uniq_workflow_version', ['workflowId', 'version'], {unique: true})
export class WorkflowDefinitionEntity extends BaseEntity {

    @PrimaryGeneratedColumn()
    public id!: number;

    @Column({type: 'varchar', length: 128, name: 'workflow_id'})
    public workflowId!: string;

    @Column({type: 'int'})
    public version!: number;

    @Column({type: 'varchar', length: 255})
    public name!: string;

    @Column({type: 'varchar', length: 128, nullable: true})
    public tenant!: string | null;

    @Column({type: 'varchar', length: 64})
    public hash!: string;

    @Column({type: 'longtext'})
    public definition!: string;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public created!: number;

    @Column({type: 'varchar', length: 128, nullable: true, name: 'created_by'})
    public createdBy!: string | null;

}