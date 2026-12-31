import {ProcessStatus, SchemaFormSpec, SchemaTaskFieldError} from '@stefanwerfling/flowtree/schemas';
import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

/**
 * Who a workflow permission is for: a user name, a group name or a role.
 */
export enum PermissionKind {
    user = 'user',
    group = 'group',
    role = 'role'
}

/**
 * Workflow permission: start = start it on the start page, read = follow all of its processes on the home page.
 */
export enum PermissionRight {
    start = 'start',
    read = 'read'
}

export const SchemaWorkflowPermission = Vts.object({
    kind: Vts.enum(PermissionKind),
    value: Vts.string({description: 'User name, group name or role'}),
    right: Vts.enum(PermissionRight)
}, {description: 'Permission on a workflow'});

export type WorkflowPermission = ExtractSchemaResultType<typeof SchemaWorkflowPermission>;

export const SchemaWorkflowPermissionResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaWorkflowPermission)
}, {description: 'Permissions of a workflow'});

export type WorkflowPermissionResponse = ExtractSchemaResultType<typeof SchemaWorkflowPermissionResponse>;

export const SchemaWorkflowPermissionSaveRequest = Vts.object({
    workflow: Vts.string({description: 'Workflow id'}),
    list: Vts.array(SchemaWorkflowPermission, {description: 'Replaces all permissions of the workflow'})
}, {description: 'Save the permissions of a workflow'});

export type WorkflowPermissionSaveRequest = ExtractSchemaResultType<typeof SchemaWorkflowPermissionSaveRequest>;

export const SchemaStartableWorkflow = Vts.object({
    workflow: Vts.string({description: 'Workflow id'}),
    version: Vts.number({description: 'Latest version'}),
    name: Vts.string({description: 'Name (workflow, plus the entry name with several start entries)'}),
    description: Vts.optional(Vts.string({description: 'Description of the workflow'})),
    start: Vts.string({description: 'Start entry id'}),
    intro: Vts.optional(Vts.string({description: 'Text above the start form'})),
    form: Vts.optional(SchemaFormSpec)
}, {description: 'Workflow start the user may use'});

export type StartableWorkflow = ExtractSchemaResultType<typeof SchemaStartableWorkflow>;

export const SchemaStartListResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaStartableWorkflow)
}, {description: 'Workflows the user may start'});

export type StartListResponse = ExtractSchemaResultType<typeof SchemaStartListResponse>;

export const SchemaStartRunRequest = Vts.object({
    workflow: Vts.string({description: 'Workflow id'}),
    start: Vts.string({description: 'Start entry id'}),
    values: Vts.object2(Vts.string(), Vts.unknown(), {description: 'Values of the start form'})
}, {description: 'Start a workflow from the start page'});

export type StartRunRequest = ExtractSchemaResultType<typeof SchemaStartRunRequest>;

export const SchemaStartRunResponse = SchemaDefaultReturn.extend({
    ok: Vts.boolean({description: 'Started'}),
    id: Vts.optional(Vts.string({description: 'Process id'})),
    errors: Vts.array(SchemaTaskFieldError, {description: 'Field errors when not started'})
}, {description: 'Start result'});

export type StartRunResponse = ExtractSchemaResultType<typeof SchemaStartRunResponse>;

export const SchemaMyProcessListRequest = Vts.object({
    ended: Vts.optional(Vts.boolean({description: 'Ended processes instead of the running ones'})),
    limit: Vts.optional(Vts.number({description: 'Max. rows, default 50'}))
}, {description: 'My processes'});

export type MyProcessListRequest = ExtractSchemaResultType<typeof SchemaMyProcessListRequest>;

export const SchemaMyProcessItem = Vts.object({
    id: Vts.string({description: 'Process id'}),
    workflow: Vts.string({description: 'Workflow id'}),
    workflowName: Vts.string({description: 'Workflow name'}),
    status: Vts.enum(ProcessStatus),
    mine: Vts.boolean({description: 'Started by me (else visible by a read permission)'}),
    startedBy: Vts.or([Vts.string(), Vts.null()], {description: 'User name of the starter'}),
    openTasks: Vts.number({description: 'Open user tasks'}),
    created: Vts.number({description: 'Unix ms'}),
    updated: Vts.number({description: 'Unix ms'})
}, {description: 'Process on the home page'});

export type MyProcessItem = ExtractSchemaResultType<typeof SchemaMyProcessItem>;

export const SchemaMyProcessListResponse = SchemaDefaultReturn.extend({
    total: Vts.number({description: 'Matching processes'}),
    list: Vts.array(SchemaMyProcessItem)
}, {description: 'My processes'});

export type MyProcessListResponse = ExtractSchemaResultType<typeof SchemaMyProcessListResponse>;