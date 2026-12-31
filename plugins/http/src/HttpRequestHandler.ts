import {
    type ConfigFieldHint,
    ConfigWidget,
    type EntryHandler,
    ParamPath,
    type Params,
    type ParamSpec,
    ParamSpecs,
    ParamType,
    type PortDefinition,
    Ports,
    type RunContext,
    Step,
    type StepResult
} from '@stefanwerfling/flowtree';
import {type ExtractSchemaResultType, Vts} from 'vts';
import {NetworkGuard} from './NetworkGuard.js';

export enum HttpMethod {
    GET = 'GET',
    POST = 'POST',
    PUT = 'PUT',
    PATCH = 'PATCH',
    DELETE = 'DELETE',
    HEAD = 'HEAD'
}

export const SchemaHttpRequestConfig = Vts.object({
    method: Vts.enum(HttpMethod, {description: 'HTTP method'}),
    url: Vts.string({description: 'URL (http or https); urlParam replaces it when set in the params'}),
    urlParam: Vts.optional(Vts.string({description: 'Param path holding the URL'})),
    query: Vts.optional(Vts.object2(Vts.string(), Vts.string(), {description: 'Query parameters (added to the URL)'})),
    headers: Vts.optional(Vts.object2(Vts.string(), Vts.string(), {description: 'Request headers'})),
    bodyParam: Vts.optional(Vts.string({description: 'Param path whose value is sent as JSON body'})),
    responseParam: Vts.optional(Vts.string({description: 'Param path for {status, headers, body}, default response'})),
    timeoutMs: Vts.optional(Vts.number({description: 'Timeout, default 30000'})),
    failOnStatus: Vts.optional(Vts.boolean({description: 'Status >= 400 is an error (retry / error port), default true'})),
    maxBytes: Vts.optional(Vts.number({description: 'Max response size, default 5 MB'})),
    allowPrivateNetwork: Vts.optional(Vts.boolean({description: 'Allow loopback / private addresses, default false'}))
}, {description: 'HttpRequest config'});

export type HttpRequestConfig = ExtractSchemaResultType<typeof SchemaHttpRequestConfig>;

/**
 * Credential value of the slot "auth" (type http-header): one header, e.g. {name: 'Authorization', value: 'Bearer x'}.
 */
type HeaderCredential = {name: string; value: string;};

/**
 * HttpRequest - calls an HTTP API and puts {status, headers, body} into the params (JSON body parsed, text
 * otherwise). Optional credential "auth" (type http-header) adds a secret header resolved on the executing node.
 */
export class HttpRequestHandler implements EntryHandler<HttpRequestConfig> {

    public readonly type = 'HttpRequest';
    public readonly version = 1;
    public readonly category = 'integration';
    public readonly description = 'HTTP request (JSON or text), result in params.response';
    public readonly configSchema = SchemaHttpRequestConfig;
    public readonly configHints: readonly ConfigFieldHint[] = [
        {path: 'method', label: 'Method'},
        {path: 'url', label: 'URL'},
        {path: 'urlParam', label: 'URL from', widget: ConfigWidget.path},
        {path: 'query', label: 'Query parameters', widget: ConfigWidget.textMap},
        {path: 'headers', label: 'Headers', widget: ConfigWidget.textMap},
        {path: 'bodyParam', label: 'Body from', widget: ConfigWidget.path},
        {path: 'responseParam', label: 'Response name'},
        {path: 'timeoutMs', label: 'Timeout', widget: ConfigWidget.milliseconds},
        {path: 'failOnStatus', label: 'Error on status 400 and above'},
        {path: 'maxBytes', label: 'Max response size (bytes)'},
        {path: 'allowPrivateNetwork', label: 'Allow private network'}
    ];
    public readonly docs = [
        'Sends an HTTP request and stores the answer in the params.',
        '',
        'The answer is stored as *Response name* (default `response`) with `status`, `headers` and `body` (JSON is parsed).',
        'The body is the value of *Body from*, sent as JSON. A credential *auth* (http-header) adds its header.',
        '',
        'Addresses in private networks are blocked unless *Allow private network* is set. **Ports:** `action`;',
        'a status of 400 and above is an error (*On error* and *Retry* apply) unless *Error on status 400 and above* is off.'
    ].join('\n');
    public readonly credentials = [{name: 'auth', type: 'http-header', required: false}];

    public outputs(): readonly PortDefinition[] {
        return [{name: Ports.ACTION}];
    }

