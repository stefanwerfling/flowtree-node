// New: sandbox process of the Code entry
import {spawn} from 'node:child_process';

/**
 * Outcome of a run.
 */
export type CodeOutcome = {

    /**
     * Returned value (undefined: the code returned nothing).
     */
    value?: unknown;

    /**
     * Params after the run (changed in place by the code).
     */
    params: Record<string, unknown>;

    /**
     * Console lines.
     */
    console: string[];
};

/**
 * Limits of a run.
 */
export type CodeLimits = {
    timeoutMs: number;
    memoryMb: number;
    signal: AbortSignal;
};

/**
 * Script of the sandbox process (CommonJS, run with -e: it needs no file). It reads {code, params, timeoutMs} from
 * stdin, runs the code in a vm context that holds no object of this realm (params come as JSON text, console is
 * defined inside, the result leaves as JSON text) and writes one JSON line.
 */
const RUNNER = String.raw`'use strict';
const vm = require('node:vm');
const write = process.stdout.write.bind(process.stdout);
let input = '';
const finish = (o) => { write(JSON.stringify(o) + '\n'); };
const PRELUDE = "var __p = JSON.parse(__params); var __lines = []; var __size = 0; var __out;" +
    "var console = (function () {" +
    "  function text(a) { try { return typeof a === 'string' ? a : JSON.stringify(a); } catch (e) { return String(a); } }" +
    "  function add(level) { return function () { if (__lines.length >= 200 || __size > 20000) { return; }" +
    "    var t = level + Array.prototype.map.call(arguments, text).join(' '); __size += t.length; __lines.push(t.slice(0, 2000)); }; }" +
    "  return Object.freeze({log: add(''), info: add(''), debug: add(''), warn: add('warn: '), error: add('error: ')});" +
    "})();" +
    "function __done(v) { try { __out = JSON.stringify(v === undefined ? {params: __p} : {params: __p, value: v}); }" +
    "  catch (e) { __out = JSON.stringify({error: 'the result is no JSON: ' + e.message}); } }" +
    "function __fail(e) { __out = JSON.stringify({error: e && e.stack ? String(e.stack) : String(e)}); }";
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => { input += c; });
process.stdin.on('end', () => {
    try {
        const job = JSON.parse(input);
        const context = vm.createContext({__params: JSON.stringify(job.params)}, {codeGeneration: {strings: false, wasm: false}, microtaskMode: 'afterEvaluate'});
        vm.runInContext(PRELUDE, context);
        new vm.Script('var __run = async function (params, console) {\n' + job.code + '\n};', {filename: 'code.js', lineOffset: -1}).runInContext(context);
        // no timers, no I/O in the context: all of the work are microtasks, drained before this call returns
        vm.runInContext('__run(__p, console).then(__done, __fail);', context, {timeout: job.timeoutMs});
        const out = vm.runInContext('__out', context);
        const lines = vm.runInContext('JSON.stringify(__lines)', context);
        finish({out: typeof out === 'string' ? out : JSON.stringify({error: 'the code did not finish (it waits for a promise that is never resolved)'}), console: lines});
    } catch (e) {
        finish({out: JSON.stringify({error: e && e.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? 'timeout' : String(e && e.stack ? e.stack : e)}), console: '[]'});
    }
});`;

/**
 * CodeRunner - runs the code of a Code entry in a new Node.js process per run: permission model on (no file system,
 * no child processes, no workers, no addons), no code generation from strings, empty environment, heap limit,
 * killed after the timeout. Inside, the code sees only its params (a copy), console and the JavaScript built-ins:
 * no require / import, no process, no timers, no network API. At most PARALLEL processes at the same time.
 */
export class CodeRunner {

    /**
     * Sandbox processes at the same time (per node process / plugin worker).
     */
    public static readonly PARALLEL = 4;

    /**
     * Max. size of the output (bytes).
     */
    public static readonly MAX_OUTPUT = 10_485_760;

    /**
     * Running processes.
     * @protected
     */
    protected static _running = 0;

    /**
     * Waiting runs.
     * @protected
     */
    protected static _queue: (() => void)[] = [];

    /**
     * Run code on params.
     * @param {string} code body of an async function (params, console)
     * @param {Record<string, unknown>} params
     * @param {CodeLimits} limits
     * @returns {Promise<CodeOutcome>}
     */
    public static async run(code: string, params: Record<string, unknown>, limits: CodeLimits): Promise<CodeOutcome> {
        await CodeRunner._slot(limits.signal);

        try {
            return await CodeRunner._spawn(code, params, limits);
        } finally {
            CodeRunner._running--;
            CodeRunner._queue.shift()?.();
        }
    }

