import {hostname} from 'node:os';
import {
    BackendCluster,
    ClusterEvents,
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
import {MariaDbProcessStore} from '../Engine/MariaDbProcessStore.js';
import {RedisExecutionQueue} from '../Engine/RedisExecutionQueue.js';
import {RedisLease} from '../Engine/RedisLease.js';
import {VaultCredentialProvider} from '../Engine/VaultCredentialProvider.js';
import {VaultCrypto} from '../Engine/VaultCrypto.js';
import {EventHub} from './EventHub.js';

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

    protected static _instance: EngineService | null = null;

    protected override readonly _importance: ServiceImportance = ServiceImportance.Important;

    protected _handlers: EntryHandlerRegistry;

    protected _store: MariaDbProcessStore | null = null;

    protected _queue: RedisExecutionQueue | null = null;

    protected _vault: VaultCredentialProvider | null = null;

    protected _engine: ProcessEngine | null = null;

    protected _consumer: Consumer | null = null;

    protected _nodeId: string = hostname();

    /**
     * Constructor.
     * @param {EntryHandlerRegistry} handlers default: the basic entries of flowtree
     */
    public constructor(handlers: EntryHandlerRegistry = registerBasicHandlers(new EntryHandlerRegistry())) {
        super(EngineService.NAME, ['mariadb', 'redis']);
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
        this._queue = new RedisExecutionQueue(new RedisClusterQueue(client, options.queue ?? 'processes', {namespace: namespace}));
        this._vault = new VaultCredentialProvider(VaultCrypto.fromSecret(options.vault_key ?? ''), (ref, scope, granted, reason) => {
            Logger.getLogger().info(`vault: ${granted ? 'granted' : 'denied'} ${ref.id} (${ref.type}) for ${scope.workflow}/${scope.entry} process ${scope.process}${reason === undefined ? '' : `: ${reason}`}`);
        });
        await this._vault.reload();
        await ClusterEvents.on(EventHub.CHANNEL_CREDENTIALS, async(): Promise<void> => this._vault?.reload());

        this._engine = new ProcessEngine({
            store: this._store,
            queue: this._queue,
            leaseMs: options.lease_ms ?? 60_000,
            runtime: {
                handlers: this._handlers,
                nodeId: this._nodeId,
                credentials: this._vault
            }
        });

        if (BackendCluster.matchesRole(ENGINE_WORKER_ROLES)) {
            this._consumer = await this._engine.listen({concurrency: options.concurrency ?? 4});
            Logger.getLogger().info(`EngineService: node ${this._nodeId} consumes the execution queue`);
        }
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