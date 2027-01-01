import {BaseEntity, Column, Entity, PrimaryColumn} from 'typeorm';
import {NumberTransformer} from '../NumberTransformer.js';

/**
 * Counter shared by the processes of a tenant (SharedCounter entry); tenant '' = without tenant.
 */
@Entity({name: 'counter'})
export class CounterEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 128})
    public tenant!: string;

    @PrimaryColumn({type: 'varchar', length: 128})
    public name!: string;

    @Column({type: 'double'})
    public value!: number;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public updated!: number;

}