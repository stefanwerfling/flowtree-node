import {DBHelper, VtsSchemaCompiler} from '@stefanwerfling/figtree';
import {
    type AnyEntryHandler,
    type ConditionConfig,
    SchemaIssues,
    Ports,
    type PortDefinition,
    type ProcessState,
    ProcessStatus,
    type ScheduleConfig,
    ScheduleHandler,
    ScheduleRules,
    SchemaScheduleConfig,
    ErrorTriggerHandler,
    type TraceRecord,
    StoreException,
    SubWorkflowHandler,
    type WorkflowDefinition,
    WorkflowCompiler,
    WorkflowParams
} from '@stefanwerfling/flowtree';
import {
    type EntrySample,
    type EntryPortsResponse,
    type LatestRun,
    type LatestRunEntry,
    type FollowUp,
    type EntryTypeInfo,
    type PortInfo,
    type SchedulePreviewResponse,
    type WebhookConfig,
    type WorkflowParamsResponse,
    type WorkflowSaveResponse,
    type WorkflowSummary,
    type WorkflowTrigger,
    type WorkflowVersion,
    WebhookMethod
} from 'flowtree-node-schemas';
import {StatusCodes} from 'figtree-schemas';
import type {SchemaErrors} from 'vts';
import {ProcessEntity} from '../Db/Entities/ProcessEntity.js';
import {WebhookHandler} from '../Entries/WebhookHandler.js';
import {WebhookPath} from '../Entries/WebhookPath.js';
import {WorkflowDefinitionEntity} from '../Db/Entities/WorkflowDefinitionEntity.js';
import {EngineService} from './EngineService.js';
import {EntryPluginService} from './EntryPluginService.js';
import {EventHub} from './EventHub.js';

/**
 * Process states that count as "not ended" in the lists.
 */
const OPEN = [ProcessStatus.new, ProcessStatus.running, ProcessStatus.waiting, ProcessStatus.failed];

/**
 * Workflow definitions: immutable versions in MariaDB, compiled with the handlers of this node.
 */
export class WorkflowService {

    /**
     * All workflows with their latest version.
     * @returns {Promise<WorkflowSummary[]>}
     */
    public static async list(): Promise<WorkflowSummary[]> {
        const definitions = await DBHelper.getRepository(WorkflowDefinitionEntity);
        const latest = await definitions.createQueryBuilder('d')
        .select('d.workflow_id', 'id')
        .addSelect('MAX(d.version)', 'version')
        .addSelect('COUNT(*)', 'versions')
        .groupBy('d.workflow_id')
        .getRawMany<{id: string; version: string | number; versions: string | number;}>();

        const open = await WorkflowService._openCounts('workflow_id');
        const runs = await (await DBHelper.getRepository(ProcessEntity)).createQueryBuilder('p')
        .select('p.workflow_id', 'id')
        .addSelect('MAX(p.created)', 'last')
        .addSelect('SUM(CASE WHEN p.status = :failed THEN 1 ELSE 0 END)', 'failed')
        .setParameter('failed', ProcessStatus.failed)
        .groupBy('p.workflow_id')
        .getRawMany<{id: string; last: string | number | null; failed: string | number | null;}>();
        const runMap = new Map(runs.map((r): [string, {last: number | null; failed: number;}] => [r.id, {last: r.last === null ? null : Number(r.last), failed: Number(r.failed ?? 0)}]));
        const result: WorkflowSummary[] = [];

        for (const row of latest) {
            // eslint-disable-next-line no-await-in-loop -- one row per workflow, list views are small
            const def = await definitions.findOne({where: {workflowId: row.id, version: Number(row.version)}});

            if (def !== null) {
                const parsed = JSON.parse(def.definition) as WorkflowDefinition;
                const summary: WorkflowSummary = {
                    id: def.workflowId,
                    version: def.version,
                    name: def.name,
                    tenant: def.tenant,
                    versions: Number(row.versions),
                    processes: open.get(def.workflowId) ?? 0,
                    failed: runMap.get(def.workflowId)?.failed ?? 0,
                    lastRun: runMap.get(def.workflowId)?.last ?? null,
                    updated: def.created
                };

                if (parsed.description !== undefined) {
                    summary.description = parsed.description;
                }

                const triggers = WorkflowService.triggers(parsed, Date.now());

                if (triggers.length > 0) {
                    summary.triggers = triggers;
                }

                const outcomes = SubWorkflowHandler.outcomesOf(parsed);

                if (outcomes.length > 0) {
                    summary.outcomes = outcomes;
                }

                result.push(summary);
            }
        }

        return result.sort((a: WorkflowSummary, b: WorkflowSummary): number => a.name.localeCompare(b.name));
    }

