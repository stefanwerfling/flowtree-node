// New: built-in entries Webhook / RespondWebhook and the WebhookService
import {
    type CredentialRef,
    EntryHandlerRegistry,
    MemoryExecutionQueue,
    MemoryProcessStore,
    ProcessEngine,
    type ProcessState,
    ProcessStatus,
    BasicHandlers,
    type WorkflowDefinition,
    WorkflowCompiler
} from '@stefanwerfling/flowtree';
import {describe, expect, it} from 'vitest';
import {NodeHandlers} from '../../src/Entries/NodeHandlers.js';
import {WebhookPath} from '../../src/Entries/WebhookPath.js';
import {type HookEntry, type HookHost, WebhookService} from '../../src/Services/WebhookService.js';
import {WorkflowService} from '../../src/Services/WorkflowService.js';

const registry = (): EntryHandlerRegistry => NodeHandlers.register(BasicHandlers.register(new EntryHandlerRegistry()));

type Entry = {id: string; type: string; config: Record<string, unknown>; credentials?: Record<string, CredentialRef>;};

const workflow = (id: string, entries: Entry[], edges: [string, string][]): WorkflowDefinition => ({
    format: 2,
    id: id,
    version: 1,
    name: id,
    entries: entries.map((e): WorkflowDefinition['entries'][number] => ({...e, typeVersion: 1, name: e.id})),
    edges: edges.map(([from, to]): WorkflowDefinition['edges'][number] => ({from: {entry: from, port: 'action'}, to: {entry: to}}))
});

const errors = (definition: WorkflowDefinition): string[] => {
    const result = WorkflowCompiler.compile(definition, registry());

    return result.ok ? [] : result.errors.map((i): string => i.message);
};

/**
 * Engine with the node entries and a host for the WebhookService.
 * @param {Record<string, unknown>} secrets
 * @returns {{engine: ProcessEngine; queue: MemoryExecutionQueue; hooks: WebhookService}}
 */
const setup = (secrets: Record<string, unknown> = {}): {engine: ProcessEngine; queue: MemoryExecutionQueue; hooks: WebhookService;} => {
    const queue = new MemoryExecutionQueue();
    const engine = new ProcessEngine({store: new MemoryProcessStore(), queue: queue, runtime: {handlers: registry()}});
    const host: HookHost = {
        start: async(hook: HookEntry, params): Promise<ProcessState> => engine.start(hook.workflow, {
            version: hook.version, start: hook.entry, params: params, tenant: hook.tenant, triggerSource: WebhookService.SOURCE
        }),
        get: async(id: string): Promise<ProcessState | null> => engine.get(id),
        secret: async(_hook: HookEntry, ref: CredentialRef): Promise<unknown> => secrets[ref.id],
        now: (): number => Date.now(),
        sleep: async(ms: number): Promise<void> => new Promise<void>((resolve) => {
            setTimeout(resolve, ms);
        })
    };

    return {engine: engine, queue: queue, hooks: new WebhookService(host)};
};

describe('WebhookPath', () => {
    it('checks and matches paths with values', () => {
        expect(WebhookPath.check('/orders/:id/')).toBeNull();
        expect(WebhookPath.check('')).toContain('enter a path');
        expect(WebhookPath.check('a b')).toContain('letters, digits');
        expect(WebhookPath.check(':id/:id')).toContain('used twice');
        expect(WebhookPath.match('orders/:id', '/Orders/4%2F2')).toEqual({id: '4/2'});
        expect(WebhookPath.match('orders/:id', 'orders')).toBeNull();
        expect(WebhookPath.match('orders/new', 'orders/old')).toBeNull();
        expect(WebhookPath.fixedSegments('orders/:id/items')).toBe(2);
    });
});

describe('Webhook entries', () => {
    it('are checked by the compiler', () => {
        expect(errors(workflow('a', [{id: 'h', type: 'Webhook', config: {path: 'orders/:id', method: 'POST'}}, {id: 'e', type: 'End', config: {}}], [['h', 'e']]))).toEqual([]);
        expect(errors(workflow('a', [{id: 'h', type: 'Webhook', config: {path: 'a b', timeout: 900}}, {id: 'e', type: 'End', config: {}}], [['h', 'e']])).join(' '))
        .toMatch(/letters.*1-300/u);
        expect(errors(workflow('a', [
            {id: 's', type: 'Start', config: {}},
            {id: 'r', type: 'RespondWebhook', config: {status: 99, text: 'x', bodyFrom: 'a'}},
            {id: 'e', type: 'End', config: {}}
        ], [['s', 'r'], ['r', 'e']])).join(' ')).toMatch(/100-599.*either a text body/u);
    });

    it('lists the triggers of a definition', () => {
        const list = WorkflowService.triggers(workflow('a', [
            {id: 'h', type: 'Webhook', config: {path: '/orders/'}},
            {id: 's', type: 'Schedule', config: {rules: [{every: 'minutes', interval: 5}], timezone: 'UTC'}},
            {id: 'x', type: 'ErrorTrigger', config: {filter: {field: 'failed.error', op: 'contains', value: 'disk'}}}
        ], []), 0);

        expect(list).toEqual([
            {entry: 'h', type: 'Webhook', method: 'POST', path: 'orders'},
            {entry: 's', type: 'Schedule', next: 300_000},
            {entry: 'x', type: 'ErrorTrigger', filter: {field: 'failed.error', op: 'contains', value: 'disk'}}
        ]);
        expect(WorkflowService.schedulePreview({rules: [{every: 'cron', cron: '99 * * * *'}]}).errors[0]).toContain('0-59');
    });
});

