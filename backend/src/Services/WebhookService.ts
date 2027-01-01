// New: webhooks of the latest workflow versions (E1 of flowtree docs/entries-roadmap.md)
import {timingSafeEqual} from 'node:crypto';
import {
    type CredentialRef,
    type ProcessState,
    ProcessStatus,
    StopReason,
    TriggerFilter,
    type WorkflowDefinition
} from '@stefanwerfling/flowtree';
import {type WebhookConfig, WebhookAuth, WebhookMethod, WebhookResponse, type WebhookResponseData} from 'flowtree-node-schemas';
import {RespondWebhookHandler} from '../Entries/RespondWebhookHandler.js';
import {WebhookHandler} from '../Entries/WebhookHandler.js';
import {WebhookPath} from '../Entries/WebhookPath.js';

/**
 * A webhook of a workflow version.
 */
export type HookEntry = {
    workflow: string;
    version: number;
    entry: string;
    tenant: string | null;
    config: WebhookConfig;
    credentials: Record<string, CredentialRef>;
};

/**
 * A call of a webhook.
 */
export type HookRequest = {
    workflow: string;
    path: string;
    method: string;
    headers: Record<string, string | string[] | undefined>;
    query: Record<string, unknown>;
    body: unknown;
};

/**
 * Answer to a call.
 */
export type HookAnswer = {
    status: number;
    headers: Record<string, string>;
    body: unknown;
};

/**
 * What the service needs from the node (EngineService; replaced in tests).
 */
export type HookHost = {
    start(hook: HookEntry, params: Record<string, unknown>): Promise<ProcessState>;
    get(id: string): Promise<ProcessState | null>;
    secret(hook: HookEntry, ref: CredentialRef): Promise<unknown>;
    now(): number;
    sleep(ms: number): Promise<void>;
};

/**
 * WebhookService - the Webhook entries of the latest workflow versions and their calls
 * (`/hook/<workflow>/<path>`, HookRoute): finds the hook (a path without params wins), checks the method, the rate
 * (per hook and minute) and the auth (credential "header": http-header {name, value}; "basic": basic-auth
 * {user, password}; compared in constant time), starts the process with body, query, headers (without credentials
 * and cookies), route and method, and answers immediately, when the process ends or waits, or by RespondWebhook.
 */
export class WebhookService {

    /**
     * Trigger source of a webhook start.
     */
    public static readonly SOURCE = 'webhook';

    /**
     * Default calls per hook and minute.
     */
    public static readonly RATE_PER_MINUTE = 120;

    /**
     * Calls per hook and minute.
     */
    public rate: number = WebhookService.RATE_PER_MINUTE;

    /**
     * Seconds a caller waits by default.
     */
    public static readonly TIMEOUT = 30;

    /**
     * Request headers never passed to the process.
     */
    public static readonly HIDDEN_HEADERS: readonly string[] = ['authorization', 'proxy-authorization', 'cookie'];

    /**
     * Response headers a RespondWebhook may not set.
     */
    public static readonly BLOCKED_HEADERS: readonly string[] = ['set-cookie', 'content-length', 'transfer-encoding', 'connection'];

    /**
     * Instance.
     * @protected
     */
    protected static _instance: WebhookService | null = null;

    /**
     * Hooks per workflow.
     * @protected
     */
    protected _hooks: Map<string, HookEntry[]> = new Map();

    /**
     * Known version per workflow.
     * @protected
     */
    protected _versions: Map<string, number> = new Map();

    /**
     * Calls of the current minute per hook.
     * @protected
     */
    protected _calls: Map<string, {minute: number; count: number;}> = new Map();

    /**
     * Constructor.
     * @param {HookHost|null} _host null: set later (setHost)
     */
    public constructor(protected _host: HookHost | null = null) {
    }

    /**
     * Instance.
     * @returns {WebhookService}
     */
    public static getInstance(): WebhookService {
        WebhookService._instance ??= new WebhookService();

        return WebhookService._instance;
    }

    /**
     * Set the node.
     * @param {HookHost} host
     */
    public setHost(host: HookHost): void {
        this._host = host;
    }

    /**
     * Take the webhooks of a workflow version (older versions than the known one are ignored).
     * @param {WorkflowDefinition} definition
     * @returns {boolean}
     */
    public register(definition: WorkflowDefinition): boolean {
        const known = this._versions.get(definition.id);

        if (known !== undefined && definition.version < known) {
            return false;
        }

        const hooks = definition.entries
        .filter((e): boolean => e.type === WebhookHandler.TYPE)
        .map((e): HookEntry => {
            const config = e.config as WebhookConfig;

            return {
                workflow: definition.id,
                version: definition.version,
                entry: e.id,
                tenant: definition.tenant ?? null,
                config: {...config, path: WebhookPath.normalize(config.path)},
                credentials: e.credentials ?? {}
            };
        });

        this._versions.set(definition.id, definition.version);

        if (hooks.length === 0) {
            this._hooks.delete(definition.id);
        } else {
            this._hooks.set(definition.id, hooks);
        }

        return true;
    }

