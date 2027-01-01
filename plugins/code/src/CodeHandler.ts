// New: entry Code of the plugin flowtree-plugin-code (E4 of flowtree docs/entries-roadmap.md)
import {Script} from 'node:vm';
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
import {CodeRunner} from './CodeRunner.js';

export const SchemaCodeConfig = Vts.object({
    code: Vts.string({description: 'JavaScript, the body of async (params, console) => ...: change params or return new params'}),
    resultParam: Vts.optional(Vts.string({description: 'Param path for the returned value (then any JSON value may be returned)'})),
    timeoutMs: Vts.optional(Vts.number({description: 'Time limit, default 5000 (at most 60000)'})),
    memoryMb: Vts.optional(Vts.number({description: 'Memory limit in MB, default 64 (16 - 512)'}))
}, {description: 'Code config'});

export type CodeConfig = ExtractSchemaResultType<typeof SchemaCodeConfig>;

/**
 * Code - JavaScript on the params, in its own sandbox process per run (see CodeRunner): the code is the body of an
 * async function (params, console). It changes params in place or returns the new params (an object); with
 * resultParam the returned value goes there. Console output is noted in the run trace. Syntax errors show when the
 * workflow is saved.
 */
export class CodeHandler implements EntryHandler<CodeConfig> {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Code';

    /**
     * Limits.
     */
    public static readonly TIMEOUT = 5000;
    public static readonly MAX_TIMEOUT = 60000;
    public static readonly MEMORY = 64;
    public static readonly MAX_LENGTH = 100000;

    public readonly type = CodeHandler.TYPE;
    public readonly version = 1;
    public readonly category = 'integration';
    public readonly description = 'JavaScript on the params (sandbox)';
    public readonly configSchema = SchemaCodeConfig;
    public readonly configHints: readonly ConfigFieldHint[] = [
        {path: 'code', label: 'Code'},
        {path: 'resultParam', label: 'Result to', widget: ConfigWidget.path},
        {path: 'timeoutMs', label: 'Timeout', widget: ConfigWidget.milliseconds},
        {path: 'memoryMb', label: 'Memory (MB)'}
    ];
    public readonly docs = [
        'Runs JavaScript on the params, e.g.',
        '',
        '```js',
        'params.total = params.items.reduce((sum, i) => sum + i.price * i.count, 0);',
        'console.log("items", params.items.length);',
        '```',
        '',
        'Change `params` or `return {...}` new params; with *Result to* any returned value goes there. `await` works.',
        '`console.log` lines are shown in the run data of the step.',
        '',
        'The code runs in its own process: only the params and the JavaScript built-ins (Math, JSON, Date, Intl, ...),',
        'no modules, no files, no network, no timers. Limits: *Timeout* (default 5 s) and *Memory* (default 64 MB).',
        '',
        '**Ports:** `action`; an error of the code is an error of the step (*On error* and *Retry* apply).'
    ].join('\n');

    public outputs(): readonly PortDefinition[] {
        return [{name: Ports.ACTION}];
    }

    public params(config: CodeConfig, input: readonly ParamSpec[], port: string): ParamSpec[] {
        if (port !== Ports.ACTION || config.resultParam === undefined) {
            return [...input];
        }

        return ParamSpecs.set(input, {path: config.resultParam, type: ParamType.unknown, description: 'Value returned by the code'});
    }

    public compile(config: CodeConfig): CodeConfig {
        const issues: string[] = [];

        if (config.code.trim() === '') {
            issues.push('code: enter some JavaScript');
        } else if (config.code.length > CodeHandler.MAX_LENGTH) {
            issues.push(`code: longer than ${CodeHandler.MAX_LENGTH} characters`);
        } else {
            try {
                // compiled only (syntax check), never run here
                // eslint-disable-next-line no-new -- the constructor is the syntax check
                new Script(`(async function (params, console) {\n${config.code}\n})`, {filename: 'code.js', lineOffset: -1});
            } catch (e) {
                const at = e instanceof Error ? /code\.js:(\d+)/u.exec(e.stack ?? '') : null;

                issues.push(`code: ${e instanceof Error ? e.message : String(e)}${at === null ? '' : ` (line ${at[1]})`}`);
            }
        }

        if (config.timeoutMs !== undefined && (config.timeoutMs < 1 || config.timeoutMs > CodeHandler.MAX_TIMEOUT)) {
            issues.push(`timeoutMs: 1 - ${CodeHandler.MAX_TIMEOUT}`);
        }

        if (config.memoryMb !== undefined && (config.memoryMb < 16 || config.memoryMb > 512)) {
            issues.push('memoryMb: 16 - 512');
        }

        if (config.resultParam !== undefined) {
            try {
                ParamPath.parse(config.resultParam);
            } catch (e) {
                issues.push(`resultParam: ${e instanceof Error ? e.message : String(e)}`);
            }
        }

        if (issues.length > 0) {
            throw new Error(issues.join('; '));
        }

        return config;
    }

    public async run(ctx: RunContext, params: Params, config: CodeConfig): Promise<StepResult> {
        const outcome = await CodeRunner.run(config.code, params, {
            timeoutMs: config.timeoutMs ?? CodeHandler.TIMEOUT,
            memoryMb: config.memoryMb ?? CodeHandler.MEMORY,
            signal: ctx.signal
        });
        const note = outcome.console.length === 0 ? undefined : outcome.console.join('\n');

        if (config.resultParam !== undefined) {
            return Step.next(Ports.ACTION, ParamPath.set(outcome.params, config.resultParam, 'value' in outcome ? outcome.value : null), note);
        }

        if (!('value' in outcome)) {
            return Step.next(Ports.ACTION, outcome.params, note);
        }

        const value = outcome.value;

        if (value === null || typeof value !== 'object' || Array.isArray(value)) {
            throw new Error('Code: return an object (the new params) or nothing, or set Result to');
        }

        return Step.next(Ports.ACTION, value as Params, note);
    }

}