describe('WebhookService', () => {
    const respondFlow = workflow('orders', [
        {id: 'h', type: 'Webhook', config: {path: 'orders/:id', method: 'POST', response: 'respond'}},
        {id: 'r', type: 'RespondWebhook', config: {status: 201, headers: {'X-Order': '{{params.route.id}}', 'Set-Cookie': 'x'}, bodyFrom: 'body.order'}},
        {id: 'r2', type: 'RespondWebhook', config: {text: 'second'}},
        {id: 'e', type: 'End', config: {}}
    ], [['h', 'r'], ['r', 'r2'], ['r2', 'e']]);

    it('starts the process and answers by RespondWebhook once', async() => {
        const {engine, hooks} = setup();

        await engine.deploy(respondFlow);
        await engine.listen();
        hooks.register(respondFlow);

        const answer = await hooks.call({workflow: 'orders', path: 'orders/7', method: 'post', headers: {}, query: {}, body: {order: {total: 3}}});

        expect(answer).toEqual({status: 201, headers: {'X-Order': '7'}, body: {total: 3}});
        expect(await hooks.call({workflow: 'orders', path: 'orders/7', method: 'GET', headers: {}, query: {}, body: null})).toMatchObject({status: 405});
        expect(await hooks.call({workflow: 'orders', path: 'other', method: 'POST', headers: {}, query: {}, body: null})).toMatchObject({status: 404});
        expect(await hooks.call({workflow: 'none', path: 'orders/7', method: 'POST', headers: {}, query: {}, body: null})).toMatchObject({status: 404});
    });

    it('answers immediately and passes the request without secrets', async() => {
        const {engine, queue, hooks} = setup({tok: {name: 'X-Token', value: 's3cret'}});
        const def = workflow('in', [
            {id: 'h', type: 'Webhook', config: {path: 'in', auth: 'header'}, credentials: {header: {id: 'tok', type: 'http-header'}}},
            {id: 'e', type: 'End', config: {}}
        ], [['h', 'e']]);

        await engine.deploy(def);
        await engine.listen();
        hooks.register(def);

        expect(await hooks.call({workflow: 'in', path: 'in', method: 'POST', headers: {'x-token': 'wrong'}, query: {}, body: null})).toMatchObject({status: 401});

        const answer = await hooks.call({workflow: 'in', path: '/in/', method: 'POST', headers: {'X-Token': 's3cret', 'Cookie': 'a=b', 'X-Other': ['1', '2']}, query: {q: '1'}, body: {a: 1}});

        expect(answer.status).toBe(202);
        await queue.idle();

        const state = await engine.get((answer.body as {id: string;}).id);

        expect(state?.status).toBe(ProcessStatus.ended);
        expect(state?.triggerSource).toBe(WebhookService.SOURCE);
        expect(state?.result).toEqual({body: {a: 1}, query: {q: '1'}, headers: {'x-other': '1, 2'}, route: {}, method: 'POST'});
    });

    it('starts nothing when the filter does not match', async() => {
        const {engine, queue, hooks} = setup();
        const def = workflow('paid', [
            {id: 'h', type: 'Webhook', config: {path: 'pay', filter: {field: 'body.status', op: 'eq', value: 'paid'}}},
            {id: 'e', type: 'End', config: {}}
        ], [['h', 'e']]);

        expect(errors(def)).toEqual([]);
        expect(errors(workflow('x', [{id: 'h', type: 'Webhook', config: {path: 'x', filter: {rules: []}}}, {id: 'e', type: 'End', config: {}}], [['h', 'e']])).join(' '))
        .toMatch(/filter: rules: at least one rule/u);

        await engine.deploy(def);
        await engine.listen();
        hooks.register(def);

        expect(await hooks.call({workflow: 'paid', path: 'pay', method: 'POST', headers: {}, query: {}, body: {status: 'open'}})).toEqual({status: 200, headers: expect.any(Object), body: {filtered: true}});

        const answer = await hooks.call({workflow: 'paid', path: 'pay', method: 'POST', headers: {}, query: {}, body: {status: 'paid'}});

        expect(answer.status).toBe(202);
        await queue.idle();
        expect((await engine.get((answer.body as {id: string;}).id))?.status).toBe(ProcessStatus.ended);
    });

    it('checks basic auth and the rate', async() => {
        const {engine, hooks} = setup({pw: {user: 'bot', password: 'pa:ss'}});
        const def = workflow('b', [
            {id: 'h', type: 'Webhook', config: {path: 'b', auth: 'basic', response: 'end'}, credentials: {basic: {id: 'pw', type: 'basic-auth'}}},
            {id: 'e', type: 'End', config: {}}
        ], [['h', 'e']]);
        const basic = (v: string): Record<string, string> => ({authorization: `Basic ${Buffer.from(v).toString('base64')}`});

        await engine.deploy(def);
        await engine.listen();
        hooks.register(def);

        expect((await hooks.call({workflow: 'b', path: 'b', method: 'POST', headers: basic('bot:nope'), query: {}, body: null})).headers)
        .toEqual({'WWW-Authenticate': 'Basic realm="flowtree"'});
        expect(await hooks.call({workflow: 'b', path: 'b', method: 'POST', headers: basic('bot:pa:ss'), query: {}, body: {x: 1}}))
        .toMatchObject({status: 200, body: {body: {x: 1}, method: 'POST'}});

        hooks.rate = 2;
        expect(await hooks.call({workflow: 'b', path: 'b', method: 'POST', headers: {}, query: {}, body: null})).toMatchObject({status: 429});
    });

    it('keeps the latest version', () => {
        const hooks = new WebhookService();

        expect(hooks.register({...respondFlow, version: 2})).toBe(true);
        expect(hooks.register(respondFlow)).toBe(false);
        expect(hooks.list('orders').map((h): number => h.version)).toEqual([2]);
    });
});