import {BaseEntity, Entity, Index, PrimaryColumn} from 'typeorm';

/**
 * Membership of a user in a group.
 */
@Entity({name: 'user_group_member'})
export class UserGroupMemberEntity extends BaseEntity {

    @PrimaryColumn({type: 'varchar', length: 36, name: 'group_id'})
    public groupId!: string;

    @Index('idx_user_group_member_user')
    @PrimaryColumn({type: 'varchar', length: 36, name: 'user_id'})
    public userId!: string;

}