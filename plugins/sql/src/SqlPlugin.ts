// New: plugin flowtree-plugin-sql
import {type EntryHandlerRegistry, EntryPluginBase} from '@stefanwerfling/flowtree';
import {SqlHandler} from './SqlHandler.js';

/**
 * Entry plugin flowtree-plugin-sql: the Sql entry.
 */
export class SqlPlugin extends EntryPluginBase {

    public registerEntries(registry: EntryHandlerRegistry): void {
        registry.register(new SqlHandler());
    }

}