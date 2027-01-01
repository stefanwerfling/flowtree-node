// New: built-in node entry Webhook (an HTTP call starts a process), E1 of flowtree docs/entries-roadmap.md
import {
    type ConfigFieldHint,
    ConfigWidget,
    type EntryHandler,
    type HandlerCredential,
    type Params,
    ParamSpecs,
    type ParamSpec,
    ParamType,
    type PortDefinition,
    Ports,
    type RunContext,
    Step,
    type StepResult,
    TriggerFilter
} from '@stefanwerfling/flowtree';
import {SchemaWebhookConfig, type WebhookConfig} from 'flowtree-node-schemas';
import {WebhookPath} from './WebhookPath.js';

/**
 * Webhook - start entry the node starts when its URL is called (`/hook/<workflow>/<path>`, HookRoute, like the
 * Webhook of n8n). It needs the HTTP routes of the node, so it is built into flowtree-node, not the flowtree core.
 * The node checks method and auth (credential "header": http-header, "basic": basic-auth) and passes the request as
 * params: `body`, `query`, `headers`, `route` (the :params of the path) and `method`. The answer goes immediately,
 * when the process ends or waits, or by a RespondWebhook entry (config response).
 */
export class WebhookHandler implements EntryHandler<WebhookConfig> {

    /**
     * Max. seconds a caller may wait.
     */
    public static readonly MAX_TIMEOUT = 300;

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Webhook';

    public readonly type = WebhookHandler.TYPE;
    public readonly version = 1;
    public readonly category = 'trigger';
    public readonly start = true;
    public readonly configSchema = SchemaWebhookConfig;
    public readonly credentials: readonly HandlerCredential[] = [
        {name: 'header', type: 'http-header', required: false},
        {name: 'basic', type: 'basic-auth', required: false}
    ];
    public readonly configHints: readonly ConfigFieldHint[] = [
        {path: 'path', label: 'Path'},
        {path: 'method', label: 'HTTP method'},
        {path: 'auth', label: 'Authentication'},
        {path: 'response', label: 'Answer'},
        {path: 'timeout', label: 'Wait for the answer at most', widget: ConfigWidget.seconds},
        {path: 'filter', label: 'Filter'}
    ];
    public readonly docs = [
        'Starts a process when its URL is called. The path may hold values, e.g. `orders/:id`.',
        '',
        '**Authentication:** none, a secret header (credential *header*) or user and password (credential *basic*).',
        '',
        '**Answer:** immediately (202 with the process id), when the process ends or waits (its values as JSON), or by a',
        '*RespondWebhook* entry.',
        '',
        '**Values:** `body`, `query`, `headers`, `route` (values of the path), `method`.',
        '',
        'With a *Filter* (rules like a Condition on these values) a call that does not match starts nothing and gets',
        '200 `{"filtered": true}`.',
        '',
        '**Ports:** `action`.'
    ].join('\n');

    public outputs(): readonly PortDefinition[] {
        return [{name: Ports.ACTION}];
    }

    /**
     * The request values.
     * @param {WebhookConfig} config
     * @param {readonly ParamSpec[]} input
     * @returns {ParamSpec[]}
     */
    public params(config: WebhookConfig, input: readonly ParamSpec[]): ParamSpec[] {
        const route = WebhookPath.normalize(config.path).split('/')
        .filter((s: string): boolean => WebhookPath.PARAM.test(s))
        .map((s: string): ParamSpec => ({path: `route.${s.slice(1)}`, type: ParamType.string, label: `Path value ${s}`}));

        return ParamSpecs.set(
            input,
            {path: 'body', type: ParamType.unknown, label: 'Request body'},
            {path: 'query', type: ParamType.object, label: 'Query values'},
            {path: 'headers', type: ParamType.object, label: 'Request headers'},
            {path: 'route', type: ParamType.object, label: 'Path values'},
            ...route,
            {path: 'method', type: ParamType.string, label: 'HTTP method'}
        );
    }

    /**
     * Check path and timeout.
     * @param {WebhookConfig} config
     * @returns {WebhookConfig}
     */
    public compile(config: WebhookConfig): WebhookConfig {
        const issues: string[] = [];
        const path = WebhookPath.check(config.path);

        if (path !== null) {
            issues.push(`path: ${path}`);
        }

        if (config.timeout !== undefined && (!Number.isFinite(config.timeout) || config.timeout < 1 || config.timeout > WebhookHandler.MAX_TIMEOUT)) {
            issues.push(`timeout: 1-${WebhookHandler.MAX_TIMEOUT} seconds`);
        }

        issues.push(...TriggerFilter.issues(config.filter));

        if (issues.length > 0) {
            throw new Error(issues.join('; '));
        }

        return {...config, path: WebhookPath.normalize(config.path)};
    }

    public run(_ctx: RunContext, params: Params): StepResult {
        return Step.next(Ports.ACTION, params);
    }

}