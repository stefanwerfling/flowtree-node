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