import {BaseEntity, Column, Entity, Index, PrimaryColumn} from 'typeorm';
import {NumberTransformer} from '../NumberTransformer.js';

/**
 * Group of users (task assignees by group name).
 */
@Entity({name: 'user_group'})
export class UserGroupEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 36})
    public id!: string;

    @Index('uniq_user_group_name', {unique: true})
    @Column({type: 'varchar', length: 128})
    public name!: string;

    @Column({type: 'varchar', length: 255, default: ''})
    public description!: string;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public created!: number;

}