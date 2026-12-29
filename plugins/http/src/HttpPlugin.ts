import {type EntryHandlerRegistry, EntryPluginBase} from '@stefanwerfling/flowtree';
import {HttpRequestHandler} from './HttpRequestHandler.js';

/**
 * Entry plugin flowtree-plugin-http: the HttpRequest entry.
 */
export class HttpPlugin extends EntryPluginBase {

    public registerEntries(registry: EntryHandlerRegistry): void {
        registry.register(new HttpRequestHandler());
    }

}