    /**
     * Triggers of a definition (list view): next run of the schedules, method and path of the webhooks.
     * @param {WorkflowDefinition} definition
     * @param {number} now
     * @returns {WorkflowTrigger[]}
     */
    public static triggers(definition: WorkflowDefinition, now: number): WorkflowTrigger[] {
        const result: WorkflowTrigger[] = [];

        for (const entry of definition.entries) {
            const filter = (entry.config as {filter?: ConditionConfig;}).filter;
            const filtered = filter === undefined ? {} : {filter: filter};

            if (entry.type === ScheduleHandler.TYPE) {
                let next: number | null = null;

                try {
                    next = ScheduleRules.next(entry.config as ScheduleConfig, now);
                } catch {
                    // broken config: no next run
                }

                result.push({entry: entry.id, type: entry.type, next: next, ...filtered});
            } else if (entry.type === WebhookHandler.TYPE) {
                const config = entry.config as WebhookConfig;

                result.push({entry: entry.id, type: entry.type, method: config.method ?? WebhookMethod.POST, path: WebhookPath.normalize(String(config.path ?? '')), ...filtered});
            } else if (entry.type === ErrorTriggerHandler.TYPE) {
                result.push({entry: entry.id, type: entry.type, ...filtered});
            }
        }

        return result;
    }

    /**
     * Next runs of a Schedule config.
     * @param {unknown} config
     * @param {number} count
     * @returns {SchedulePreviewResponse}
     */
    public static schedulePreview(config: unknown, count: number = 5): SchedulePreviewResponse {
        const errors: SchemaErrors = [];

        if (!SchemaScheduleConfig.validate(config, errors)) {
            return {statusCode: StatusCodes.OK, runs: [], errors: SchemaIssues.flatten(errors).map((e): string => `${e.path}: ${e.message}`)};
        }

        const issues = ScheduleRules.check(config);

        if (issues.length > 0) {
            return {statusCode: StatusCodes.OK, runs: [], errors: issues};
        }

        return {statusCode: StatusCodes.OK, runs: ScheduleRules.upcoming(config, Date.now(), Math.max(1, Math.min(count, 20))), errors: []};
    }

    /**
     * How often an entry type follows a port of another type, over the latest versions of all workflows (suggestions
     * for a free port; types only, no content).
     * @returns {Promise<FollowUp[]>}
     */
    public static async followUps(): Promise<FollowUp[]> {
        const definitions = await DBHelper.getRepository(WorkflowDefinitionEntity);
        const rows = await definitions.createQueryBuilder('d')
        .select(['d.workflowId', 'd.definition'])
        .where('d.version = (SELECT MAX(d2.version) FROM workflow_definition d2 WHERE d2.workflow_id = d.workflow_id)')
        .getMany();
        const counts = new Map<string, FollowUp>();

        for (const row of rows) {
            let def: WorkflowDefinition;

            try {
                def = JSON.parse(row.definition) as WorkflowDefinition;
            } catch {
                continue;
            }

            const types = new Map(def.entries.map((e): [string, string] => [e.id, e.type]));

            for (const edge of def.edges) {
                const from = types.get(edge.from.entry);
                const to = edge.to === undefined ? undefined : types.get(edge.to.entry);

                if (from === undefined || to === undefined) {
                    continue;
                }

                const port = edge.from.port ?? Ports.ACTION;
                const key = `${from}\u0000${port}\u0000${to}`;
                const item = counts.get(key) ?? {from: from, port: port, to: to, count: 0};

                item.count++;
                counts.set(key, item);
            }
        }

        return [...counts.values()].sort((a: FollowUp, b: FollowUp): number => b.count - a.count);
    }

