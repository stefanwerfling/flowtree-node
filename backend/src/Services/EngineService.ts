import {hostname} from 'node:os';
import {
    BackendCluster,
    ClusterEvents,
    DBHelper,
    Logger,
    RedisClient,
    RedisClusterQueue,
    ServiceAbstract
} from '@stefanwerfling/figtree';
import {
    type Consumer,
    EntryHandlerRegistry,
    ProcessEngine,
    registerBasicHandlers
} from '@stefanwerfling/flowtree';
import {ServiceImportance, ServiceStatus} from 'figtree-schemas';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {WorkflowDefinitionEntity} from '../Db/Entities/WorkflowDefinitionEntity.js';
import {registerNodeHandlers} from '../Entries/NodeHandlers.js';
import {Federation, type FederationEvent} from '../Federation/Federation.js';
import {HttpFederationTransport} from '../Federation/HttpFederationTransport.js';
import {NODE_VERSION} from '../Version.js';
import {MariaDbProcessStore} from '../Engine/MariaDbProcessStore.js';
import {RedisExecutionQueue} from '../Engine/RedisExecutionQueue.js';
import {RedisLease} from '../Engine/RedisLease.js';
import {TaskIndex} from '../Engine/TaskIndex.js';
import {VaultCredentialProvider} from '../Engine/VaultCredentialProvider.js';
import {VaultCrypto} from '../Engine/VaultCrypto.js';
import {EntryPluginService} from './EntryPluginService.js';
import {EventHub} from './EventHub.js';
import {PeerService} from './PeerService.js';
import {WebhookService} from './WebhookService.js';

/**
 * Worker roles that consume the execution queue (all roles when the process is not a cluster worker).
 */
export const ENGINE_WORKER_ROLES = ['worker'];

/**
 * The flowtree engine of this node: MariaDB process store, Redis execution queue, credential vault, entry handlers.
 * Every worker has one (HTTP workers start / resume processes); workers of role "worker" (or a single process) also
 * consume the queue.
 */
export class EngineService extends ServiceAbstract {

    public static readonly NAME = 'flowtree-engine';

    /**
     * Federation announcements / cancels for every worker.
     */
    public static readonly CHANNEL_FEDERATION = 'flowtree:federation';

    protected static _instance: EngineService | null = null;

    protected override readonly _importance: ServiceImportance = ServiceImportance.Important;

    protected _handlers: EntryHandlerRegistry;

    protected _store: MariaDbProcessStore | null = null;

    protected _queue: RedisExecutionQueue | null = null;

    protected _vault: VaultCredentialProvider | null = null;

    protected _engine: ProcessEngine | null = null;

    protected _consumer: Consumer | null = null;

    protected _nodeId: string = hostname();

    protected _federation: Federation | null = null;

    /**
     * Load 0..1 of this node (updated by the federation hello job).
     */
    protected _load: number = 0;

    /**
     * Constructor.
     * @param {EntryHandlerRegistry} handlers default: the basic entries of flowtree
     */
    public constructor(handlers: EntryHandlerRegistry = registerNodeHandlers(registerBasicHandlers(new EntryHandlerRegistry()))) {
        super(EngineService.NAME, ['mariadb', 'redis', EntryPluginService.NAME]);
        this._handlers = handlers;
        EngineService._instance = this;
    }

    /**
     * The service of this process.
     * @returns {EngineService}
     * @throws {Error} not created
     */
    public static getInstance(): EngineService {
        if (EngineService._instance === null) {
            throw new Error('EngineService is not set up');
        }

        return EngineService._instance;
    }

    public override async start(): Promise<void> {
        this._inProcess = true;
        this._status = ServiceStatus.Progress;

        try {
            await this._start();
        } catch (error) {
            this._status = ServiceStatus.Error;
            this._statusMsg = `EngineService::start: ${error instanceof Error ? error.message : String(error)}`;
            this._inProcess = false;
            Logger.getLogger().error(this._statusMsg);
            throw error;
        }

        this._statusMsg = '';
        this._status = ServiceStatus.Success;
        this._inProcess = false;
    }

