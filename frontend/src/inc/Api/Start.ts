import {
    type MyProcessListRequest,
    type MyProcessListResponse,
    SchemaMyProcessListResponse,
    SchemaStartListResponse,
    SchemaStartRunResponse,
    type StartableWorkflow,
    type StartRunRequest,
    type StartRunResponse
} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * Start API (start/*): workflows I may start, start with the start form, my processes.
 */
export class Start {

    /**
     * Workflows I may start.
     * @returns {Promise<StartableWorkflow[]>}
     */
    public static async list(): Promise<StartableWorkflow[]> {
        return (await ApiCall.get('start/list', SchemaStartListResponse)).list;
    }

    /**
     * Start (ok false: field errors, nothing started).
     * @param {StartRunRequest} request
     * @returns {Promise<StartRunResponse>}
     */
    public static async run(request: StartRunRequest): Promise<StartRunResponse> {
        return ApiCall.post('start/run', request, SchemaStartRunResponse);
    }

    /**
     * Processes started by me or of workflows I may follow.
     * @param {MyProcessListRequest} request
     * @returns {Promise<MyProcessListResponse>}
     */
    public static async processes(request: MyProcessListRequest): Promise<MyProcessListResponse> {
        return ApiCall.post('start/processes', request, SchemaMyProcessListResponse);
    }

}