    /**
     * Input and output params of an entry in the latest run with run data (test values for the value picker and the
     * input / output view). Looks at the latest processes of the workflow only.
     * @param {string} workflow
     * @param {string} entry
     * @param {number} scan processes to look at
     * @returns {Promise<EntrySample|null>}
     */
    public static async sample(workflow: string, entry: string, scan: number = 25): Promise<EntrySample | null> {
        for (const run of await WorkflowService._latestStates(workflow, scan)) {
            const trace = run.state.trace ?? [];

            for (let i = trace.length - 1; i >= 0; i--) {
                const record = trace[i];

                if (record.entry === entry && record.params !== undefined) {
                    return WorkflowService._sampleOf(run.id, run.version, record);
                }
            }
        }

        return null;
    }

    /**
     * What every entry did in a run: the given process, else the latest process of the workflow with run data.
     * @param {string} workflow
     * @param {string} [process]
     * @param {number} scan processes to look at
     * @returns {Promise<LatestRun|null>}
     */
    public static async latestRun(workflow: string, process?: string, scan: number = 25): Promise<LatestRun | null> {
        const runs = await WorkflowService._latestStates(workflow, process === undefined ? scan : 1, process);
        const run = runs.find((r): boolean => (r.state.trace?.length ?? 0) > 0);

        if (run === undefined) {
            return null;
        }

        const trace = run.state.trace ?? [];
        const summary = WorkflowService.runEntries(trace);

        return {
            process: run.id,
            version: run.version,
            status: run.state.status,
            at: trace[trace.length - 1]?.at ?? 0,
            values: summary.values,
            entries: summary.entries
        };
    }

    /**
     * Steps of a trace per entry: count, last kind and message, ports taken with their counts.
     * @param {TraceRecord[]} trace
     * @returns {{entries: LatestRunEntry[]; values: boolean}} values: the trace holds params
     */
    public static runEntries(trace: readonly TraceRecord[]): {entries: LatestRunEntry[]; values: boolean;} {
        const entries = new Map<string, LatestRunEntry>();
        let values = false;

        for (const record of trace) {
            let item = entries.get(record.entry);

            if (item === undefined) {
                item = {entry: record.entry, count: 0, kind: record.kind, ports: []};
                entries.set(record.entry, item);
            }

            item.count++;
            item.kind = record.kind;

            if (record.message === undefined) {
                delete item.message;
            } else {
                item.message = record.message;
            }

            for (const port of record.ports ?? []) {
                const known = item.ports.find((p): boolean => p.port === port);

                if (known === undefined) {
                    item.ports.push({port: port, count: 1});
                } else {
                    known.count++;
                }
            }

            values ||= record.params !== undefined;
        }

        return {entries: [...entries.values()], values: values};
    }

    /**
     * Sample of a trace record.
     * @param {string} process
     * @param {number} version
     * @param {TraceRecord} record
     * @returns {EntrySample}
     * @protected
     */
    protected static _sampleOf(process: string, version: number, record: TraceRecord): EntrySample {
        const sample: EntrySample = {process: process, version: version, at: record.at, kind: record.kind, params: record.params ?? {}};

        if (record.output !== undefined) {
            sample.output = record.output;
        }

        if (record.ports !== undefined) {
            sample.ports = record.ports;
        }

        if (record.message !== undefined) {
            sample.message = record.message;
        }

        return sample;
    }

    /**
     * States of the latest processes of a workflow (newest first, unreadable states left out).
     * @param {string} workflow
     * @param {number} scan
     * @param {string} [process] only this process (of the workflow)
     * @returns {Promise<{id: string; version: number; state: ProcessState}[]>}
     * @protected
     */
    protected static async _latestStates(workflow: string, scan: number, process?: string): Promise<{id: string; version: number; state: ProcessState;}[]> {
        const query = (await DBHelper.getRepository(ProcessEntity)).createQueryBuilder('p')
        .select(['p.id', 'p.version', 'p.state'])
        .where('p.workflow_id = :workflow', {workflow: workflow});

        if (process !== undefined) {
            query.andWhere('p.id = :process', {process: process});
        }

        const rows = await query.orderBy('p.updated', 'DESC').take(scan).getMany();
        const result: {id: string; version: number; state: ProcessState;}[] = [];

        for (const row of rows) {
            try {
                result.push({id: row.id, version: row.version, state: JSON.parse(row.state) as ProcessState});
            } catch {
                // broken state: skip
            }
        }

        return result;
    }