    /**
     * Line and message of an error of the code (stack frames of the sandbox removed).
     * @param {string} stack
     * @returns {string}
     */
    public static message(stack: string): string {
        const lines = stack.split('\n');
        const at = /code\.js:(\d+):(\d+)/u.exec(stack);

        return `${lines[0]}${at === null ? '' : ` (line ${at[1]})`}`;
    }

    /**
     * Wait for a free slot.
     * @param {AbortSignal} signal
     * @returns {Promise<void>}
     * @protected
     */
    protected static async _slot(signal: AbortSignal): Promise<void> {
        if (CodeRunner._running < CodeRunner.PARALLEL) {
            CodeRunner._running++;
            return;
        }

        await new Promise<void>((resolve, reject): void => {
            const waiting = {go: (): void => undefined};
            const cancel = (): void => {
                CodeRunner._queue = CodeRunner._queue.filter((q: () => void): boolean => q !== waiting.go);
                reject(new Error('Code: cancelled'));
            };

            waiting.go = (): void => {
                signal.removeEventListener('abort', cancel);
                CodeRunner._running++;
                resolve();
            };
            signal.addEventListener('abort', cancel, {once: true});
            CodeRunner._queue.push(waiting.go);
        });
    }

    /**
     * One sandbox process.
     * @param {string} code
     * @param {Record<string, unknown>} params
     * @param {CodeLimits} limits
     * @returns {Promise<CodeOutcome>}
     * @protected
     */
    protected static async _spawn(code: string, params: Record<string, unknown>, limits: CodeLimits): Promise<CodeOutcome> {
        limits.signal.throwIfAborted();

        const child = spawn(process.execPath, [
            '--permission',
            '--disallow-code-generation-from-strings',
            `--max-old-space-size=${Math.max(16, Math.trunc(limits.memoryMb))}`,
            '-e',
            RUNNER
        ], {env: {}, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true});

        const output = await new Promise<{stdout: string; stderr: string; reason: string | null;}>((resolve): void => {
            let stdout = '';
            let stderr = '';
            let reason: string | null = null;
            const kill = (why: string): void => {
                reason ??= why;
                child.kill('SIGKILL');
            };
            // the vm timeout stops loops; the kill is the backstop (start of the process included)
            const timer = setTimeout((): void => {
                kill('timeout');
            }, limits.timeoutMs + 2000);
            const abort = (): void => {
                kill('cancelled');
            };

            limits.signal.addEventListener('abort', abort, {once: true});
            child.stdout.setEncoding('utf8');
            child.stderr.setEncoding('utf8');
            child.stdout.on('data', (chunk: string): void => {
                stdout += chunk;

                if (stdout.length > CodeRunner.MAX_OUTPUT) {
                    kill(`the result is larger than ${CodeRunner.MAX_OUTPUT} bytes`);
                }
            });
            child.stderr.on('data', (chunk: string): void => {
                stderr = `${stderr}${chunk}`.slice(-4000);
            });
            child.on('error', (e: Error): void => {
                reason ??= e.message;
            });
            child.on('close', (): void => {
                clearTimeout(timer);
                limits.signal.removeEventListener('abort', abort);
                resolve({stdout: stdout, stderr: stderr, reason: reason});
            });
            child.stdin.on('error', (): void => undefined);
            child.stdin.end(JSON.stringify({code: code, params: params, timeoutMs: limits.timeoutMs}));
        });

        if (output.reason !== null) {
            throw new Error(`Code: ${output.reason}`);
        }

        const line = output.stdout.trim().split('\n').pop() ?? '';

        if (line === '') {
            throw new Error(/heap|memory/iu.test(output.stderr) ? `Code: out of memory (${limits.memoryMb} MB)` : `Code: the sandbox ended without a result ${output.stderr.trim().split('\n').pop() ?? ''}`.trim());
        }

        const frame = JSON.parse(line) as {out: string; console: string;};
        const result = JSON.parse(frame.out) as {error?: string; params?: Record<string, unknown>; value?: unknown;};
        const lines = JSON.parse(frame.console) as string[];

        if (result.error !== undefined) {
            throw Object.assign(new Error(`Code: ${CodeRunner.message(result.error)}`), {console: lines});
        }

        return {...'value' in result ? {value: result.value} : {}, params: result.params ?? {}, console: lines};
    }

}