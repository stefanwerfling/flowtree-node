import {ProcessStatus} from '@stefanwerfling/flowtree/schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

/**
 * WebSocket path of the event stream.
 */
export const WS_EVENTS_PATH = '/ws/v1/events';

export const SchemaProcessEvent = Vts.object({
    type: Vts.equal('process' as const, {description: 'Event type'}),
    id: Vts.string({description: 'Process id'}),
    workflow: Vts.string({description: 'Workflow id'}),
    version: Vts.number({description: 'Version'}),
    status: Vts.enum(ProcessStatus, {description: 'Status'}),
    parentId: Vts.or([Vts.string(), Vts.null()], {description: 'Parent'}),
    revision: Vts.number({description: 'Revision'}),
    deleted: Vts.optional(Vts.boolean({description: 'Process was deleted'}))
}, {description: 'A stored process changed'});

export type ProcessEvent = ExtractSchemaResultType<typeof SchemaProcessEvent>;

export const SchemaWorkflowEvent = Vts.object({
    type: Vts.equal('workflow' as const, {description: 'Event type'}),
    id: Vts.string({description: 'Workflow id'}),
    version: Vts.number({description: 'New version'})
}, {description: 'A workflow version was stored'});

export type WorkflowEvent = ExtractSchemaResultType<typeof SchemaWorkflowEvent>;

export const SchemaNodeEvent = Vts.or([SchemaProcessEvent, SchemaWorkflowEvent], {description: 'Event of the node'});

export type NodeEvent = ExtractSchemaResultType<typeof SchemaNodeEvent>;

/**
 * Client -> server: subscribe to the processes of one workflow / one process (default all).
 */
export const SchemaEventSubscribe = Vts.object({
    workflow: Vts.optional(Vts.string({description: 'Workflow id'})),
    process: Vts.optional(Vts.string({description: 'Process id'}))
}, {description: 'Event filter'});

export type EventSubscribe = ExtractSchemaResultType<typeof SchemaEventSubscribe>;