    /**
     * Set up store, queue, vault and engine.
     */
    protected async _start(): Promise<void> {
        const options = FlowtreeNodeConfig.options();
        const namespace = options.namespace ?? 'flowtree';
        const client = RedisClient.getInstance();

        this._nodeId = options.node_id ?? hostname();
        this._store = new MariaDbProcessStore(async(id: string, ttlMs: number) => RedisLease.acquire(client, `${namespace}:lease`, id, ttlMs));
        this._store.onChange((state, deleted) => EventHub.process(state, deleted));
        this._store.addHook(new TaskIndex((changes) => {
            for (const c of changes) {
                EventHub.task(c.id, c.process, c.workflow, c.change);
            }
        }));
        this._queue = new RedisExecutionQueue(new RedisClusterQueue(client, options.queue ?? 'processes', {namespace: namespace}));
        this._vault = new VaultCredentialProvider(VaultCrypto.fromSecret(options.vault_key ?? ''), (ref, scope, granted, reason) => {
            Logger.getLogger().info(`vault: ${granted ? 'granted' : 'denied'} ${ref.id} (${ref.type}) for ${scope.workflow}/${scope.entry} process ${scope.process}${reason === undefined ? '' : `: ${reason}`}`);
        });
        await this._vault.reload();
        await ClusterEvents.on(EventHub.CHANNEL_CREDENTIALS, async(): Promise<void> => this._vault?.reload());

        // entries of the enabled plugins, before compiler, router and federation see the registry
        EntryPluginService.getInstance()?.register(this._handlers);

        const federation = options.federation ?? {};

        if (federation.enabled !== false) {
            const peers = PeerService.getInstance();

            await peers.reload();
            await ClusterEvents.on(PeerService.CHANNEL, async(): Promise<void> => peers.reload());

            this._federation = new Federation({
                self: this._nodeId,
                version: NODE_VERSION,
                peers: peers,
                handlers: this._handlers,
                credentials: this._vault,
                transport: new HttpFederationTransport(this._nodeId, federation.timeout_ms ?? 10_000),
                complete: async(result): Promise<boolean> => this.getEngine().complete(result),
                broadcast: (event: FederationEvent): void => ClusterEvents.emitSafe(EngineService.CHANNEL_FEDERATION, event),
                labels: federation.labels ?? {},
                load: (): number => this._load,
                staleMs: federation.stale_ms ?? 60_000,
                maxRunning: federation.max_running ?? 16,
                peerRate: federation.peer_rate ?? 50,
                peerBurst: federation.peer_burst
            });

            const fed = this._federation;

            await ClusterEvents.on(EngineService.CHANNEL_FEDERATION, (message: unknown): void => {
                // own node only (cluster store), the receiving route validated the content
                fed.apply(message as FederationEvent);
            });
        }

        this._engine = new ProcessEngine({
            store: this._store,
            queue: this._queue,
            leaseMs: options.lease_ms ?? 60_000,
            runtime: {
                handlers: this._handlers,
                nodeId: this._nodeId,
                credentials: this._vault,
                ...options.trace_limit === undefined ? {} : {traceLimit: options.trace_limit},
                ...this._federation === null ? {} : {
                    router: this._federation.router,
                    capabilities: this._federation.router,
                    remote: this._federation.executor,
                    ...(federation.step_timeout_ms ?? 600_000) > 0 ? {remoteTimeoutMs: federation.step_timeout_ms ?? 600_000} : {}
                }
            }
        });

        await this._startTriggers(options.webhook_rate);

        if (BackendCluster.matchesRole(ENGINE_WORKER_ROLES)) {
            this._consumer = await this._engine.listen({concurrency: options.concurrency ?? 4});
            Logger.getLogger().info(`EngineService: node ${this._nodeId} consumes the execution queue`);
        }
    }

