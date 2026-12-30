import {SchemaTaskFieldError, SchemaTaskInfo, TaskPriority} from '@stefanwerfling/flowtree/schemas';
import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

/**
 * Status of a task row.
 */
export enum TaskStatus {
    open = 'open',
    claimed = 'claimed',
    done = 'done',
    cancelled = 'cancelled',
    expired = 'expired'
}

/**
 * Task list scope: mine = claimed by me or assigned to me by name, queue = unclaimed tasks of my groups / role /
 * unassigned, all = every task (task_admin).
 */
export enum TaskScope {
    mine = 'mine',
    queue = 'queue',
    all = 'all'
}

export const SchemaTaskCandidates = Vts.object({
    users: Vts.array(Vts.string({description: 'User name'})),
    groups: Vts.array(Vts.string({description: 'Group name'})),
    roles: Vts.array(Vts.string({description: 'Role'}))
}, {description: 'Candidates of a task (empty = every user with task_work)'});

export type TaskCandidates = ExtractSchemaResultType<typeof SchemaTaskCandidates>;

export const SchemaTaskListItem = Vts.object({
    id: Vts.string({description: 'Task id'}),
    process: Vts.string({description: 'Process id'}),
    workflow: Vts.string({description: 'Workflow id'}),
    workflowName: Vts.string({description: 'Workflow name'}),
    entry: Vts.string({description: 'Entry id'}),
    title: Vts.string({description: 'Title'}),
    priority: Vts.enum(TaskPriority, {description: 'Priority'}),
    due: Vts.or([Vts.number(), Vts.null()], {description: 'Due, Unix ms'}),
    created: Vts.number({description: 'Unix ms'}),
    status: Vts.enum(TaskStatus, {description: 'Status'}),
    claimedBy: Vts.or([Vts.string(), Vts.null()], {description: 'User id'}),
    claimedByName: Vts.or([Vts.string(), Vts.null()], {description: 'User name'}),
    completedBy: Vts.or([Vts.string(), Vts.null()], {description: 'User id'}),
    completedByName: Vts.or([Vts.string(), Vts.null()], {description: 'User name'}),
    completedAt: Vts.or([Vts.number(), Vts.null()], {description: 'Unix ms'}),
    outcome: Vts.or([Vts.string(), Vts.null()], {description: 'Chosen outcome (done)'}),
    candidates: SchemaTaskCandidates
}, {description: 'Task (list view, no form)'});

export type TaskListItem = ExtractSchemaResultType<typeof SchemaTaskListItem>;

export const SchemaTaskListRequest = Vts.object({
    scope: Vts.enum(TaskScope, {description: 'Scope'}),
    status: Vts.optional(Vts.array(Vts.enum(TaskStatus), {description: 'Status filter, default open + claimed'})),
    workflow: Vts.optional(Vts.string({description: 'Workflow id'})),
    process: Vts.optional(Vts.string({description: 'Process id'})),
    overdue: Vts.optional(Vts.boolean({description: 'Only tasks past their due time'})),
    offset: Vts.optional(Vts.number({description: 'Offset'})),
    limit: Vts.optional(Vts.number({description: 'Limit (max. 500)'}))
}, {description: 'Task list filter'});

export type TaskListRequest = ExtractSchemaResultType<typeof SchemaTaskListRequest>;

export const SchemaTaskListResponse = SchemaDefaultReturn.extend({
    total: Vts.number({description: 'Matching tasks'}),
    list: Vts.array(SchemaTaskListItem)
}, {description: 'Tasks'});

export type TaskListResponse = ExtractSchemaResultType<typeof SchemaTaskListResponse>;

export const SchemaTaskDetail = SchemaTaskListItem.extend({
    info: Vts.or([SchemaTaskInfo, Vts.null()], {description: 'Task as rendered by the entry (null when no longer waiting)'}),
    needsClaim: Vts.boolean({description: 'Must be claimed before submitting'}),
    canClaim: Vts.boolean({description: 'The user may claim it now'}),
    canSubmit: Vts.boolean({description: 'The user may submit it now'})
}, {description: 'Task with form (only for candidates, the claimer and task_admin)'});

export type TaskDetail = ExtractSchemaResultType<typeof SchemaTaskDetail>;

export const SchemaTaskGetResponse = SchemaDefaultReturn.extend({
    task: SchemaTaskDetail
}, {description: 'Task'});

export type TaskGetResponse = ExtractSchemaResultType<typeof SchemaTaskGetResponse>;

export const SchemaTaskSubmitRequest = Vts.object({
    id: Vts.string({description: 'Task id'}),
    outcome: Vts.string({description: 'Chosen outcome'}),
    values: Vts.object2(Vts.string(), Vts.unknown(), {description: 'Form values'})
}, {description: 'Submit a task'});

export type TaskSubmitRequest = ExtractSchemaResultType<typeof SchemaTaskSubmitRequest>;

export const SchemaTaskSubmitResponse = SchemaDefaultReturn.extend({
    ok: Vts.boolean({description: 'Accepted (the process continues)'}),
    errors: Vts.array(SchemaTaskFieldError, {description: 'Field errors when not accepted'})
}, {description: 'Submit result'});

export type TaskSubmitResponse = ExtractSchemaResultType<typeof SchemaTaskSubmitResponse>;

export const SchemaTaskAssignRequest = Vts.object({
    id: Vts.string({description: 'Task id'}),
    candidates: Vts.optional(SchemaTaskCandidates),
    claimedBy: Vts.optional(Vts.or([Vts.string(), Vts.null()], {description: 'User id to hand the task to, null = unclaim'}))
}, {description: 'Reassign a task (task_admin)'});

export type TaskAssignRequest = ExtractSchemaResultType<typeof SchemaTaskAssignRequest>;

export const SchemaTaskCountResponse = SchemaDefaultReturn.extend({
    mine: Vts.number({description: 'Open tasks claimed by / assigned to me'}),
    queue: Vts.number({description: 'Unclaimed tasks of my groups / role'}),
    overdue: Vts.number({description: 'Of both, past their due time'})
}, {description: 'Task counts (bell)'});

export type TaskCountResponse = ExtractSchemaResultType<typeof SchemaTaskCountResponse>;