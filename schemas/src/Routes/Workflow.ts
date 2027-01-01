import {SchemaCompileIssueData, SchemaConditionConfig, SchemaConfigFieldHint, SchemaParamSpec, SchemaRecordUnknown, SchemaWorkflowDefinition} from '@stefanwerfling/flowtree/schemas';
import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

export const SchemaWorkflowTrigger = Vts.object({
    entry: Vts.string({description: 'Entry id'}),
    type: Vts.string({description: 'Entry type: Schedule, Webhook, ErrorTrigger'}),
    next: Vts.optional(Vts.or([Vts.number(), Vts.null()], {description: 'Schedule: next run, Unix ms'})),
    method: Vts.optional(Vts.string({description: 'Webhook: HTTP method'})),
    path: Vts.optional(Vts.string({description: 'Webhook: path below /hook/<workflow>/'})),
    filter: Vts.optional(SchemaConditionConfig)
}, {description: 'A trigger of the latest version'});

export type WorkflowTrigger = ExtractSchemaResultType<typeof SchemaWorkflowTrigger>;

export const SchemaWorkflowSummary = Vts.object({
    id: Vts.string({description: 'Workflow id'}),
    version: Vts.number({description: 'Latest version'}),
    name: Vts.string({description: 'Name'}),
    description: Vts.optional(Vts.string({description: 'Description'})),
    tenant: Vts.or([Vts.string(), Vts.null()], {description: 'Tenant'}),
    versions: Vts.number({description: 'Stored versions'}),
    processes: Vts.number({description: 'Processes not ended'}),
    failed: Vts.number({description: 'Failed processes'}),
    lastRun: Vts.or([Vts.number(), Vts.null()], {description: 'Start of the latest process, Unix ms'}),
    updated: Vts.number({description: 'Unix ms of the latest version'}),
    triggers: Vts.optional(Vts.array(SchemaWorkflowTrigger, {description: 'Triggers of the latest version (Schedule, Webhook, ErrorTrigger)'})),
    outcomes: Vts.optional(Vts.array(Vts.string(), {description: 'End outcomes of the latest version (ports of a SubWorkflow)'}))
}, {description: 'Workflow in the list'});

export type WorkflowSummary = ExtractSchemaResultType<typeof SchemaWorkflowSummary>;

export const SchemaWorkflowListResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaWorkflowSummary)
}, {description: 'Workflows'});

export type WorkflowListResponse = ExtractSchemaResultType<typeof SchemaWorkflowListResponse>;

export const SchemaWorkflowGetRequest = Vts.object({
    id: Vts.string({description: 'Workflow id'}),
    version: Vts.optional(Vts.number({description: 'Version, latest without'}))
}, {description: 'Load a workflow version'});

export type WorkflowGetRequest = ExtractSchemaResultType<typeof SchemaWorkflowGetRequest>;

export const SchemaWorkflowVersion = Vts.object({
    version: Vts.number({description: 'Version'}),
    hash: Vts.string({description: 'Hash'}),
    created: Vts.number({description: 'Unix ms'}),
    createdBy: Vts.or([Vts.string(), Vts.null()], {description: 'User name'}),
    processes: Vts.number({description: 'Processes on this version not ended'})
}, {description: 'Stored version'});

export type WorkflowVersion = ExtractSchemaResultType<typeof SchemaWorkflowVersion>;

export const SchemaWorkflowGetResponse = SchemaDefaultReturn.extend({
    definition: Vts.optional(SchemaWorkflowDefinition),
    versions: Vts.array(SchemaWorkflowVersion)
}, {description: 'Workflow version'});

export type WorkflowGetResponse = ExtractSchemaResultType<typeof SchemaWorkflowGetResponse>;

export const SchemaWorkflowSaveRequest = Vts.object({
    definition: SchemaWorkflowDefinition,
    validateOnly: Vts.optional(Vts.boolean({description: 'Only compile, do not store'}))
}, {description: 'Store a definition as a new version (the version field is set by the server)'});

export type WorkflowSaveRequest = ExtractSchemaResultType<typeof SchemaWorkflowSaveRequest>;

export const SchemaWorkflowSaveResponse = SchemaDefaultReturn.extend({
    ok: Vts.boolean({description: 'Compiled (and stored)'}),
    version: Vts.optional(Vts.number({description: 'Stored version'})),
    hash: Vts.optional(Vts.string({description: 'Hash'})),
    errors: Vts.array(SchemaCompileIssueData),
    warnings: Vts.array(SchemaCompileIssueData)
}, {description: 'Compile result'});

export type WorkflowSaveResponse = ExtractSchemaResultType<typeof SchemaWorkflowSaveResponse>;

export const SchemaPortInfo = Vts.object({
    name: Vts.string({description: 'Port'}),
    label: Vts.optional(Vts.string({description: 'Label'}))
}, {description: 'Port'});