    /**
     * Triggers (Schedule, ErrorTrigger in the engine; Webhook here) of the latest version of every workflow, updated
     * by the workflow events of the cluster (every node serves the webhooks).
     * @param {number} [webhookRate] calls per webhook and minute
     * @protected
     */
    protected async _startTriggers(webhookRate?: number): Promise<void> {
        const engine = this.getEngine();
        const store = this.getStore();
        const hooks = WebhookService.getInstance();

        if (webhookRate !== undefined && webhookRate > 0) {
            hooks.rate = webhookRate;
        }

        hooks.setHost({
            start: async(hook, params) => engine.start(hook.workflow, {
                version: hook.version,
                start: hook.entry,
                params: params,
                tenant: hook.tenant,
                triggerSource: WebhookService.SOURCE
            }),
            get: async(id: string) => engine.get(id),
            secret: async(hook, ref) => (await this.getVault().resolve(ref, {
                node: this._nodeId,
                tenant: hook.tenant,
                process: WebhookService.SOURCE,
                workflow: hook.workflow,
                entry: hook.entry
            })).reveal(),
            now: (): number => Date.now(),
            sleep: async(ms: number): Promise<void> => new Promise<void>((resolve) => {
                setTimeout(resolve, ms);
            })
        });

        const register = async(id: string): Promise<void> => {
            const definition = await store.loadDefinition(id);

            if (definition !== null) {
                engine.triggers.register(definition);
                hooks.register(definition);
            }
        };

        const rows = await (await DBHelper.getRepository(WorkflowDefinitionEntity)).createQueryBuilder('d')
        .select('DISTINCT d.workflow_id', 'id')
        .getRawMany<{id: string;}>();

        for (const row of rows) {
            try {
                // eslint-disable-next-line no-await-in-loop
                await register(row.id);
            } catch (e) {
                Logger.getLogger().warn(`EngineService: triggers of ${row.id} not loaded: ${e instanceof Error ? e.message : String(e)}`);
            }
        }

        await ClusterEvents.on(EventHub.CHANNEL_NODE, async(message: unknown): Promise<void> => {
            const event = message as {type?: string; id?: string;};

            if (event.type === 'workflow' && typeof event.id === 'string') {
                await register(event.id).catch((e: unknown): void => {
                    Logger.getLogger().warn(`EngineService: triggers of ${event.id ?? ''} not updated: ${String(e)}`);
                });
            }
        });

        Logger.getLogger().info(`EngineService: ${engine.triggers.list().length} trigger(s), ${hooks.list().length} webhook(s)`);
    }

    public override async stop(): Promise<void> {
        await this._consumer?.stop();
        this._consumer = null;
        this._status = ServiceStatus.None;
    }

    public getNodeId(): string {
        return this._nodeId;
    }

    public getHandlers(): EntryHandlerRegistry {
        return this._handlers;
    }

    public getEngine(): ProcessEngine {
        return this._need(this._engine);
    }

    public getStore(): MariaDbProcessStore {
        return this._need(this._store);
    }

    public getQueue(): RedisExecutionQueue {
        return this._need(this._queue);
    }

    /**
     * Federation, null when disabled (flowtree.federation.enabled = false).
     * @returns {Federation|null}
     */
    public getFederation(): Federation | null {
        return this._federation;
    }

    /**
     * Set the load of this node (0..1).
     * @param {number} load
     */
    public setLoad(load: number): void {
        this._load = Math.min(1, Math.max(0, Number.isFinite(load) ? load : 1));
    }

    public getVault(): VaultCredentialProvider {
        return this._need(this._vault);
    }

    /**
     * Started part.
     * @param {T|null} value
     * @returns {T}
     */
    protected _need<T>(value: T | null): T {
        if (value === null) {
            throw new Error('EngineService is not started');
        }

        return value;
    }

}