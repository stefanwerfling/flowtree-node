// New: plugin flowtree-plugin-code
import {type EntryHandlerRegistry, EntryPluginBase} from '@stefanwerfling/flowtree';
import {CodeHandler} from './CodeHandler.js';

/**
 * Entry plugin flowtree-plugin-code: the Code entry.
 */
export class CodePlugin extends EntryPluginBase {

    public registerEntries(registry: EntryHandlerRegistry): void {
        registry.register(new CodeHandler());
    }

}