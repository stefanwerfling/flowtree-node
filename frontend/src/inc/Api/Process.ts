import {SchemaDefaultReturn} from 'figtree-schemas';
import {
    type ProcessAdoptRequest,
    type ProcessGetResponse,
    type ProcessListRequest,
    type ProcessListResponse,
    type ProcessResumeRequest,
    type ProcessRetentionResponse,
    type ProcessStartRequest,
    SchemaProcessAdoptResponse,
    SchemaProcessCleanupResponse,
    SchemaProcessCountResponse,
    SchemaProcessGetResponse,
    SchemaProcessListResponse,
    SchemaProcessRetentionResponse,
    SchemaProcessStartResponse
} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * Process API (process/*).
 */
export class Process {

    /**
     * Processes (filter, paging).
     * @param {ProcessListRequest} filter
     * @returns {Promise<ProcessListResponse>}
     */
    public static async list(filter: ProcessListRequest): Promise<ProcessListResponse> {
        return ApiCall.post('process/list', filter, SchemaProcessListResponse);
    }

    /**
     * Process state and its definition version.
     * @param {string} id
     * @returns {Promise<ProcessGetResponse>}
     */
    public static async get(id: string): Promise<ProcessGetResponse> {
        return ApiCall.post('process/get', {id: id}, SchemaProcessGetResponse);
    }

    /**
     * Start a process.
     * @param {ProcessStartRequest} request
     * @returns {Promise<string>} process id
     */
    public static async start(request: ProcessStartRequest): Promise<string> {
        return (await ApiCall.post('process/start', request, SchemaProcessStartResponse)).id ?? '';
    }

    /**
     * Send an event to waiting tokens.
     * @param {ProcessResumeRequest} request
     * @returns {Promise<number>} affected tokens
     */
    public static async resume(request: ProcessResumeRequest): Promise<number> {
        return (await ApiCall.post('process/resume', request, SchemaProcessCountResponse)).count;
    }

    /**
     * Retry stopped tokens.
     * @param {string} id
     * @param {string} [token] all without
     * @returns {Promise<number>} affected tokens
     */
    public static async retry(id: string, token?: string): Promise<number> {
        return (await ApiCall.post('process/retry', Process._tokenBody(id, token), SchemaProcessCountResponse)).count;
    }

    /**
     * Cancel tokens (all: the process).
     * @param {string} id
     * @param {string} [token] all without
     */
    public static async cancel(id: string, token?: string): Promise<void> {
        await ApiCall.post('process/cancel', Process._tokenBody(id, token), SchemaDefaultReturn);
    }

    /**
     * Move a token to another entry.
     * @param {string} id
     * @param {string} token
     * @param {string} entry
     */
    public static async moveTo(id: string, token: string, entry: string): Promise<void> {
        await ApiCall.post('process/moveto', {id: id, token: token, entry: entry}, SchemaDefaultReturn);
    }

    /**
     * Adopt a definition version (check: report only).
     * @param {ProcessAdoptRequest} request
     * @returns {Promise<unknown>} AdoptReport
     */
    public static async adopt(request: ProcessAdoptRequest): Promise<unknown> {
        return (await ApiCall.post('process/adopt', request, SchemaProcessAdoptResponse)).report;
    }

    /**
     * Retention defaults of the node.
     * @returns {Promise<ProcessRetentionResponse>}
     */
    public static async retention(): Promise<ProcessRetentionResponse> {
        return ApiCall.get('process/retention', SchemaProcessRetentionResponse);
    }

    /**
     * Delete the old finished processes now.
     * @returns {Promise<number>} deleted root processes
     */
    public static async cleanup(): Promise<number> {
        return (await ApiCall.post('process/cleanup', {}, SchemaProcessCleanupResponse)).deleted;
    }

    /**
     * Delete a process.
     * @param {string} id
     */
    public static async delete(id: string): Promise<void> {
        await ApiCall.post('process/delete', {id: id}, SchemaDefaultReturn);
    }

    /**
     * Body with an optional token.
     * @param {string} id
     * @param {string} [token]
     * @returns {object}
     * @protected
     */
    protected static _tokenBody(id: string, token?: string): {id: string; token?: string;} {
        return token === undefined ? {id: id} : {id: id, token: token};
    }

}