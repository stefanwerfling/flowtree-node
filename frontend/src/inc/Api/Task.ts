import {SchemaDefaultReturn} from 'figtree-schemas';
import {
    SchemaTaskCountResponse,
    SchemaTaskGetResponse,
    SchemaTaskListResponse,
    SchemaTaskSubmitResponse,
    type TaskAssignRequest,
    type TaskCountResponse,
    type TaskDetail,
    type TaskListRequest,
    type TaskListResponse,
    type TaskSubmitResponse
} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * Task API (task/*).
 */
export class Task {

    /**
     * Tasks of a scope.
     * @param {TaskListRequest} request
     * @returns {Promise<TaskListResponse>}
     */
    public static async list(request: TaskListRequest): Promise<TaskListResponse> {
        return ApiCall.post('task/list', request, SchemaTaskListResponse);
    }

    /**
     * Open task counts (bell).
     * @returns {Promise<TaskCountResponse>}
     */
    public static async count(): Promise<TaskCountResponse> {
        return ApiCall.get('task/count', SchemaTaskCountResponse);
    }

    /**
     * Task with its form.
     * @param {string} id
     * @returns {Promise<TaskDetail>}
     */
    public static async get(id: string): Promise<TaskDetail> {
        return (await ApiCall.post('task/get', {id: id}, SchemaTaskGetResponse)).task;
    }

    /**
     * Claim.
     * @param {string} id
     */
    public static async claim(id: string): Promise<void> {
        await ApiCall.post('task/claim', {id: id}, SchemaDefaultReturn);
    }

    /**
     * Release a claim.
     * @param {string} id
     */
    public static async release(id: string): Promise<void> {
        await ApiCall.post('task/release', {id: id}, SchemaDefaultReturn);
    }

    /**
     * Submit (ok false: field errors, the process was not touched).
     * @param {string} id
     * @param {string} outcome
     * @param {Record<string, unknown>} values
     * @returns {Promise<TaskSubmitResponse>}
     */
    public static async submit(id: string, outcome: string, values: Record<string, unknown>): Promise<TaskSubmitResponse> {
        return ApiCall.post('task/submit', {id: id, outcome: outcome, values: values}, SchemaTaskSubmitResponse);
    }

    /**
     * Reassign (task_admin).
     * @param {TaskAssignRequest} request
     */
    public static async assign(request: TaskAssignRequest): Promise<void> {
        await ApiCall.post('task/assign', request, SchemaDefaultReturn);
    }

}