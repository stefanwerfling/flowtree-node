// New: built-in entries of flowtree-node (need the server: HTTP routes), see flowtree docs/entries-roadmap.md
import type {EntryHandlerRegistry} from '@stefanwerfling/flowtree';
import {CounterStore, type SharedCounters} from '../Engine/CounterStore.js';
import {type Notifier, NotificationService} from '../Services/NotificationService.js';
import {NotifyHandler} from './NotifyHandler.js';
import {RespondWebhookHandler} from './RespondWebhookHandler.js';
import {SharedCounterHandler} from './SharedCounterHandler.js';
import {WebhookHandler} from './WebhookHandler.js';

/**
 * NodeHandlers - the built-in entries of flowtree-node.
 */
export class NodeHandlers {

    /**
     * Register the built-in node entries (Webhook, RespondWebhook, SharedCounter, Notify) next to the basic entries of flowtree.
     * @param {EntryHandlerRegistry} registry
     * @param {SharedCounters} [counters] store of SharedCounter (default: table counter)
     * @param {Notifier} [notifier] messages of Notify (default: table notification)
     * @returns {EntryHandlerRegistry}
     */
    public static register(registry: EntryHandlerRegistry, counters: SharedCounters = new CounterStore(), notifier: Notifier = new NotificationService()): EntryHandlerRegistry {
        return registry
        .register(new WebhookHandler())
        .register(new RespondWebhookHandler())
        .register(new SharedCounterHandler(counters))
        .register(new NotifyHandler(notifier));
    }

}