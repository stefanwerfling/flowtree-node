import {randomUUID} from 'node:crypto';
import {DBHelper} from '@stefanwerfling/figtree';
import type {GroupEntry, GroupSaveRequest} from 'flowtree-node-schemas';
import {type EntityManager, In} from 'typeorm';
import {UserEntity} from '../Db/Entities/UserEntity.js';
import {UserGroupEntity} from '../Db/Entities/UserGroupEntity.js';
import {UserGroupMemberEntity} from '../Db/Entities/UserGroupMemberEntity.js';

/**
 * User groups (task assignees by group name).
 */
export class GroupService {

    /**
     * Group name syntax.
     */
    public static readonly NAME = /^[A-Za-z0-9._@ -]{2,128}$/u;

    /**
     * All groups with their member ids.
     * @returns {Promise<GroupEntry[]>}
     */
    public static async list(): Promise<GroupEntry[]> {
        const groups = await (await DBHelper.getRepository(UserGroupEntity)).find({order: {name: 'ASC'}});
        const members = await (await DBHelper.getRepository(UserGroupMemberEntity)).find();

        return groups.map((g: UserGroupEntity): GroupEntry => ({
            id: g.id,
            name: g.name,
            description: g.description,
            members: members.filter((m: UserGroupMemberEntity): boolean => m.groupId === g.id).map((m: UserGroupMemberEntity): string => m.userId),
            created: g.created
        }));
    }

    /**
     * Group names of a user.
     * @param {string} userId
     * @returns {Promise<string[]>}
     */
    public static async namesOf(userId: string): Promise<string[]> {
        const rows = await (await DBHelper.getRepository(UserGroupMemberEntity)).find({where: {userId: userId}});

        if (rows.length === 0) {
            return [];
        }

        const groups = await (await DBHelper.getRepository(UserGroupEntity)).find({where: {id: In(rows.map((r: UserGroupMemberEntity): string => r.groupId))}});

        return groups.map((g: UserGroupEntity): string => g.name).sort();
    }

    /**
     * Create or update (members replace the old ones).
     * @param {GroupSaveRequest} data
     * @returns {Promise<UserGroupEntity>}
     * @throws {Error} validation
     */
    public static async save(data: GroupSaveRequest): Promise<UserGroupEntity> {
        const name = data.name.trim();

        if (!GroupService.NAME.test(name)) {
            throw new Error('group name: 2-128 characters of A-Z a-z 0-9 . _ @ - and space');
        }

        const members = [...new Set(data.members)];
        const source = await DBHelper.getDataSource();

        return source.transaction(async(manager: EntityManager): Promise<UserGroupEntity> => {
            let group: UserGroupEntity | null = null;

            if (data.id !== undefined && data.id !== '') {
                group = await manager.findOne(UserGroupEntity, {where: {id: data.id}});

                if (group === null) {
                    throw new Error(`unknown group ${data.id}`);
                }
            }

            const sameName = await manager.findOne(UserGroupEntity, {where: {name: name}});

            if (sameName !== null && sameName.id !== group?.id) {
                throw new Error(`group name "${name}" is taken`);
            }

            if (members.length > 0 && await manager.count(UserEntity, {where: {id: In(members)}}) !== members.length) {
                throw new Error('unknown user in members');
            }

            if (group === null) {
                group = new UserGroupEntity();
                group.id = randomUUID();
                group.created = Date.now();
            }

            group.name = name;
            group.description = (data.description ?? '').slice(0, 255);
            await manager.save(group);
            await manager.delete(UserGroupMemberEntity, {groupId: group.id});

            if (members.length > 0) {
                await manager.insert(UserGroupMemberEntity, members.map((userId: string) => ({groupId: (group as UserGroupEntity).id, userId: userId})));
            }

            return group;
        });
    }

    /**
     * Delete a group and its memberships.
     * @param {string} id
     */
    public static async delete(id: string): Promise<void> {
        const source = await DBHelper.getDataSource();

        await source.transaction(async(manager: EntityManager): Promise<void> => {
            await manager.delete(UserGroupMemberEntity, {groupId: id});
            await manager.delete(UserGroupEntity, {id: id});
        });
    }

    /**
     * Remove a user from all groups.
     * @param {string} userId
     */
    public static async removeUser(userId: string): Promise<void> {
        await (await DBHelper.getRepository(UserGroupMemberEntity)).delete({userId: userId});
    }

}