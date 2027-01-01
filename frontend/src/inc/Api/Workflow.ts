import type {WorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {SchemaDefaultReturn, StatusCodes} from 'figtree-schemas';
import {
    type EntryParamFlow,
    type EntrySample,
    type FollowUp,
    type LatestRun,
    SchemaEntrySampleResponse,
    SchemaFollowUpResponse,
    SchemaLatestRunResponse,
    type EntryPortsResponse,
    type EntryTypeInfo,
    type EntryTypeListResponse,
    SchemaEntryPortsResponse,
    SchemaEntryTypeListResponse,
    type SchedulePreviewResponse,
    SchemaSchedulePreviewResponse,
    SchemaWorkflowGetResponse,
    SchemaWorkflowListResponse,
    SchemaWorkflowParamsResponse,
    SchemaWorkflowPermissionResponse,
    SchemaWorkflowSaveResponse,
    type WorkflowGetResponse,
    type WorkflowPermission,
    type WorkflowSaveResponse,
    type WorkflowSummary
} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * Workflow API (workflow/*).
 */
export class Workflow {

    /**
     * All workflows (latest version each).
     * @returns {Promise<WorkflowSummary[]>}
     */
    public static async list(): Promise<WorkflowSummary[]> {
        return (await ApiCall.get('workflow/list', SchemaWorkflowListResponse)).list;
    }

    /**
     * A workflow version and the version list. NOT_FOUND is accepted: the definition is missing then.
     * @param {string} id
     * @param {number} [version] latest without
     * @returns {Promise<WorkflowGetResponse>}
     */
    public static async get(id: string, version?: number): Promise<WorkflowGetResponse> {
        const body = version === undefined ? {id: id} : {id: id, version: version};

        return ApiCall.post('workflow/get', body, SchemaWorkflowGetResponse, [StatusCodes.OK, StatusCodes.NOT_FOUND]);
    }

    /**
     * Compile and store a definition as the next version (validateOnly: compile only).
     * @param {WorkflowDefinition} definition
     * @param {boolean} validateOnly
     * @returns {Promise<WorkflowSaveResponse>}
     */
    public static async save(definition: WorkflowDefinition, validateOnly: boolean): Promise<WorkflowSaveResponse> {
        return ApiCall.post('workflow/save', {definition: definition, validateOnly: validateOnly}, SchemaWorkflowSaveResponse);
    }

    /**
     * Entry types of this node.
     * @returns {Promise<EntryTypeInfo[]>}
     */
    public static async entryTypes(): Promise<EntryTypeInfo[]> {
        return (await Workflow.entryTypeList()).list;
    }

    /**
     * Entry types and the groups in display order.
     * @returns {Promise<EntryTypeListResponse>}
     */
    public static async entryTypeList(): Promise<EntryTypeListResponse> {
        return ApiCall.get('workflow/entrytypes', SchemaEntryTypeListResponse);
    }

    /**
     * Next runs of a Schedule config.
     * @param {unknown} config
     * @param {number} count
     * @returns {Promise<SchedulePreviewResponse>}
     */
    public static async schedulePreview(config: unknown, count: number = 5): Promise<SchedulePreviewResponse> {
        return ApiCall.post('workflow/schedule', {config: config, count: count}, SchemaSchedulePreviewResponse);
    }

    /**
     * Ports of an entry for a config.
     * @param {string} type
     * @param {number} version
     * @param {unknown} config
     * @returns {Promise<EntryPortsResponse>}
     */
    public static async ports(type: string, version: number, config: unknown): Promise<EntryPortsResponse> {
        return ApiCall.post('workflow/ports', {type: type, version: version, config: config}, SchemaEntryPortsResponse);
    }

    /**
     * Follow-up statistics (suggestions on a free port).
     * @returns {Promise<FollowUp[]>}
     */
    public static async followUps(): Promise<FollowUp[]> {
        return (await ApiCall.get('workflow/followups', SchemaFollowUpResponse)).list;
    }

    /**
     * What every entry did in a run: the given process, else the latest one with run data.
     * @param {string} workflow
     * @param {string} [process]
     * @returns {Promise<LatestRun|null>}
     */
    public static async latestRun(workflow: string, process?: string): Promise<LatestRun | null> {
        return (await ApiCall.post('workflow/latestrun', process === undefined ? {workflow: workflow} : {workflow: workflow, process: process}, SchemaLatestRunResponse)).run;
    }

    /**
     * Input and output values of an entry in the latest run with run data.
     * @param {string} workflow
     * @param {string} entry
     * @returns {Promise<EntrySample|null>}
     */
    public static async sample(workflow: string, entry: string): Promise<EntrySample | null> {
        return (await ApiCall.post('workflow/sample', {workflow: workflow, entry: entry}, SchemaEntrySampleResponse)).sample;
    }

    /**
     * Design-time params of an entry in a (draft) definition: what arrives and what it adds.
     * @param {WorkflowDefinition} definition
     * @param {string} entry
     * @returns {Promise<EntryParamFlow|null>}
     */
    public static async params(definition: WorkflowDefinition, entry: string): Promise<EntryParamFlow | null> {
        const response = await ApiCall.post('workflow/params', {definition: definition, entry: entry}, SchemaWorkflowParamsResponse);

        return response.entries.find((e: EntryParamFlow): boolean => e.entry === entry) ?? null;
    }

    /**
     * Start / read permissions of a workflow.
     * @param {string} id
     * @returns {Promise<WorkflowPermission[]>}
     */
    public static async permissions(id: string): Promise<WorkflowPermission[]> {
        return (await ApiCall.post('workflow/permissions', {id: id}, SchemaWorkflowPermissionResponse)).list;
    }

    /**
     * Replace the permissions of a workflow.
     * @param {string} workflow
     * @param {WorkflowPermission[]} list
     */
    public static async savePermissions(workflow: string, list: WorkflowPermission[]): Promise<void> {
        await ApiCall.post('workflow/permissionsave', {workflow: workflow, list: list}, SchemaDefaultReturn);
    }

}