    /**
     * A version (latest without) and the version list.
     * @param {string} id
     * @param {number} version
     * @returns {Promise<{definition: WorkflowDefinition | null; versions: WorkflowVersion[]}>}
     */
    public static async get(id: string, version?: number): Promise<{definition: WorkflowDefinition | null; versions: WorkflowVersion[];}> {
        const definitions = await DBHelper.getRepository(WorkflowDefinitionEntity);
        const rows = await definitions.find({
            where: {workflowId: id},
            select: {version: true, hash: true, created: true, createdBy: true},
            order: {version: 'DESC'}
        });
        const open = await WorkflowService._openCounts('version', id);
        const versions = rows.map((r: WorkflowDefinitionEntity): WorkflowVersion => ({
            version: r.version,
            hash: r.hash,
            created: r.created,
            createdBy: r.createdBy,
            processes: open.get(String(r.version)) ?? 0
        }));

        return {definition: await EngineService.getInstance().getStore().loadDefinition(id, version), versions: versions};
    }

    /**
     * Compile and store as the next version.
     * @param {WorkflowDefinition} definition
     * @param {string|null} user
     * @param {boolean} validateOnly
     * @returns {Promise<WorkflowSaveResponse>}
     */
    public static async save(definition: WorkflowDefinition, user: string | null, validateOnly: boolean = false): Promise<WorkflowSaveResponse> {
        const engine = EngineService.getInstance();
        const store = engine.getStore();

        for (let attempt = 0; attempt < 3; attempt++) {
            // eslint-disable-next-line no-await-in-loop -- retry on a concurrent save of the same workflow
            const latest = await store.loadDefinition(definition.id);
            const def: WorkflowDefinition = {...definition, version: (latest?.version ?? 0) + 1};
            const compiled = WorkflowCompiler.compile(def, engine.getHandlers());

            if (!compiled.ok) {
                return {statusCode: StatusCodes.OK, ok: false, errors: [...compiled.errors], warnings: [...compiled.warnings]};
            }

            if (validateOnly) {
                return {statusCode: StatusCodes.OK, ok: true, hash: compiled.workflow.hash, errors: [], warnings: [...compiled.warnings]};
            }

            try {
                // eslint-disable-next-line no-await-in-loop -- see above
                await store.saveDefinition(def, {createdBy: user}, compiled.workflow.hash);
            } catch (e) {
                if (e instanceof StoreException && e.getCode() === StoreException.CONFLICT) {
                    continue;
                }

                throw e;
            }

            EventHub.workflow(def.id, def.version);

            return {statusCode: StatusCodes.OK, ok: true, version: def.version, hash: compiled.workflow.hash, errors: [], warnings: [...compiled.warnings]};
        }

        throw new Error(`workflow "${definition.id}" is saved concurrently, try again`);
    }

    /**
     * Entry types of this node (latest handler version per type).
     * @returns {EntryTypeInfo[]}
     */
    public static entryTypes(): EntryTypeInfo[] {
        const registry = EngineService.getInstance().getHandlers();
        const types = new Set(registry.list().map((h: AnyEntryHandler): string => h.type));
        const result: EntryTypeInfo[] = [];

        for (const type of types) {
            const handler = registry.get(type);

            if (handler !== null) {
                const info: EntryTypeInfo = {
                    type: handler.type,
                    version: handler.version,
                    versions: registry.versions(type),
                    start: handler.start === true,
                    join: handler.join !== undefined,
                    ...WorkflowService._portsOf(handler, {}),
                    credentials: (handler.credentials ?? []).map((c) => ({name: c.name, type: c.type, required: c.required === true}))
                };

                if (handler.category !== undefined) {
                    info.category = handler.category;
                }

                if (handler.description !== undefined) {
                    info.description = handler.description;
                }

                const plugin = EntryPluginService.getInstance()?.owner(handler.type) ?? null;

                if (plugin !== null) {
                    info.plugin = plugin;
                }

                if (handler.configSchema !== undefined) {
                    info.configSchema = handler.configSchema.describe();
                }

                if (handler.docs !== undefined && handler.docs !== '') {
                    info.docs = handler.docs;
                }

                if (handler.configHints !== undefined && handler.configHints.length > 0) {
                    info.configHints = handler.configHints.map((h) => ({...h}));
                }

                result.push(info);
            }
        }

        return result.sort((a: EntryTypeInfo, b: EntryTypeInfo): number => a.type.localeCompare(b.type));
    }