export type PortInfo = ExtractSchemaResultType<typeof SchemaPortInfo>;

export const SchemaEntryTypeCredential = Vts.object({
    name: Vts.string({description: 'Credential slot'}),
    type: Vts.string({description: 'Credential type'}),
    required: Vts.boolean({description: 'Required'})
}, {description: 'Credential slot of an entry type'});

export const SchemaEntryTypeInfo = Vts.object({
    type: Vts.string({description: 'Entry type'}),
    version: Vts.number({description: 'Handler version'}),
    versions: Vts.array(Vts.number({description: 'Version'})),
    category: Vts.optional(Vts.string({description: 'Category'})),
    description: Vts.optional(Vts.string({description: 'Description'})),
    plugin: Vts.optional(Vts.string({description: 'Plugin package that brings the type, none for the basic entries'})),
    start: Vts.boolean({description: 'Trigger / start entry'}),
    join: Vts.boolean({description: 'Join entry (collects tokens)'}),
    inputs: Vts.array(SchemaPortInfo),
    outputs: Vts.array(SchemaPortInfo),
    credentials: Vts.array(SchemaEntryTypeCredential),
    configSchema: Vts.optional(Vts.unknown({description: 'vts schema description (Schema.describe()) of the config'})),
    configHints: Vts.optional(Vts.array(SchemaConfigFieldHint)),
    docs: Vts.optional(Vts.string({description: 'Documentation of the entry type (markdown subset, English)'}))
}, {description: 'Entry type (handler) available on this node; ports for the default config'});

export type EntryTypeInfo = ExtractSchemaResultType<typeof SchemaEntryTypeInfo>;

export const SchemaEntryCategoryInfo = Vts.object({
    key: Vts.string({description: 'Category key (EntryHandler.category)'}),
    label: Vts.string({description: 'English label'})
}, {description: 'A group of entry types'});

export type EntryCategoryInfo = ExtractSchemaResultType<typeof SchemaEntryCategoryInfo>;

export const SchemaEntryTypeListResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaEntryTypeInfo),
    categories: Vts.optional(Vts.array(SchemaEntryCategoryInfo))
}, {description: 'Entry types and the groups in display order'});

export type EntryTypeListResponse = ExtractSchemaResultType<typeof SchemaEntryTypeListResponse>;

export const SchemaEntryPortsRequest = Vts.object({
    type: Vts.string({description: 'Entry type'}),
    version: Vts.number({description: 'Handler version'}),
    config: Vts.unknown({description: 'Config'})
}, {description: 'Ports of an entry for a config (e.g. Switch cases)'});

export type EntryPortsRequest = ExtractSchemaResultType<typeof SchemaEntryPortsRequest>;

export const SchemaEntryPortsResponse = SchemaDefaultReturn.extend({
    inputs: Vts.array(SchemaPortInfo),
    outputs: Vts.array(SchemaPortInfo),
    errors: Vts.array(SchemaCompileIssueData)
}, {description: 'Ports and config errors'});

export type EntryPortsResponse = ExtractSchemaResultType<typeof SchemaEntryPortsResponse>;

export const SchemaWorkflowParamsRequest = Vts.object({
    definition: SchemaWorkflowDefinition,
    entry: Vts.optional(Vts.string({description: 'Only this entry, all without'}))
}, {description: 'Design-time params of a (draft) definition: what arrives at / leaves each entry'});

export type WorkflowParamsRequest = ExtractSchemaResultType<typeof SchemaWorkflowParamsRequest>;

export const SchemaPortParams = Vts.object({
    port: Vts.string({description: 'Output port'}),
    params: Vts.array(SchemaParamSpec)
}, {description: 'Params leaving on a port'});

export type PortParams = ExtractSchemaResultType<typeof SchemaPortParams>;

export const SchemaEntryParamFlow = Vts.object({
    entry: Vts.string({description: 'Entry id'}),
    input: Vts.array(SchemaParamSpec),
    outputs: Vts.array(SchemaPortParams)
}, {description: 'Params arriving at and leaving an entry'});

export type EntryParamFlow = ExtractSchemaResultType<typeof SchemaEntryParamFlow>;

export const SchemaWorkflowParamsResponse = SchemaDefaultReturn.extend({
    entries: Vts.array(SchemaEntryParamFlow)
}, {description: 'Design-time params per entry'});

export type WorkflowParamsResponse = ExtractSchemaResultType<typeof SchemaWorkflowParamsResponse>;
export const SchemaFollowUp = Vts.object({
    from: Vts.string({description: 'Entry type'}),
    port: Vts.string({description: 'Output port'}),
    to: Vts.string({description: 'Entry type that follows'}),
    count: Vts.number({description: 'Edges in the latest versions of all workflows'})
}, {description: 'How often an entry type follows a port of another type'});

