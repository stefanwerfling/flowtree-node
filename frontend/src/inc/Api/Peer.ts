import {SchemaDefaultReturn} from 'figtree-schemas';
import {type PeerListResponse, type PeerSaveRequest, SchemaPeerKeyResponse, SchemaPeerListResponse} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * Federation peers API (peer/*).
 */
export class Peer {

    /**
     * Peers with their announced state (no keys).
     * @returns {Promise<PeerListResponse>}
     */
    public static async list(): Promise<PeerListResponse> {
        return ApiCall.get('peer/list', SchemaPeerListResponse);
    }

    /**
     * Create or update (keys write only, kept without).
     * @param {PeerSaveRequest} request
     */
    public static async save(request: PeerSaveRequest): Promise<void> {
        await ApiCall.post('peer/save', request, SchemaDefaultReturn);
    }

    /**
     * Delete.
     * @param {string} id
     */
    public static async delete(id: string): Promise<void> {
        await ApiCall.post('peer/delete', {id: id}, SchemaDefaultReturn);
    }

    /**
     * Random key (not stored).
     * @returns {Promise<string>}
     */
    public static async generateKey(): Promise<string> {
        return (await ApiCall.get('peer/generatekey', SchemaPeerKeyResponse)).key;
    }

    /**
     * Send the hello to all peers now.
     * @returns {Promise<string>} who answered
     */
    public static async announce(): Promise<string> {
        return (await ApiCall.post('peer/announce', {}, SchemaDefaultReturn)).msg ?? '';
    }

}