    /**
     * The response under responseParam (default response): status, headers, body.
     * @param {HttpRequestConfig} config
     * @param {readonly ParamSpec[]} input
     * @param {string} port
     * @returns {ParamSpec[]}
     */
    public params(config: HttpRequestConfig, input: readonly ParamSpec[], port: string): ParamSpec[] {
        if (port !== Ports.ACTION) {
            return [...input];
        }

        const key = config.responseParam ?? 'response';

        return ParamSpecs.set(input,
            {path: key, type: ParamType.object, description: 'HTTP response'},
            {path: `${key}.status`, type: ParamType.number, description: 'HTTP status code'},
            {path: `${key}.headers`, type: ParamType.object, description: 'Response headers'},
            {path: `${key}.body`, type: ParamType.unknown, description: 'Response body (JSON parsed when possible)'});
    }

    public compile(config: HttpRequestConfig): HttpRequestConfig {
        for (const path of [config.urlParam, config.bodyParam, config.responseParam]) {
            if (path !== undefined) {
                ParamPath.parse(path);
            }
        }

        if (config.urlParam === undefined) {
            HttpRequestHandler._url(config.url);
        }

        return config;
    }

    public async run(ctx: RunContext, params: Params, config: HttpRequestConfig): Promise<StepResult> {
        const fromParams = config.urlParam === undefined ? undefined : ParamPath.get(params, config.urlParam);
        const url = HttpRequestHandler._url(typeof fromParams === 'string' && fromParams !== '' ? fromParams : config.url);

        for (const [k, v] of Object.entries(config.query ?? {})) {
            url.searchParams.set(k, v);
        }

        if (config.allowPrivateNetwork !== true) {
            await NetworkGuard.assertPublic(url);
        }

        const headers = new Headers(config.headers ?? {});
        let body: string | undefined;

        if (config.bodyParam !== undefined && config.method !== HttpMethod.GET && config.method !== HttpMethod.HEAD) {
            body = JSON.stringify(ParamPath.get(params, config.bodyParam) ?? null);

            if (!headers.has('content-type')) {
                headers.set('content-type', 'application/json');
            }
        }

        if (ctx.credentials.has('auth')) {
            const secret = (await ctx.credentials.get('auth')).reveal<HeaderCredential>();

            headers.set(secret.name, secret.value);
        }

        const signal = AbortSignal.any([ctx.signal, AbortSignal.timeout(config.timeoutMs ?? 30_000)]);
        let response: Response;

        try {
            response = await fetch(url, {method: config.method, headers: headers, body: body, signal: signal, redirect: 'manual'});
        } catch (e) {
            // fetch hides the reason (TLS, DNS, refused) in cause
            const cause = (e as {cause?: {message?: unknown; code?: unknown;};}).cause;
            let reason = e instanceof Error ? e.message : String(e);

            if (typeof cause?.message === 'string') {
                reason = cause.message;
            }

            throw Object.assign(new Error(`HttpRequest: ${config.method} ${url.origin}${url.pathname} failed: ${reason}`), typeof cause?.code === 'string' ? {code: cause.code} : {});
        }

        const text = await HttpRequestHandler._read(response, config.maxBytes ?? 5_242_880);
        const type = response.headers.get('content-type') ?? '';
        let data: unknown = text;

        if (type.includes('json') && text !== '') {
            try {
                data = JSON.parse(text) as unknown;
            } catch {
                data = text;
            }
        }

        if (response.status >= 400 && config.failOnStatus !== false) {
            throw Object.assign(new Error(`HttpRequest: ${config.method} ${url.origin}${url.pathname} answered ${response.status}`), {code: response.status});
        }

        return Step.next(Ports.ACTION, ParamPath.set(params, config.responseParam ?? 'response', {
            status: response.status,
            headers: Object.fromEntries(response.headers.entries()),
            body: data
        }));
    }

    /**
     * Parse + check a URL.
     * @param {string} value
     * @returns {URL}
     * @throws {Error}
     */
    protected static _url(value: string): URL {
        let url: URL;

        try {
            url = new URL(value);
        } catch {
            throw new Error(`HttpRequest: "${value}" is not a URL`);
        }

        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
            throw new Error('HttpRequest: http or https URLs only');
        }

        return url;
    }

    /**
     * Read the body up to a limit.
     * @param {Response} response
     * @param {number} maxBytes
     * @returns {Promise<string>}
     */
    protected static async _read(response: Response, maxBytes: number): Promise<string> {
        if (response.body === null) {
            return '';
        }

        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let size = 0;

        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- stream chunks
            const {done, value} = await reader.read();

            if (done) {
                break;
            }

            size += value.byteLength;

            if (size > maxBytes) {
                // eslint-disable-next-line no-await-in-loop -- leaves the loop
                await reader.cancel();
                throw new Error(`HttpRequest: response larger than ${maxBytes} bytes`);
            }

            chunks.push(value);
        }

        return Buffer.concat(chunks).toString('utf8');
    }

}