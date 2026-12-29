import {BaseEntity, Column, Entity, Index, PrimaryColumn} from 'typeorm';
import {BoolTransformer, NumberTransformer} from '../NumberTransformer.js';

/**
 * Login user.
 */
@Entity({name: 'user'})
export class UserEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 36})
    public id!: string;

    @Index('uniq_user_username', {unique: true})
    @Column({type: 'varchar', length: 128})
    public username!: string;

    /**
     * scrypt$N$r$p$salt$hash (PasswordHash).
     */
    @Column({type: 'varchar', length: 255, name: 'password_hash'})
    public passwordHash!: string;

    @Column({type: 'varchar', length: 32})
    public role!: string;

    @Column({type: 'tinyint', default: 0, transformer: BoolTransformer})
    public disabled!: boolean;

    @Column({type: 'bigint', transformer: NumberTransformer})
    public created!: number;

}