    /**
     * Design-time params of a (draft) definition per entry (value pickers of the editor). Entries of isolated plugins
     * pass the params on unchanged (their handler runs in a worker).
     * @param {WorkflowDefinition} definition
     * @param {string} [entry] only this entry
     * @returns {WorkflowParamsResponse}
     */
    public static params(definition: WorkflowDefinition, entry?: string): WorkflowParamsResponse {
        const flow = WorkflowParams.analyze(definition, EngineService.getInstance().getHandlers());
        const entries: WorkflowParamsResponse['entries'] = [];

        for (const [id, item] of flow) {
            if (entry !== undefined && id !== entry) {
                continue;
            }

            entries.push({
                entry: id,
                input: item.input,
                outputs: Object.entries(item.outputs).map(([port, params]) => ({port: port, params: params}))
            });
        }

        return {statusCode: StatusCodes.OK, entries: entries};
    }

    /**
     * Ports of an entry for a config (and the config errors).
     * @param {string} type
     * @param {number} version
     * @param {unknown} config
     * @returns {EntryPortsResponse}
     */
    public static ports(type: string, version: number, config: unknown): EntryPortsResponse {
        const handler = EngineService.getInstance().getHandlers().get(type, version);

        if (handler === null) {
            return {statusCode: StatusCodes.OK, inputs: [], outputs: [], errors: [{path: 'type', message: `unknown entry type "${type}" version ${version}`}]};
        }

        const errors: SchemaErrors = [];

        if (handler.configSchema !== undefined && !VtsSchemaCompiler.validate(handler.configSchema, config, errors)) {
            return {statusCode: StatusCodes.OK, ...WorkflowService._portsOf(handler, {}), errors: SchemaIssues.flatten(errors)};
        }

        return {statusCode: StatusCodes.OK, ...WorkflowService._portsOf(handler, config), errors: []};
    }

    /**
     * Not ended processes grouped by a column.
     * @param {string} column workflow_id or version
     * @param {string} workflow restrict to one workflow
     * @returns {Promise<Map<string, number>>}
     */
    protected static async _openCounts(column: 'workflow_id' | 'version', workflow?: string): Promise<Map<string, number>> {
        const query = (await DBHelper.getRepository(ProcessEntity)).createQueryBuilder('p')
        .select(`p.${column}`, 'k')
        .addSelect('COUNT(*)', 'n')
        .where('p.status IN (:...open)', {open: OPEN})
        .groupBy(`p.${column}`);

        if (workflow !== undefined) {
            query.andWhere('p.workflow_id = :workflow', {workflow: workflow});
        }

        const rows = await query.getRawMany<{k: string | number; n: string | number;}>();

        return new Map(rows.map((r): [string, number] => [String(r.k), Number(r.n)]));
    }

    /**
     * Port list for the API.
     * @param {readonly PortDefinition[]} ports
     * @returns {PortInfo[]}
     */
    protected static _portInfo(ports: readonly PortDefinition[]): PortInfo[] {
        return ports.map((p: PortDefinition): PortInfo => p.label === undefined ? {name: p.name} : {name: p.name, label: p.label});
    }

    /**
     * Ports of a handler for a config (handlers may throw for an empty config).
     * @param {AnyEntryHandler} handler
     * @param {unknown} config
     * @returns {{inputs: PortInfo[]; outputs: PortInfo[]}}
     */
    protected static _portsOf(handler: AnyEntryHandler, config: unknown): {inputs: PortInfo[]; outputs: PortInfo[];} {
        let outputs: PortInfo[] = [];
        let inputs: PortInfo[] = handler.start === true ? [] : [{name: Ports.IN}];

        try {
            outputs = WorkflowService._portInfo(handler.outputs(config));
        } catch {
            // dynamic ports need a valid config
        }

        try {
            if (handler.inputs !== undefined) {
                inputs = WorkflowService._portInfo(handler.inputs(config));
            }
        } catch {
            // see above
        }

        return {inputs: inputs, outputs: outputs};
    }

}