    /**
     * Webhooks of a workflow (all without).
     * @param {string} [workflow]
     * @returns {HookEntry[]}
     */
    public list(workflow?: string): HookEntry[] {
        return workflow === undefined ? [...this._hooks.values()].flat() : this._hooks.get(workflow) ?? [];
    }

    /**
     * Hook of a call.
     * @param {string} workflow
     * @param {string} path
     * @param {string} method
     * @returns {{hook: HookEntry; route: Record<string, string>}|{status: number}} status 404 / 405 when none fits
     */
    public find(workflow: string, path: string, method: string): {hook: HookEntry; route: Record<string, string>;} | {status: number;} {
        const matches = (this._hooks.get(workflow) ?? [])
        .map((hook: HookEntry): {hook: HookEntry; route: Record<string, string> | null;} => ({hook: hook, route: WebhookPath.match(hook.config.path, path)}))
        .filter((m): m is {hook: HookEntry; route: Record<string, string>;} => m.route !== null)
        .sort((a, b): number => WebhookPath.fixedSegments(b.hook.config.path) - WebhookPath.fixedSegments(a.hook.config.path));

        if (matches.length === 0) {
            return {status: 404};
        }

        const upper = method.toUpperCase();

        return matches.find((m): boolean => (m.hook.config.method ?? WebhookMethod.POST) === upper) ?? {status: 405};
    }

    /**
     * Handle a call.
     * @param {HookRequest} request
     * @returns {Promise<HookAnswer>}
     */
    public async call(request: HookRequest): Promise<HookAnswer> {
        const host = this._host;

        if (host === null) {
            return WebhookService._json(503, {message: 'not ready'});
        }

        const found = this.find(request.workflow, request.path, request.method);

        if (!('hook' in found)) {
            return WebhookService._json(found.status, {message: found.status === 404 ? 'no webhook here' : 'method not allowed'});
        }

        const {hook, route} = found;

        if (!this._rate(hook, host.now())) {
            return WebhookService._json(429, {message: 'too many calls'});
        }

        const headers = WebhookService.headers(request.headers);

        if (!await this._authorized(hook, headers, host)) {
            return {status: 401, headers: hook.config.auth === WebhookAuth.basic ? {'WWW-Authenticate': 'Basic realm="flowtree"'} : {}, body: {message: 'unauthorized'}};
        }

        const hidden = new Set(WebhookService.HIDDEN_HEADERS);

        if (hook.config.auth === WebhookAuth.header) {
            const name = await this._headerName(hook, host);

            if (name !== null) {
                hidden.add(name);
            }
        }

        const params: Record<string, unknown> = {
            body: request.body ?? null,
            query: request.query,
            headers: Object.fromEntries(Object.entries(headers).filter(([name]): boolean => !hidden.has(name))),
            route: route,
            method: request.method.toUpperCase()
        };

        if (!TriggerFilter.matches(hook.config.filter, params)) {
            return WebhookService._json(200, {filtered: true});
        }

        let state: ProcessState;

        try {
            state = await host.start(hook, params);
        } catch (e) {
            return WebhookService._json(500, {message: `not started: ${e instanceof Error ? e.message : String(e)}`});
        }

        const mode = hook.config.response ?? WebhookResponse.immediately;

        if (mode === WebhookResponse.immediately) {
            return WebhookService._json(202, {id: state.id});
        }

        const until = host.now() + (Math.min(hook.config.timeout ?? WebhookService.TIMEOUT, WebhookHandler.MAX_TIMEOUT) * 1000);
        const done = (s: ProcessState): boolean => WebhookService._settled(s) || (mode === WebhookResponse.respond && s.global[RespondWebhookHandler.GLOBAL] !== undefined);
        const last = await this._await(state.id, until, done, host) ?? state;

        return WebhookService.answer(last, mode);
    }

