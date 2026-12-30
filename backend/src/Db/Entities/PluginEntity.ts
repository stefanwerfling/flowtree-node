import {BaseEntity, Column, Entity, PrimaryColumn} from 'typeorm';
import {BoolTransformer, NumberTransformer} from '../NumberTransformer.js';

/**
 * Admin decision on an entry plugin (package name): found plugins stay disabled until enabled here.
 */
@Entity({name: 'plugin'})
export class PluginEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 214})
    public name!: string;

    @Column({type: 'tinyint', transformer: BoolTransformer})
    public enabled!: boolean;

    @Column({type: 'tinyint', transformer: BoolTransformer, default: 0})
    public isolated!: boolean;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public updated!: number;

}