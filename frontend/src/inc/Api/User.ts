import {SchemaDefaultReturn} from 'figtree-schemas';
import {SchemaUserListResponse, type UserEntry, type UserSaveRequest} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * User administration API (user/*).
 */
export class User {

    /**
     * Users.
     * @returns {Promise<UserEntry[]>}
     */
    public static async list(): Promise<UserEntry[]> {
        return (await ApiCall.get('user/list', SchemaUserListResponse)).list;
    }

    /**
     * Create or update.
     * @param {UserSaveRequest} request
     */
    public static async save(request: UserSaveRequest): Promise<void> {
        await ApiCall.post('user/save', request, SchemaDefaultReturn);
    }

    /**
     * Delete.
     * @param {string} id
     */
    public static async delete(id: string): Promise<void> {
        await ApiCall.post('user/delete', {id: id}, SchemaDefaultReturn);
    }

}