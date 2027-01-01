// New: built-in entries of flowtree-node (need the server: HTTP routes), see flowtree docs/entries-roadmap.md
import type {EntryHandlerRegistry} from '@stefanwerfling/flowtree';
import {RespondWebhookHandler} from './RespondWebhookHandler.js';
import {WebhookHandler} from './WebhookHandler.js';

/**
 * Register the built-in node entries (Webhook, RespondWebhook) next to the basic entries of flowtree.
 * @param {EntryHandlerRegistry} registry
 * @returns {EntryHandlerRegistry}
 */
export const registerNodeHandlers = (registry: EntryHandlerRegistry): EntryHandlerRegistry => registry
.register(new WebhookHandler())
.register(new RespondWebhookHandler());