import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

export const SchemaNodeInfoResponse = SchemaDefaultReturn.extend({
    node: Vts.string({description: 'Node id'}),
    version: Vts.string({description: 'flowtree-node version'}),
    uptime: Vts.number({description: 'Seconds'}),
    entryTypes: Vts.number({description: 'Registered entry types'}),
    workflows: Vts.number({description: 'Workflows'}),
    processes: Vts.object2(Vts.string(), Vts.number(), {description: 'Processes per status'}),
    queue: Vts.object({
        ready: Vts.number(),
        delayed: Vts.number(),
        pending: Vts.number(),
        dead: Vts.number()
    }, {description: 'Execution queue'})
}, {description: 'Node state'});

export type NodeInfoResponse = ExtractSchemaResultType<typeof SchemaNodeInfoResponse>;

export const SchemaNodeStatsRequest = Vts.object({
    days: Vts.optional(Vts.number({description: 'Days per period (1 - 90), default 14'}))
}, {description: 'Statistics of the node over a period'});

export type NodeStatsRequest = ExtractSchemaResultType<typeof SchemaNodeStatsRequest>;

export const SchemaNodeStatsResponse = SchemaDefaultReturn.extend({
    days: Vts.number({description: 'Days per period'}),
    since: Vts.number({description: 'Unix ms, start of the period; bucket i covers since + i days'}),
    started: Vts.array(Vts.number(), {description: 'Processes created per day'}),
    ended: Vts.array(Vts.number(), {description: 'Processes ended per day (last update)'}),
    failed: Vts.array(Vts.number(), {description: 'Processes failed per day (last update)'}),
    tasksDone: Vts.array(Vts.number(), {description: 'User tasks done per day'}),
    previous: Vts.object({
        started: Vts.number(),
        ended: Vts.number(),
        failed: Vts.number(),
        tasksDone: Vts.number(),
        avgTaskSeconds: Vts.or([Vts.number(), Vts.null()])
    }, {description: 'Totals of the period before'}),
    tasks: Vts.object({
        open: Vts.number({description: 'Open (not claimed)'}),
        claimed: Vts.number({description: 'Claimed'}),
        overdue: Vts.number({description: 'Open or claimed past their due date'})
    }, {description: 'Active user tasks now'}),
    avgTaskSeconds: Vts.or([Vts.number(), Vts.null()], {description: 'Average time from creation to done of the tasks done in the period'})
}, {description: 'Node statistics'});

export type NodeStatsResponse = ExtractSchemaResultType<typeof SchemaNodeStatsResponse>;