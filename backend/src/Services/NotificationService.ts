// New: messages of the Notify entry (E3 of flowtree docs/entries-roadmap.md)
import {randomUUID} from 'node:crypto';
import {DBHelper} from '@stefanwerfling/figtree';
import {type NotificationItem, type NotificationListRequest, NotifyLevel} from 'flowtree-node-schemas';
import {In, IsNull, LessThan} from 'typeorm';
import {NotificationEntity} from '../Db/Entities/NotificationEntity.js';
import {UserEntity} from '../Db/Entities/UserEntity.js';
import {UserGroupEntity} from '../Db/Entities/UserGroupEntity.js';
import {UserGroupMemberEntity} from '../Db/Entities/UserGroupMemberEntity.js';
import {EventHub} from './EventHub.js';

/**
 * Who gets a message: user names, group names, roles.
 */
export type NotifyRecipients = {
    users: readonly string[];
    groups: readonly string[];
    roles: readonly string[];
};

/**
 * A message.
 */
export type NotifyMessage = {
    title: string;
    text: string | null;
    level: NotifyLevel;
    process: string | null;
    workflow: string | null;
};

/**
 * Sends messages (NotificationService; replaced in tests).
 */
export type Notifier = {

    /**
     * Store the message for every enabled user of the recipients.
     * @param {NotifyMessage} message
     * @param {NotifyRecipients} to
     * @returns {Promise<number>} users notified
     */
    notify(message: NotifyMessage, to: NotifyRecipients): Promise<number>;
};

/**
 * NotificationService - messages to users (table notification): resolves users, groups and roles to the enabled
 * users, stores one row per user and tells each one by a live event of its own (the event carries only the user id).
 * Users read their own messages only; old ones are removed by cleanup().
 */
export class NotificationService implements Notifier {

    /**
     * Max. users of one message.
     */
    public static readonly MAX_RECIPIENTS = 500;

    /**
     * Max. length of the title / text.
     */
    public static readonly MAX_TITLE = 255;
    public static readonly MAX_TEXT = 4000;

    /**
     * Ids of the enabled users of the recipients.
     * @param {NotifyRecipients} to
     * @returns {Promise<string[]>}
     */
    public async recipients(to: NotifyRecipients): Promise<string[]> {
        const ids = new Set<string>();
        const users = await DBHelper.getRepository(UserEntity);

        if (to.users.length > 0) {
            for (const user of await users.find({where: {username: In([...to.users]), disabled: false}})) {
                ids.add(user.id);
            }
        }

        if (to.roles.length > 0) {
            for (const user of await users.find({where: {role: In([...to.roles]), disabled: false}})) {
                ids.add(user.id);
            }
        }

        if (to.groups.length > 0) {
            const groups = await (await DBHelper.getRepository(UserGroupEntity)).find({where: {name: In([...to.groups])}});

            if (groups.length > 0) {
                const members = await (await DBHelper.getRepository(UserGroupMemberEntity)).find({where: {groupId: In(groups.map((g: UserGroupEntity): string => g.id))}});
                const memberIds = [...new Set(members.map((m: UserGroupMemberEntity): string => m.userId))];

                if (memberIds.length > 0) {
                    for (const user of await users.find({where: {id: In(memberIds), disabled: false}})) {
                        ids.add(user.id);
                    }
                }
            }
        }

        return [...ids];
    }

    public async notify(message: NotifyMessage, to: NotifyRecipients): Promise<number> {
        const ids = await this.recipients(to);

        if (ids.length > NotificationService.MAX_RECIPIENTS) {
            throw new Error(`Notify: ${ids.length} users, at most ${NotificationService.MAX_RECIPIENTS}`);
        }

        if (ids.length === 0) {
            return 0;
        }

        const now = Date.now();
        const repository = await DBHelper.getRepository(NotificationEntity);

        await repository.insert(ids.map((userId: string): Partial<NotificationEntity> => ({
            id: randomUUID(),
            userId: userId,
            title: message.title.slice(0, NotificationService.MAX_TITLE),
            text: message.text === null ? null : message.text.slice(0, NotificationService.MAX_TEXT),
            level: message.level,
            processId: message.process,
            workflowId: message.workflow,
            created: now,
            readAt: null
        })));

        for (const userId of ids) {
            EventHub.notification(userId);
        }

        return ids.length;
    }

    /**
     * Messages of a user, newest first, and the unread count.
     * @param {string} userId
     * @param {NotificationListRequest} request
     * @returns {Promise<{list: NotificationItem[]; unread: number}>}
     */
    public async list(userId: string, request: NotificationListRequest): Promise<{list: NotificationItem[]; unread: number;}> {
        const repository = await DBHelper.getRepository(NotificationEntity);
        const rows = await repository.find({
            where: request.unread === true ? {userId: userId, readAt: IsNull()} : {userId: userId},
            order: {created: 'DESC'},
            take: Math.max(1, Math.min(request.limit ?? 20, 100))
        });
        const unread = await repository.count({where: {userId: userId, readAt: IsNull()}});

        return {
            list: rows.map((r: NotificationEntity): NotificationItem => ({
                id: r.id,
                title: r.title,
                text: r.text,
                level: Object.values(NotifyLevel).includes(r.level as NotifyLevel) ? r.level as NotifyLevel : NotifyLevel.info,
                process: r.processId,
                workflow: r.workflowId,
                created: r.created,
                read: r.readAt !== null
            })),
            unread: unread
        };
    }

    /**
     * Mark messages of a user as read (only the own ones).
     * @param {string} userId
     * @param {string[]|null} ids null: all
     * @returns {Promise<void>}
     */
    public async read(userId: string, ids: string[] | null): Promise<void> {
        if (ids !== null && ids.length === 0) {
            return;
        }

        const repository = await DBHelper.getRepository(NotificationEntity);

        await repository.update(ids === null ? {userId: userId, readAt: IsNull()} : {userId: userId, id: In(ids), readAt: IsNull()}, {readAt: Date.now()});
        EventHub.notification(userId);
    }

    /**
     * Remove messages older than some days.
     * @param {number} days
     * @returns {Promise<number>} removed
     */
    public async cleanup(days: number): Promise<number> {
        const result = await (await DBHelper.getRepository(NotificationEntity)).delete({created: LessThan(Date.now() - (days * 86400000))});

        return result.affected ?? 0;
    }

}