import {SchemaDefaultReturn} from 'figtree-schemas';
import {type PluginEntry, SchemaPluginListResponse} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * Entry plugins API (plugin/*).
 */
export class Plugin {

    /**
     * Plugins found on the node.
     * @returns {Promise<PluginEntry[]>}
     */
    public static async list(): Promise<PluginEntry[]> {
        return (await ApiCall.get('plugin/list', SchemaPluginListResponse)).list;
    }

    /**
     * Enable / disable and isolate for the next start.
     * @param {string} name
     * @param {boolean} enabled
     * @param {boolean} isolated unchanged when undefined
     */
    public static async save(name: string, enabled: boolean, isolated?: boolean): Promise<void> {
        await ApiCall.post('plugin/save', isolated === undefined ? {name: name, enabled: enabled} : {name: name, enabled: enabled, isolated: isolated}, SchemaDefaultReturn);
    }

}