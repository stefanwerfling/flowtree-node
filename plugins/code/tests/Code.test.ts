import {
    EntryHandlerRegistry,
    ProcessStatus,
    registerBasicHandlers,
    TraceMode,
    type WorkflowDefinition,
    WorkflowRuntime
} from '@stefanwerfling/flowtree';
import {describe, expect, it} from 'vitest';
import CodePlugin from '../src/index.js';

const runtime = (): WorkflowRuntime => {
    const registry = registerBasicHandlers(new EntryHandlerRegistry());

    new CodePlugin({definition: {name: 'flowtree-plugin-code', description: '', version: '0.1.0', author: '', url: '', main: 'dist/index.js'}, path: '.'}).registerEntries(registry);

    return new WorkflowRuntime({handlers: registry});
};

const definition = (config: Record<string, unknown>): WorkflowDefinition => ({
    format: 2,
    id: 'code',
    version: 1,
    name: 'code',
    settings: {trace: TraceMode.steps},
    entries: [
        {id: 's', type: 'Start', typeVersion: 1, config: {}},
        {id: 'c', type: 'Code', typeVersion: 1, config: config},
        {id: 'e', type: 'End', typeVersion: 1, config: {}}
    ],
    edges: [{from: {entry: 's', port: 'action'}, to: {entry: 'c'}}, {from: {entry: 'c', port: 'action'}, to: {entry: 'e'}}]
});

const run = async(config: Record<string, unknown>, params: Record<string, unknown> = {}): Promise<{status: string; result: Record<string, unknown>; stop: string; note?: string;}> => {
    const rt = runtime();

    rt.loadDefinition(definition(config));

    const state = await rt.run(rt.create('code', {params: params}));

    return {
        status: state.status,
        result: state.result ?? {},
        stop: JSON.stringify(state.tokens[0]?.stop ?? null),
        note: state.trace?.find((t) => t.entry === 'c')?.message
    };
};

describe('Code entry', () => {
    it('changes the params, logs into the trace', async() => {
        const out = await run({code: 'params.total = params.items.reduce((s, i) => s + i.price * i.count, 0);\nconsole.log("items", params.items.length, {ok: true});\nconsole.warn("careful");'},
            {items: [{price: 2.5, count: 2}, {price: 1, count: 3}]});

        expect(out.status).toBe(ProcessStatus.ended);
        expect(out.result.total).toBe(8);
        expect(out.note).toBe('items 2 {"ok":true}\nwarn: careful');
    });

    it('returns new params or a value, awaits promises', async() => {
        expect((await run({code: 'await null; return {only: params.a * 2};'}, {a: 21})).result).toEqual({only: 42});
        expect((await run({code: 'return [1, 2, 3].map((x) => x * params.f);', resultParam: 'list'}, {f: 10})).result).toEqual({f: 10, list: [10, 20, 30]});
        expect((await run({code: 'return 5;'})).stop).toContain('return an object');
    });

    it('reports errors with the line, syntax errors when compiling', async() => {
        expect((await run({code: 'const a = 1;\nnull.x;'})).stop).toMatch(/TypeError: Cannot read properties of null.*\(line 2\)/u);
        expect((await run({code: 'throw new Error("bad order");'})).stop).toContain('Error: bad order (line 1)');
        expect(() => {
            runtime().loadDefinition(definition({code: 'let x = ;'}));
        }).toThrow(/code: Unexpected token/u);
    });

    it('stops endless loops, memory hogs and promises that never resolve', async() => {
        expect((await run({code: 'while (true) {}', timeoutMs: 300})).stop).toContain('timeout');
        expect((await run({code: 'const a = []; while (true) { a.push(new Array(100000).fill(1)); }', memoryMb: 32, timeoutMs: 20000})).stop).toMatch(/out of memory|timeout/u);
        expect((await run({code: 'await new Promise(() => undefined);'})).stop).toContain('did not finish');
    }, 30000);

    it('sees no host objects: no require, process, network or timers, no way out', async() => {
        const out = await run({code: [
            'const tries = {};',
            'const t = (k, f) => { try { tries[k] = String(f()); } catch (e) { tries[k] = "blocked " + e.name; } };',
            't("globals", () => [typeof require, typeof process, typeof fetch, typeof setTimeout, typeof module, typeof Buffer].join(","));',
            't("function", () => params.constructor.constructor("return process")());',
            't("console", () => console.log.constructor("return globalThis")());',
            't("eval", () => eval("1 + 1"));',
            't("async", () => (async () => 0).constructor("return 1")());',
            'try { await import("node:fs"); tries.import = "open"; } catch (e) { tries.import = "blocked " + e.name; }',
            'return tries;'
        ].join('\n')});

        expect(out.status).toBe(ProcessStatus.ended);
        expect(out.result).toEqual({
            globals: 'undefined,undefined,undefined,undefined,undefined,undefined',
            function: 'blocked EvalError',
            console: 'blocked EvalError',
            eval: 'blocked EvalError',
            async: 'blocked EvalError',
            import: expect.stringMatching(/^blocked/u) as unknown
        });
    });
});