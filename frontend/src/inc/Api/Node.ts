import {type NodeInfoResponse, type NodeStatsResponse, SchemaNodeInfoResponse, SchemaNodeStatsResponse} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * Node API (node/*).
 */
export class Node {

    /**
     * State of the node.
     * @returns {Promise<NodeInfoResponse>}
     */
    public static async info(): Promise<NodeInfoResponse> {
        return ApiCall.get('node/info', SchemaNodeInfoResponse);
    }

    /**
     * Processes and user tasks per day over a period.
     * @param {number} days
     * @returns {Promise<NodeStatsResponse>}
     */
    public static async stats(days: number): Promise<NodeStatsResponse> {
        return ApiCall.post('node/stats', {days: days}, SchemaNodeStatsResponse);
    }

}