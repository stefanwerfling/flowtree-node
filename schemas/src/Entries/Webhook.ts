// New: config schemas of the built-in node entries Webhook and RespondWebhook (E1 of flowtree docs/entries-roadmap.md)
import {SchemaConditionConfig} from '@stefanwerfling/flowtree/schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

/**
 * HTTP method of a webhook.
 */
export enum WebhookMethod {
    'GET' = 'GET',
    'POST' = 'POST',
    'PUT' = 'PUT',
    'PATCH' = 'PATCH',
    'DELETE' = 'DELETE'
}

/**
 * Authentication of a webhook call.
 */
export enum WebhookAuth {
    'none' = 'none',
    'header' = 'header',
    'basic' = 'basic'
}

/**
 * When a webhook call gets its answer.
 */
export enum WebhookResponse {
    'immediately' = 'immediately',
    'end' = 'end',
    'respond' = 'respond'
}

export const SchemaWebhookConfig = Vts.object({
    path: Vts.string({description: 'Part of the URL after /hook/<workflow>/, e.g. orders/:id (:id comes as route.id)'}),
    method: Vts.optional(Vts.enum(WebhookMethod, {description: 'HTTP method (default POST)'})),
    auth: Vts.optional(Vts.enum(WebhookAuth, {description: 'Who may call the URL: anybody, with a secret header or with user and password (set the credential in the tab Credentials)'})),
    response: Vts.optional(Vts.enum(WebhookResponse, {description: 'When the caller gets the answer'})),
    timeout: Vts.optional(Vts.number({description: 'Then the caller gets 202 with the process id (default 30 seconds, at most 300)'})),
    filter: Vts.optional(SchemaConditionConfig)
}, {description: 'Config of Webhook (an HTTP call starts a process)'});

export type WebhookConfig = ExtractSchemaResultType<typeof SchemaWebhookConfig>;

export const SchemaRespondWebhookConfig = Vts.object({
    status: Vts.optional(Vts.number({description: 'HTTP status (default 200)'})),
    headers: Vts.optional(Vts.object2(Vts.string(), Vts.string(), {description: 'Response headers, values may hold placeholders'})),
    bodyFrom: Vts.optional(Vts.string({description: 'Param path of the body (default: all params)'})),
    text: Vts.optional(Vts.string({description: 'Text body with placeholders instead of bodyFrom'}))
}, {description: 'Config of RespondWebhook (answers the webhook call that started the process)'});

export type RespondWebhookConfig = ExtractSchemaResultType<typeof SchemaRespondWebhookConfig>;

export const SchemaWebhookResponseData = Vts.object({
    status: Vts.number({description: 'HTTP status'}),
    headers: Vts.object2(Vts.string(), Vts.string(), {description: 'Response headers'}),
    body: Vts.optional(Vts.unknown())
}, {description: 'Answer of a webhook call (set by RespondWebhook)'});

export type WebhookResponseData = ExtractSchemaResultType<typeof SchemaWebhookResponseData>;