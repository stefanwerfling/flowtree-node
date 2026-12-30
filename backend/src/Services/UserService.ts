import {randomBytes, randomUUID} from 'node:crypto';
import {DBHelper, Logger} from '@stefanwerfling/figtree';
import {Role, ROLE_RIGHTS, type SessionUser, type UserEntry, type UserSaveRequest} from 'flowtree-node-schemas';
import {PasswordHash} from '../Auth/PasswordHash.js';
import {UserEntity} from '../Db/Entities/UserEntity.js';
import {GroupService} from './GroupService.js';

/**
 * Minimum password length.
 */
export const MIN_PASSWORD_LENGTH = 8;

/**
 * Users (login, administration).
 */
export class UserService {

    /**
     * All users.
     * @returns {Promise<UserEntry[]>}
     */
    public static async list(): Promise<UserEntry[]> {
        const rows = await (await DBHelper.getRepository(UserEntity)).find({order: {username: 'ASC'}});

        return rows.map((u: UserEntity): UserEntry => UserService.toEntry(u));
    }

    /**
     * Session view of a user.
     * @param {UserEntity} user
     * @returns {SessionUser}
     */
    public static sessionUser(user: UserEntity): SessionUser {
        const role = user.role as Role;

        return {id: user.id, username: user.username, role: role, rights: [...ROLE_RIGHTS[role] ?? []]};
    }

    /**
     * API view.
     * @param {UserEntity} user
     * @returns {UserEntry}
     */
    public static toEntry(user: UserEntity): UserEntry {
        return {id: user.id, username: user.username, role: user.role as Role, disabled: user.disabled, created: user.created};
    }

    /**
     * User by id.
     * @param {string} id
     * @returns {Promise<UserEntity|null>}
     */
    public static async get(id: string): Promise<UserEntity | null> {
        return (await DBHelper.getRepository(UserEntity)).findOne({where: {id: id}});
    }

    /**
     * Check a login.
     * @param {string} username
     * @param {string} password
     * @returns {Promise<UserEntity|null>}
     */
    public static async login(username: string, password: string): Promise<UserEntity | null> {
        const user = await (await DBHelper.getRepository(UserEntity)).findOne({where: {username: username.trim()}});

        if (user === null) {
            // same work for unknown users (no timing oracle)
            await PasswordHash.verify(password, 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAA');
            return null;
        }

        if (user.disabled || !await PasswordHash.verify(password, user.passwordHash)) {
            return null;
        }

        return user;
    }

    /**
     * Create or update.
     * @param {UserSaveRequest} data
     * @returns {Promise<UserEntity>}
     * @throws {Error} validation
     */
    public static async save(data: UserSaveRequest): Promise<UserEntity> {
        const repository = await DBHelper.getRepository(UserEntity);
        const username = data.username.trim();

        if (!/^[A-Za-z0-9._@-]{2,128}$/u.test(username)) {
            throw new Error('user name: 2-128 characters of A-Z a-z 0-9 . _ @ -');
        }

        let user: UserEntity | null = null;

        if (data.id !== undefined && data.id !== '') {
            user = await repository.findOne({where: {id: data.id}});

            if (user === null) {
                throw new Error(`unknown user ${data.id}`);
            }
        }

        const sameName = await repository.findOne({where: {username: username}});

        if (sameName !== null && sameName.id !== user?.id) {
            throw new Error(`user name "${username}" is taken`);
        }

        if (user !== null && user.role === Role.admin && (data.role !== Role.admin || data.disabled) && await UserService._activeAdmins() <= 1) {
            throw new Error('the last active admin can not be demoted or disabled');
        }

        if (user === null) {
            if (data.password === undefined) {
                throw new Error('a new user needs a password');
            }

            user = new UserEntity();
            user.id = randomUUID();
            user.created = Date.now();
        }

        if (data.password !== undefined) {
            UserService._checkPassword(data.password);
            user.passwordHash = await PasswordHash.hash(data.password);
        }

        user.username = username;
        user.role = data.role;
        user.disabled = data.disabled;

        return repository.save(user);
    }

    /**
     * Change a password.
     * @param {string} id
     * @param {string} current
     * @param {string} password
     * @throws {Error} wrong current password
     */
    public static async changePassword(id: string, current: string, password: string): Promise<void> {
        const user = await UserService.get(id);

        if (user === null || !await PasswordHash.verify(current, user.passwordHash)) {
            throw new Error('current password is wrong');
        }

        UserService._checkPassword(password);
        user.passwordHash = await PasswordHash.hash(password);
        await (await DBHelper.getRepository(UserEntity)).save(user);
    }

    /**
     * Delete.
     * @param {string} id
     * @param {string} self id of the logged in user
     * @throws {Error} self / last admin
     */
    public static async delete(id: string, self: string): Promise<void> {
        const user = await UserService.get(id);

        if (user === null) {
            return;
        }

        if (id === self) {
            throw new Error('you can not delete yourself');
        }

        if (user.role === Role.admin && await UserService._activeAdmins() <= 1) {
            throw new Error('the last active admin can not be deleted');
        }

        await (await DBHelper.getRepository(UserEntity)).delete({id: id});
        await GroupService.removeUser(id);
    }

    /**
     * Setup hook: first admin while no user exists (password from config or a random one in the log).
     * @param {string|undefined} password
     */
    public static async ensureAdmin(password?: string): Promise<void> {
        const repository = await DBHelper.getRepository(UserEntity);

        if (await repository.count() > 0) {
            return;
        }

        const pw = password ?? randomBytes(12).toString('base64url');

        await UserService.save({username: 'admin', role: Role.admin, disabled: false, password: pw});

        if (password === undefined) {
            Logger.getLogger().warn(`Created user "admin" with password "${pw}" — change it after the first login`);
        } else {
            Logger.getLogger().info('Created user "admin" with the configured admin_password');
        }
    }

    /**
     * Password rules.
     * @param {string} password
     * @throws {Error}
     */
    protected static _checkPassword(password: string): void {
        if (password.length < MIN_PASSWORD_LENGTH) {
            throw new Error(`password: at least ${MIN_PASSWORD_LENGTH} characters`);
        }
    }

    /**
     * Active admins.
     * @returns {Promise<number>}
     */
    protected static async _activeAdmins(): Promise<number> {
        return (await DBHelper.getRepository(UserEntity)).count({where: {role: Role.admin, disabled: false}});
    }

}