// New: plugin flowtree-plugin-email
import {type EntryHandlerRegistry, EntryPluginBase} from '@stefanwerfling/flowtree';
import {SendEmailHandler} from './SendEmailHandler.js';

/**
 * Entry plugin flowtree-plugin-email: the SendEmail entry.
 */
export class EmailPlugin extends EntryPluginBase {

    public registerEntries(registry: EntryHandlerRegistry): void {
        registry.register(new SendEmailHandler());
    }

}