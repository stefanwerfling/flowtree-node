// New: config schema of the built-in node entry SharedCounter (E2 of flowtree docs/entries-roadmap.md)
import {type ExtractSchemaResultType, Vts} from 'vts';

export const SchemaSharedCounterConfig = Vts.object({
    name: Vts.string({description: 'Name of the counter, shared by all processes of the tenant'}),
    step: Vts.optional(Vts.number({description: 'Added on every run (default 1)'})),
    start: Vts.optional(Vts.number({description: 'Value before the first run (default 0)'})),
    reset: Vts.optional(Vts.boolean({description: 'Set to start instead of counting'})),
    target: Vts.optional(Vts.string({description: 'Param path of the value (default: the name)'}))
}, {description: 'Config of SharedCounter (a number shared by the processes of the tenant, e.g. invoice numbers)'});

export type SharedCounterConfig = ExtractSchemaResultType<typeof SchemaSharedCounterConfig>;