import {SchemaDefaultReturn} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

export enum PluginStateName {
    disabled = 'disabled',
    loaded = 'loaded',
    failed = 'failed'
}

export const SchemaPluginEntry = Vts.object({
    name: Vts.string({description: 'Package name'}),
    version: Vts.string({description: 'Version'}),
    description: Vts.string({description: 'Description'}),
    author: Vts.string({description: 'Author'}),
    url: Vts.string({description: 'Homepage'}),
    path: Vts.string({description: 'Directory of the package'}),
    enabled: Vts.boolean({description: 'Enabled for this start'}),
    enabledNext: Vts.boolean({description: 'Enabled after the next start (admin decision)'}),
    isolated: Vts.boolean({description: 'Steps run in own worker threads for this start'}),
    isolatedNext: Vts.boolean({description: 'Isolated after the next start (admin decision)'}),
    state: Vts.enum(PluginStateName, {description: 'disabled, loaded or failed'}),
    error: Vts.or([Vts.string(), Vts.null()], {description: 'Load / register error'}),
    entries: Vts.array(Vts.object({
        type: Vts.string({description: 'Entry type'}),
        versions: Vts.array(Vts.number())
    }), {description: 'Entry types of the plugin'})
}, {description: 'Entry plugin found on this node'});

export type PluginEntry = ExtractSchemaResultType<typeof SchemaPluginEntry>;

export const SchemaPluginListResponse = SchemaDefaultReturn.extend({
    list: Vts.array(SchemaPluginEntry)
}, {description: 'Entry plugins'});

export type PluginListResponse = ExtractSchemaResultType<typeof SchemaPluginListResponse>;

export const SchemaPluginSaveRequest = Vts.object({
    name: Vts.string({description: 'Package name'}),
    enabled: Vts.boolean({description: 'Enable after the next start'}),
    isolated: Vts.optional(Vts.boolean({description: 'Run its steps in own worker threads after the next start, unchanged when missing'}))
}, {description: 'Enable or disable a plugin (applies on the next start of the node)'});

export type PluginSaveRequest = ExtractSchemaResultType<typeof SchemaPluginSaveRequest>;