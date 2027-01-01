import {Config, ConfigBackend} from '@stefanwerfling/figtree';
import {type ConfigBackendOptions, SchemaConfigBackendOptions} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

export const SchemaFederationOptions = Vts.object({
    enabled: Vts.optional(Vts.boolean({description: 'Route steps to peers and accept steps of peers, default true'})),
    labels: Vts.optional(Vts.object2(Vts.string(), Vts.string(), {description: 'Labels of this node (placement mode label)'})),
    hello_cron: Vts.optional(Vts.string({description: 'Cron of the hello to the peers, default every 15 seconds'})),
    stale_ms: Vts.optional(Vts.number({description: 'A peer not seen for this long gets no steps, default 60000'})),
    timeout_ms: Vts.optional(Vts.number({description: 'Timeout of a request to a peer, default 10000'})),
    max_running: Vts.optional(Vts.number({description: 'Steps of peers running at the same time per worker, default 16'})),
    peer_rate: Vts.optional(Vts.number({description: 'Steps per second one peer may send to a worker, default 50'})),
    peer_burst: Vts.optional(Vts.number({description: 'Burst of peer_rate, default 2 x peer_rate'})),
    step_timeout_ms: Vts.optional(Vts.number({description: 'A step on a peer without result after this time fails with REMOTE_TIMEOUT (entries with a timeout: timeout + 10 s), default 600000, 0 = never'}))
}, {description: 'Federation with other nodes'});

export type FederationConfigOptions = ExtractSchemaResultType<typeof SchemaFederationOptions>;

export const SchemaPluginOptions = Vts.object({
    paths: Vts.optional(Vts.array(Vts.string(), {description: 'Directories whose node_modules are scanned, default the backend and the project root'})),
    enabled: Vts.optional(Vts.array(Vts.string(), {description: 'Plugins enabled without an admin decision (e.g. container images)'})),
    check_dist_hash: Vts.optional(Vts.boolean({description: 'Load only plugins whose dist matches their distHash, default false'})),
    isolated: Vts.optional(Vts.array(Vts.string(), {description: 'Plugins isolated without an admin decision'})),
    workers: Vts.optional(Vts.number({description: 'Worker threads per isolated plugin and node process, default 1'})),
    worker_heap_mb: Vts.optional(Vts.number({description: 'Heap limit per worker of an isolated plugin in MB, default 256'}))
}, {description: 'Entry plugins (packages with a "flowtree" key in package.json)'});

export type PluginConfigOptions = ExtractSchemaResultType<typeof SchemaPluginOptions>;

export const SchemaFlowtreeOptions = Vts.object({
    node_id: Vts.optional(Vts.string({description: 'Node id (owner of processes), default the host name'})),
    vault_key: Vts.optional(Vts.string({description: 'Vault key: 32 bytes hex/base64 or a passphrase (env FLOWTREE_VAULT_KEY)'})),
    namespace: Vts.optional(Vts.string({description: 'Redis key namespace, default flowtree'})),
    queue: Vts.optional(Vts.string({description: 'Execution queue name, default processes'})),
    concurrency: Vts.optional(Vts.number({description: 'Jobs per worker at the same time, default 4'})),
    tick_cron: Vts.optional(Vts.string({description: 'Cron of the wake-up tick, default every 5 seconds'})),
    schedule_cron: Vts.optional(Vts.string({description: 'Cron of the schedule tick (Schedule entries), default every second'})),
    webhook_rate: Vts.optional(Vts.number({description: 'Calls per webhook and minute, default 120'})),
    lease_ms: Vts.optional(Vts.number({description: 'Process lease, default 60000'})),
    notification_days: Vts.optional(Vts.number({description: 'Days a message of the Notify entry is kept, default 30'})),
    process_days: Vts.optional(Vts.number({description: 'Days an ended or aborted process is kept, default 0 = forever (settings.retention of a workflow wins)'})),
    process_failed_days: Vts.optional(Vts.number({description: 'Days a failed process is kept, default 0 = forever'})),
    trace_limit: Vts.optional(Vts.number({description: 'Max. run data records per process (newest kept), default 1000'})),
    admin_password: Vts.optional(Vts.string({description: 'Password of the first admin user (only used while no user exists)'})),
    federation: Vts.optional(SchemaFederationOptions),
    plugins: Vts.optional(SchemaPluginOptions)
}, {description: 'flowtree-node options'});

export type FlowtreeOptions = ExtractSchemaResultType<typeof SchemaFlowtreeOptions>;

export const SchemaFlowtreeNodeConfigOptions = SchemaConfigBackendOptions.extend({
    flowtree: Vts.optional(SchemaFlowtreeOptions)
}, {description: 'flowtree-node config'});

export type FlowtreeNodeConfigOptions = ConfigBackendOptions & {flowtree?: FlowtreeOptions;};

/**
 * Config of flowtree-node: figtree backend options + `flowtree` block. Env (with --envargs 1): FLOWTREE_NODE_ID,
 * FLOWTREE_VAULT_KEY, FLOWTREE_NAMESPACE, FLOWTREE_CONCURRENCY, FLOWTREE_ADMIN_PASSWORD.
 */
export class FlowtreeNodeConfig extends ConfigBackend<FlowtreeNodeConfigOptions> {

    public static override getInstance(): FlowtreeNodeConfig {
        if (!Config._instance) {
            Config._instance = new FlowtreeNodeConfig(SchemaFlowtreeNodeConfigOptions);
        }

        return Config._instance as FlowtreeNodeConfig;
    }

    /**
     * The flowtree block (empty object without).
     * @returns {FlowtreeOptions}
     */
    public static options(): FlowtreeOptions {
        return FlowtreeNodeConfig.getInstance().get()?.flowtree ?? {};
    }

    protected override _loadEnv(aConfig: FlowtreeNodeConfigOptions | null): FlowtreeNodeConfigOptions | null {
        const config = super._loadEnv(aConfig);

        if (config === null) {
            return null;
        }

        const env = process.env;
        const flowtree: FlowtreeOptions = {...config.flowtree};

        if (env.FLOWTREE_NODE_ID) {
            flowtree.node_id = env.FLOWTREE_NODE_ID;
        }

        if (env.FLOWTREE_VAULT_KEY) {
            flowtree.vault_key = env.FLOWTREE_VAULT_KEY;
        }

        if (env.FLOWTREE_NAMESPACE) {
            flowtree.namespace = env.FLOWTREE_NAMESPACE;
        }

        if (env.FLOWTREE_CONCURRENCY) {
            flowtree.concurrency = Number(env.FLOWTREE_CONCURRENCY);
        }

        if (env.FLOWTREE_ADMIN_PASSWORD) {
            flowtree.admin_password = env.FLOWTREE_ADMIN_PASSWORD;
        }

        config.flowtree = flowtree;

        return config;
    }

}