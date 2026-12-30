import {SchemaDefaultReturn} from 'figtree-schemas';
import {type GroupEntry, type GroupSaveRequest, SchemaGroupListResponse} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * User group API (group/*, user_admin).
 */
export class Group {

    /**
     * Groups with members.
     * @returns {Promise<GroupEntry[]>}
     */
    public static async list(): Promise<GroupEntry[]> {
        return (await ApiCall.get('group/list', SchemaGroupListResponse)).list;
    }

    /**
     * Create or update.
     * @param {GroupSaveRequest} request
     */
    public static async save(request: GroupSaveRequest): Promise<void> {
        await ApiCall.post('group/save', request, SchemaDefaultReturn);
    }

    /**
     * Delete.
     * @param {string} id
     */
    public static async delete(id: string): Promise<void> {
        await ApiCall.post('group/delete', {id: id}, SchemaDefaultReturn);
    }

}