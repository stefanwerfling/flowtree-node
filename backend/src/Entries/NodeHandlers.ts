// New: built-in entries of flowtree-node (need the server: HTTP routes), see flowtree docs/entries-roadmap.md
import type {EntryHandlerRegistry} from '@stefanwerfling/flowtree';
import {CounterStore, type SharedCounters} from '../Engine/CounterStore.js';
import {RespondWebhookHandler} from './RespondWebhookHandler.js';
import {SharedCounterHandler} from './SharedCounterHandler.js';
import {WebhookHandler} from './WebhookHandler.js';

/**
 * Register the built-in node entries (Webhook, RespondWebhook, SharedCounter) next to the basic entries of flowtree.
 * @param {EntryHandlerRegistry} registry
 * @param {SharedCounters} [counters] store of SharedCounter (default: table counter)
 * @returns {EntryHandlerRegistry}
 */
export const registerNodeHandlers = (registry: EntryHandlerRegistry, counters: SharedCounters = new CounterStore()): EntryHandlerRegistry => registry
.register(new WebhookHandler())
.register(new RespondWebhookHandler())
.register(new SharedCounterHandler(counters));