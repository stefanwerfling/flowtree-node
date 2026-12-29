import {type NodeInfoResponse, SchemaNodeInfoResponse} from 'flowtree-node-schemas';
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

}