import {createServer, type IncomingMessage, type Server, type ServerResponse} from 'node:http';
import type {AddressInfo} from 'node:net';
import {
    EntryHandlerRegistry,
    MemoryCredentialProvider,
    ProcessStatus,
    registerBasicHandlers,
    type WorkflowDefinition,
    WorkflowRuntime
} from '@stefanwerfling/flowtree';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import HttpPlugin, {NetworkGuard} from '../src/index.js';

let server: Server;
let base = '';
const seen: {method: string; url: string; auth: string; body: string;}[] = [];

beforeAll(async() => {
    server = createServer((req: IncomingMessage, res: ServerResponse) => {
        const chunks: Buffer[] = [];

        req.on('data', (c: Buffer) => chunks.push(c));
        req.on('end', () => {
            seen.push({method: req.method ?? '', url: req.url ?? '', auth: String(req.headers.authorization ?? ''), body: Buffer.concat(chunks).toString('utf8')});

            if (req.url?.startsWith('/fail') === true) {
                res.writeHead(503, {'content-type': 'text/plain'});
                res.end('down');
                return;
            }

            res.writeHead(200, {'content-type': 'application/json'});
            res.end(JSON.stringify({ok: true, text: 'grüße 😀'}));
        });
    });
    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve());
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async() => {
    await new Promise<void>((resolve) => {
        server.close(() => resolve());
    });
});

const runtime = (): WorkflowRuntime => {
    const registry = registerBasicHandlers(new EntryHandlerRegistry());

    new HttpPlugin({definition: {name: 'flowtree-plugin-http', description: '', version: '0.1.0', author: '', url: '', main: 'dist/index.js'}, path: '.'}).registerEntries(registry);

    return new WorkflowRuntime({
        handlers: registry,
        credentials: new MemoryCredentialProvider([{id: 'api', type: 'http-header', value: {name: 'Authorization', value: 'Bearer s3cret'}}])
    });
};

const definition = (config: Record<string, unknown>): WorkflowDefinition => ({
    format: 2,
    id: 'http',
    version: 1,
    name: 'http',
    entries: [
        {id: 's', type: 'Start', typeVersion: 1, config: {}},
        {id: 'h', type: 'HttpRequest', typeVersion: 1, config: config, credentials: {auth: {id: 'api', type: 'http-header'}}},
        {id: 'e', type: 'End', typeVersion: 1, config: {}}
    ],
    edges: [
        {from: {entry: 's', port: 'action'}, to: {entry: 'h'}},
        {from: {entry: 'h', port: 'action'}, to: {entry: 'e'}}
    ]
});

describe('NetworkGuard', () => {
    it('classifies addresses', () => {
        for (const a of ['127.0.0.1', '10.1.2.3', '192.168.0.1', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '0.0.0.0']) {
            expect(NetworkGuard.isPrivate(a), a).toBe(true);
        }

        for (const a of ['1.1.1.1', '8.8.8.8', '2606:4700:4700::1111']) {
            expect(NetworkGuard.isPrivate(a), a).toBe(false);
        }
    });
});

describe('HttpRequest entry', () => {
    it('posts a param as JSON with the credential header and stores the response', async() => {
        const rt = runtime();

        rt.loadDefinition(definition({method: 'POST', url: `${base}/api`, query: {q: 'x y'}, bodyParam: 'order', allowPrivateNetwork: true}));

        const state = await rt.run(rt.create('http', {params: {order: {id: 7}}}));

        expect(state.status).toBe(ProcessStatus.ended);
        expect(state.result).toMatchObject({order: {id: 7}, response: {status: 200, body: {ok: true, text: 'grüße 😀'}}});
        expect(seen.at(-1)).toEqual({method: 'POST', url: '/api?q=x+y', auth: 'Bearer s3cret', body: '{"id":7}'});
    });

    it('fails on error status and refuses private networks by default', async() => {
        const rt = runtime();

        rt.loadDefinition(definition({method: 'GET', url: `${base}/fail`, allowPrivateNetwork: true}));

        const failed = await rt.run(rt.create('http'));

        expect(failed.status).toBe(ProcessStatus.failed);
        expect(JSON.stringify(failed.tokens[0]?.stop)).toContain('answered 503');

        const guarded = runtime();

        guarded.loadDefinition({...definition({method: 'GET', url: `${base}/api`}), id: 'guarded'});

        const blocked = await guarded.run(guarded.create('guarded'));

        expect(JSON.stringify(blocked.tokens[0]?.stop)).toContain('private network address');
    });

    it('rejects invalid URLs at compile time', () => {
        expect(() => runtime().loadDefinition(definition({method: 'GET', url: 'ftp://x'}))).toThrow(/http or https/u);
    });
});