export type FollowUp = ExtractSchemaResultType<typeof SchemaFollowUp>;

export const SchemaFollowUpResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaFollowUp)
}, {description: 'Follow-up statistics for suggestions on a free port'});

export type FollowUpResponse = ExtractSchemaResultType<typeof SchemaFollowUpResponse>;

export const SchemaEntrySampleRequest = Vts.object({
    workflow: Vts.string({description: 'Workflow id'}),
    entry: Vts.string({description: 'Entry id'})
}, {description: 'Values an entry got in the latest run with run data'});

export type EntrySampleRequest = ExtractSchemaResultType<typeof SchemaEntrySampleRequest>;

export const SchemaEntrySample = Vts.object({
    process: Vts.string({description: 'Process id'}),
    version: Vts.number({description: 'Workflow version of the run'}),
    at: Vts.number({description: 'Unix ms of the step'}),
    kind: Vts.string({description: 'Kind of the step: emit, wait, end, error ...'}),
    params: SchemaRecordUnknown,
    // missing output: the entry waits, ended, failed or split its params
    output: Vts.optional(SchemaRecordUnknown),
    ports: Vts.optional(Vts.array(Vts.string({description: 'Port the entry continued on'}))),
    message: Vts.optional(Vts.string({description: 'Message, e.g. the error'}))
}, {description: 'Input and output params of an entry in a run'});

export type EntrySample = ExtractSchemaResultType<typeof SchemaEntrySample>;

export const SchemaEntrySampleResponse = SchemaDefaultReturn.extend({
    sample: Vts.or([SchemaEntrySample, Vts.null()])
}, {description: 'Values of the latest run (null: no run with run data reached the entry)'});

export type EntrySampleResponse = ExtractSchemaResultType<typeof SchemaEntrySampleResponse>;

export const SchemaLatestRunRequest = Vts.object({
    workflow: Vts.string({description: 'Workflow id'}),
    process: Vts.optional(Vts.string({description: 'Process id (default: the latest process with run data)'}))
}, {description: 'Steps of the latest run of a workflow'});

export type LatestRunRequest = ExtractSchemaResultType<typeof SchemaLatestRunRequest>;

export const SchemaLatestRunPort = Vts.object({
    port: Vts.string({description: 'Port'}),
    count: Vts.number({description: 'Tokens the entry sent on it (a split sends one per element)'})
}, {description: 'A port taken in a run'});

export type LatestRunPort = ExtractSchemaResultType<typeof SchemaLatestRunPort>;

export const SchemaLatestRunEntry = Vts.object({
    entry: Vts.string({description: 'Entry id'}),
    count: Vts.number({description: 'Steps of the entry'}),
    kind: Vts.string({description: 'Kind of the last step: emit, wait, end, error ...'}),
    ports: Vts.array(SchemaLatestRunPort),
    message: Vts.optional(Vts.string({description: 'Message of the last step, e.g. the error'}))
}, {description: 'What an entry did in a run'});

export type LatestRunEntry = ExtractSchemaResultType<typeof SchemaLatestRunEntry>;

export const SchemaLatestRun = Vts.object({
    process: Vts.string({description: 'Process id'}),
    version: Vts.number({description: 'Workflow version of the run'}),
    status: Vts.string({description: 'Process status'}),
    at: Vts.number({description: 'Unix ms of the latest step'}),
    values: Vts.boolean({description: 'The run recorded values (trace mode "params")'}),
    entries: Vts.array(SchemaLatestRunEntry)
}, {description: 'Steps of a run per entry'});

export type LatestRun = ExtractSchemaResultType<typeof SchemaLatestRun>;

export const SchemaLatestRunResponse = SchemaDefaultReturn.extend({
    run: Vts.or([SchemaLatestRun, Vts.null()])
}, {description: 'The run (null: no run with run data)'});

export type LatestRunResponse = ExtractSchemaResultType<typeof SchemaLatestRunResponse>;
export const SchemaSchedulePreviewRequest = Vts.object({
    config: Vts.unknown({description: 'Config of a Schedule entry'}),
    count: Vts.optional(Vts.number({description: 'Runs (default 5, max 20)'}))
}, {description: 'Next runs of a Schedule config'});

export type SchedulePreviewRequest = ExtractSchemaResultType<typeof SchemaSchedulePreviewRequest>;

export const SchemaSchedulePreviewResponse = SchemaDefaultReturn.extend({
    runs: Vts.array(Vts.number(), {description: 'Next runs, Unix ms'}),
    errors: Vts.array(Vts.string(), {description: 'Problems of the config'})
}, {description: 'Next runs of a Schedule config'});

export type SchedulePreviewResponse = ExtractSchemaResultType<typeof SchemaSchedulePreviewResponse>;