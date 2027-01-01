// New: built-in node entry SharedCounter (counter across processes, E2 of flowtree docs/entries-roadmap.md)
import {
    type ConfigFieldHint,
    ConfigWidget,
    type EntryHandler,
    ParamPath,
    type Params,
    ParamSpecs,
    type ParamSpec,
    ParamType,
    type PortDefinition,
    Ports,
    type RunContext,
    Step,
    type StepResult
} from '@stefanwerfling/flowtree';
import {SchemaSharedCounterConfig, type SharedCounterConfig} from 'flowtree-node-schemas';
import type {SharedCounters} from '../Engine/CounterStore.js';

/**
 * SharedCounter - like the Counter of flowtree, but one value for all processes of the tenant, kept by the node
 * (table counter): e.g. consecutive invoice or ticket numbers. Needs the shared store, so it is built into the node.
 */
export class SharedCounterHandler implements EntryHandler<SharedCounterConfig> {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'SharedCounter';

    public readonly type = SharedCounterHandler.TYPE;
    public readonly version = 1;
    public readonly category = 'flow';
    public readonly configSchema = SchemaSharedCounterConfig;
    public readonly configHints: readonly ConfigFieldHint[] = [
        {path: 'name', label: 'Name'},
        {path: 'step', label: 'Add'},
        {path: 'start', label: 'Start value'},
        {path: 'reset', label: 'Reset'},
        {path: 'target', label: 'Value to', widget: ConfigWidget.path}
    ];
    public readonly docs = [
        'Counts across all processes of the tenant, e.g. invoice numbers: every run adds *Add* (default 1) and passes the new value on.',
        '',
        'Parallel processes never get the same value. With *Reset* the counter goes back to the start value.',
        '',
        '**Ports:** `action`.'
    ].join('\n');

    /**
     * Constructor.
     * @param {SharedCounters} _counters
     */
    public constructor(protected readonly _counters: SharedCounters) {
    }

    public outputs(): readonly PortDefinition[] {
        return [{name: Ports.ACTION}];
    }

    public params(config: SharedCounterConfig, input: readonly ParamSpec[]): ParamSpec[] {
        const target = config.target ?? config.name;

        return target === undefined || target === '' ? [...input] : ParamSpecs.set(input, {path: target, type: ParamType.number, description: `Shared counter ${config.name}`});
    }

    public compile(config: SharedCounterConfig): SharedCounterConfig {
        const issues: string[] = [];

        if (!/^[\w.-]{1,128}$/u.test(config.name)) {
            issues.push('name: up to 128 letters, digits, ".", "_" or "-"');
        }

        for (const [key, value] of [['step', config.step], ['start', config.start]] as const) {
            if (value !== undefined && !Number.isFinite(value)) {
                issues.push(`${key}: a number`);
            }
        }

        try {
            ParamPath.parse(config.target ?? config.name);
        } catch (e) {
            issues.push(`target: ${e instanceof Error ? e.message : String(e)}`);
        }

        if (issues.length > 0) {
            throw new Error(issues.join('; '));
        }

        return config;
    }

    public async run(ctx: RunContext, params: Params, config: SharedCounterConfig): Promise<StepResult> {
        const value = await this._counters.count(ctx.process.tenant ?? '', config.name, config.step ?? 1, config.start ?? 0, config.reset === true);

        return Step.next(Ports.ACTION, ParamPath.set(params, config.target ?? config.name, value));
    }

}