import {ProcessStatus, SchemaProcessState, SchemaWorkflowDefinition, StopReason} from '@stefanwerfling/flowtree/schemas';
import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

export const SchemaProcessListRequest = Vts.object({
    workflow: Vts.optional(Vts.string({description: 'Workflow id'})),
    status: Vts.optional(Vts.array(Vts.enum(ProcessStatus, {description: 'Status'}))),
    reason: Vts.optional(Vts.enum(StopReason, {description: 'Stop reason of a token'})),
    entry: Vts.optional(Vts.string({description: 'Entry a token is on'})),
    parentId: Vts.optional(Vts.string({description: 'Parent process'})),
    roots: Vts.optional(Vts.boolean({description: 'Only processes without a parent (children are expanded on demand)'})),
    search: Vts.optional(Vts.string({description: 'Process id prefix'})),
    offset: Vts.optional(Vts.number({description: 'Offset'})),
    limit: Vts.optional(Vts.number({description: 'Limit, default 50, max 500'}))
}, {description: 'Process filter'});

export type ProcessListRequest = ExtractSchemaResultType<typeof SchemaProcessListRequest>;

export const SchemaProcessListPosition = Vts.object({
    entry: Vts.string({description: 'Entry id'}),
    name: Vts.string({description: 'Entry name (the id without one)'}),
    reason: Vts.or([Vts.string(), Vts.null()], {description: 'Stop reason of the token there'})
}, {description: 'Where a branch of the process is'});

export type ProcessListPosition = ExtractSchemaResultType<typeof SchemaProcessListPosition>;

export const SchemaProcessListTask = Vts.object({
    title: Vts.string({description: 'Task title'}),
    claimedByName: Vts.or([Vts.string(), Vts.null()], {description: 'User working on it'}),
    users: Vts.array(Vts.string({description: 'Candidate user names'})),
    groups: Vts.array(Vts.string({description: 'Candidate groups'})),
    roles: Vts.array(Vts.string({description: 'Candidate roles'}))
}, {description: 'Open task of a process (who is responsible)'});

export type ProcessListTask = ExtractSchemaResultType<typeof SchemaProcessListTask>;

export const SchemaProcessListItem = Vts.object({
    id: Vts.string({description: 'Process id'}),
    workflow: Vts.string({description: 'Workflow id'}),
    version: Vts.number({description: 'Workflow version'}),
    name: Vts.string({description: 'Workflow name'}),
    status: Vts.enum(ProcessStatus, {description: 'Status'}),
    tenant: Vts.or([Vts.string(), Vts.null()], {description: 'Tenant'}),
    parentId: Vts.or([Vts.string(), Vts.null()], {description: 'Parent process'}),
    tokens: Vts.number({description: 'Tokens'}),
    entries: Vts.array(Vts.string({description: 'Entries tokens are on'})),
    reasons: Vts.array(Vts.string({description: 'Stop reasons'})),
    created: Vts.number({description: 'Unix ms'}),
    updated: Vts.number({description: 'Unix ms'}),
    wakeAt: Vts.or([Vts.number(), Vts.null()], {description: 'Due time, Unix ms'}),
    began: Vts.or([Vts.number(), Vts.null()], {description: 'First run, Unix ms'}),
    ended: Vts.or([Vts.number(), Vts.null()], {description: 'End, Unix ms'}),
    runTime: Vts.number({description: 'Ms of the current/last run'}),
    reached: Vts.or([Vts.number(), Vts.null()], {description: 'Entries reached (null without run data)'}),
    total: Vts.or([Vts.number(), Vts.null()], {description: 'Entries of the workflow version'}),
    error: Vts.or([Vts.string(), Vts.null()], {description: 'First error message'}),
    positions: Vts.array(SchemaProcessListPosition),
    tasks: Vts.array(SchemaProcessListTask),
    children: Vts.number({description: 'Child processes'})
}, {description: 'Process in the list'});

export type ProcessListItem = ExtractSchemaResultType<typeof SchemaProcessListItem>;

export const SchemaProcessListResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaProcessListItem),
    total: Vts.number({description: 'Matching processes'})
}, {description: 'Processes'});

export type ProcessListResponse = ExtractSchemaResultType<typeof SchemaProcessListResponse>;