    /**
     * Request headers lower case, lists joined.
     * @param {Record<string, string|string[]|undefined>} headers
     * @returns {Record<string, string>}
     */
    public static headers(headers: Record<string, string | string[] | undefined>): Record<string, string> {
        const result: Record<string, string> = {};

        for (const [name, value] of Object.entries(headers)) {
            if (value !== undefined) {
                result[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : value;
            }
        }

        return result;
    }

    /**
     * Answer of a process state.
     * @param {ProcessState} state
     * @param {WebhookResponse} mode end / respond
     * @returns {HookAnswer}
     */
    public static answer(state: ProcessState, mode: WebhookResponse): HookAnswer {
        const response = state.global[RespondWebhookHandler.GLOBAL] as WebhookResponseData | undefined;

        if (mode === WebhookResponse.respond && response !== undefined) {
            const headers: Record<string, string> = {};

            for (const [name, value] of Object.entries(response.headers)) {
                if (!WebhookService.BLOCKED_HEADERS.includes(name.toLowerCase())) {
                    headers[name] = value;
                }
            }

            return {status: response.status, headers: headers, body: response.body};
        }

        if (state.status === ProcessStatus.failed || state.status === ProcessStatus.aborted) {
            const stop = state.tokens.find((t): boolean => t.stop?.reason === StopReason.error)?.stop;

            return WebhookService._json(500, {id: state.id, status: state.status, error: stop?.error?.message ?? stop?.message ?? null});
        }

        if (state.status === ProcessStatus.ended && mode === WebhookResponse.end) {
            return WebhookService._json(200, state.result ?? {});
        }

        // running (timeout), waiting, or ended without an answer of RespondWebhook
        return WebhookService._json(state.status === ProcessStatus.ended ? 200 : 202, {id: state.id, status: state.status});
    }

    /**
     * Process ended, failed, aborted or waits.
     * @param {ProcessState} state
     * @returns {boolean}
     * @protected
     */
    protected static _settled(state: ProcessState): boolean {
        return state.status === ProcessStatus.ended || state.status === ProcessStatus.failed ||
            state.status === ProcessStatus.aborted || state.status === ProcessStatus.waiting;
    }

    /**
     * JSON answer.
     * @param {number} status
     * @param {unknown} body
     * @returns {HookAnswer}
     * @protected
     */
    protected static _json(status: number, body: unknown): HookAnswer {
        return {status: status, headers: {}, body: body};
    }

    /**
     * Count a call (false: over the rate).
     * @param {HookEntry} hook
     * @param {number} now
     * @returns {boolean}
     * @protected
     */
    protected _rate(hook: HookEntry, now: number): boolean {
        const key = `${hook.workflow}/${hook.entry}`;
        const minute = Math.floor(now / 60000);
        const calls = this._calls.get(key);

        if (calls === undefined || calls.minute !== minute) {
            this._calls.set(key, {minute: minute, count: 1});
            return true;
        }

        calls.count++;

        return calls.count <= this.rate;
    }

    /**
     * Check the auth of a call.
     * @param {HookEntry} hook
     * @param {Record<string, string>} headers lower case
     * @param {HookHost} host
     * @returns {Promise<boolean>}
     * @protected
     */
    protected async _authorized(hook: HookEntry, headers: Record<string, string>, host: HookHost): Promise<boolean> {
        const auth = hook.config.auth ?? WebhookAuth.none;

        if (auth === WebhookAuth.none) {
            return true;
        }

        const ref = hook.credentials[auth === WebhookAuth.header ? 'header' : 'basic'] as CredentialRef | undefined;

        // auth without a credential: nobody gets in
        if (ref === undefined) {
            return false;
        }

        let secret: unknown;

        try {
            secret = await host.secret(hook, ref);
        } catch {
            return false;
        }

        const value = (secret ?? {}) as Record<string, unknown>;

        if (auth === WebhookAuth.header) {
            const name = typeof value.name === 'string' ? value.name.toLowerCase() : '';

            return name !== '' && typeof value.value === 'string' && WebhookService._same(headers[name] ?? '', value.value);
        }

        const given = /^Basic\s+(.+)$/iu.exec(headers.authorization ?? '')?.[1];

        if (given === undefined || typeof value.user !== 'string' || typeof value.password !== 'string') {
            return false;
        }

        return WebhookService._same(Buffer.from(given, 'base64').toString('utf8'), `${value.user}:${value.password}`);
    }

    /**
     * Name of the secret header (lower case), hidden from the process.
     * @param {HookEntry} hook
     * @param {HookHost} host
     * @returns {Promise<string|null>}
     * @protected
     */
    protected async _headerName(hook: HookEntry, host: HookHost): Promise<string | null> {
        const ref = hook.credentials.header as CredentialRef | undefined;

        if (ref === undefined) {
            return null;
        }

        try {
            const value = await host.secret(hook, ref) as Record<string, unknown> | null;

            return typeof value?.name === 'string' ? value.name.toLowerCase() : null;
        } catch {
            return null;
        }
    }

    /**
     * Equal texts in constant time.
     * @param {string} a
     * @param {string} b
     * @returns {boolean}
     * @protected
     */
    protected static _same(a: string, b: string): boolean {
        const x = Buffer.from(a);
        const y = Buffer.from(b);

        return x.length === y.length && timingSafeEqual(x, y);
    }

    /**
     * Wait for a process state (polling the store, the process may run on another node).
     * @param {string} id
     * @param {number} until
     * @param {(state: ProcessState) => boolean} done
     * @param {HookHost} host
     * @returns {Promise<ProcessState|null>} the last state read
     * @protected
     */
    protected async _await(id: string, until: number, done: (state: ProcessState) => boolean, host: HookHost): Promise<ProcessState | null> {
        let last: ProcessState | null = null;
        let delay = 50;

        while (host.now() < until) {
            // eslint-disable-next-line no-await-in-loop
            last = await host.get(id);

            if (last === null || done(last)) {
                return last;
            }

            // eslint-disable-next-line no-await-in-loop
            await host.sleep(Math.min(delay, Math.max(0, until - host.now())));
            delay = Math.min(delay * 2, 500);
        }

        return last;
    }

}