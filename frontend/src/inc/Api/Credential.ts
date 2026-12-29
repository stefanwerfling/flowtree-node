import {SchemaDefaultReturn} from 'figtree-schemas';
import {type CredentialEntry, type CredentialSaveRequest, SchemaCredentialListResponse} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * Credential vault API (credential/*).
 */
export class Credential {

    /**
     * Credentials without their values.
     * @returns {Promise<CredentialEntry[]>}
     */
    public static async list(): Promise<CredentialEntry[]> {
        return (await ApiCall.get('credential/list', SchemaCredentialListResponse)).list;
    }

    /**
     * Create or update (value write only, kept without).
     * @param {CredentialSaveRequest} request
     */
    public static async save(request: CredentialSaveRequest): Promise<void> {
        await ApiCall.post('credential/save', request, SchemaDefaultReturn);
    }

    /**
     * Delete.
     * @param {string} id
     */
    public static async delete(id: string): Promise<void> {
        await ApiCall.post('credential/delete', {id: id}, SchemaDefaultReturn);
    }

}