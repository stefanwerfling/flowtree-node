import {Config, ConfigBackend} from '@stefanwerfling/figtree';
import {type ConfigBackendOptions, SchemaConfigBackendOptions} from 'figtree-schemas';
import {type ExtractSchemaResultType, Vts} from 'vts';

export const SchemaFlowtreeOptions = Vts.object({
    node_id: Vts.optional(Vts.string({description: 'Node id (owner of processes), default the host name'})),
    vault_key: Vts.optional(Vts.string({description: 'Vault key: 32 bytes hex/base64 or a passphrase (env FLOWTREE_VAULT_KEY)'})),
    namespace: Vts.optional(Vts.string({description: 'Redis key namespace, default flowtree'})),
    queue: Vts.optional(Vts.string({description: 'Execution queue name, default processes'})),
    concurrency: Vts.optional(Vts.number({description: 'Jobs per worker at the same time, default 4'})),
    tick_cron: Vts.optional(Vts.string({description: 'Cron of the wake-up tick, default every 5 seconds'})),
    lease_ms: Vts.optional(Vts.number({description: 'Process lease, default 60000'})),
    admin_password: Vts.optional(Vts.string({description: 'Password of the first admin user (only used while no user exists)'}))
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