export const SchemaProcessGetResponse = SchemaDefaultReturn.extend({
    process: Vts.optional(SchemaProcessState),
    definition: Vts.optional(SchemaWorkflowDefinition)
}, {description: 'Process with the definition version it runs on'});

export type ProcessGetResponse = ExtractSchemaResultType<typeof SchemaProcessGetResponse>;

export const SchemaProcessStartRequest = Vts.object({
    workflow: Vts.string({description: 'Workflow id'}),
    version: Vts.optional(Vts.number({description: 'Version, latest without'})),
    start: Vts.optional(Vts.string({description: 'Start entry, the first without'})),
    params: Vts.optional(Vts.object2(Vts.string(), Vts.unknown(), {description: 'Start params'})),
    tenant: Vts.optional(Vts.string({description: 'Tenant'}))
}, {description: 'Start a process'});

export type ProcessStartRequest = ExtractSchemaResultType<typeof SchemaProcessStartRequest>;

export const SchemaProcessStartResponse = SchemaDefaultReturn.extend({
    id: Vts.optional(Vts.string({description: 'Process id'}))
}, {description: 'Started process'});

export type ProcessStartResponse = ExtractSchemaResultType<typeof SchemaProcessStartResponse>;

export const SchemaProcessResumeRequest = Vts.object({
    id: Vts.string({description: 'Process id'}),
    event: Vts.string({description: 'Event'}),
    data: Vts.optional(Vts.object2(Vts.string(), Vts.unknown(), {description: 'Data merged into the params'})),
    token: Vts.optional(Vts.string({description: 'Only this token'}))
}, {description: 'Send an event to waiting tokens'});

export type ProcessResumeRequest = ExtractSchemaResultType<typeof SchemaProcessResumeRequest>;

export const SchemaProcessTokenRequest = Vts.object({
    id: Vts.string({description: 'Process id'}),
    token: Vts.optional(Vts.string({description: 'Token, all without'}))
}, {description: 'Retry / cancel'});

export type ProcessTokenRequest = ExtractSchemaResultType<typeof SchemaProcessTokenRequest>;

export const SchemaProcessMoveRequest = Vts.object({
    id: Vts.string({description: 'Process id'}),
    token: Vts.string({description: 'Token'}),
    entry: Vts.string({description: 'Target entry'})
}, {description: 'Move a token'});

export type ProcessMoveRequest = ExtractSchemaResultType<typeof SchemaProcessMoveRequest>;

export const SchemaProcessAdoptRequest = Vts.object({
    id: Vts.string({description: 'Process id'}),
    version: Vts.number({description: 'Target version'}),
    mapping: Vts.optional(Vts.object2(Vts.string(), Vts.string(), {description: 'Old entry id -> new entry id'})),
    check: Vts.optional(Vts.boolean({description: 'Only check'}))
}, {description: 'Adopt a definition version ("Übernehmen")'});

export type ProcessAdoptRequest = ExtractSchemaResultType<typeof SchemaProcessAdoptRequest>;

export const SchemaProcessCountResponse = SchemaDefaultReturn.extend({
    count: Vts.number({description: 'Affected tokens'})
}, {description: 'Affected tokens'});

export type ProcessCountResponse = ExtractSchemaResultType<typeof SchemaProcessCountResponse>;

export const SchemaProcessAdoptResponse = SchemaDefaultReturn.extend({
    report: Vts.optional(Vts.unknown({description: 'AdoptReport'}))
}, {description: 'Adopt report'});

export type ProcessAdoptResponse = ExtractSchemaResultType<typeof SchemaProcessAdoptResponse>;

export const SchemaProcessRetentionResponse = SchemaDefaultReturn.extend({
    days: Vts.number({description: 'Node default: days an ended / aborted process is kept (0 = forever)'}),
    failedDays: Vts.number({description: 'Node default: days a failed process is kept (0 = forever)'})
}, {description: 'Retention defaults of the node'});

export type ProcessRetentionResponse = ExtractSchemaResultType<typeof SchemaProcessRetentionResponse>;

export const SchemaProcessCleanupResponse = SchemaDefaultReturn.extend({
    deleted: Vts.number({description: 'Deleted root processes'})
}, {description: 'Result of a cleanup run'});

export type ProcessCleanupResponse = ExtractSchemaResultType<typeof SchemaProcessCleanupResponse>;