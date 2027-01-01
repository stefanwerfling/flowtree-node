import {
    type AnyEntryHandler,
    EntryHandlerRegistry,
    type EntryPlugin,
    type EntryPluginManifest,
    isEntryPlugin,
    Logger
} from '@stefanwerfling/flowtree';
import type {EntryPluginWorkers} from '@stefanwerfling/flowtree/node';
import {PluginStateName as PluginState} from 'flowtree-node-schemas';

/**
 * Found plugin package (figtree PluginInformation).
 */
export type FoundPlugin = {
    definition: EntryPluginManifest;
    path: string;
};

/**
 * Plugin as seen by the admin.
 */
export type PluginRecord = {
    manifest: EntryPluginManifest;
    path: string;
    enabled: boolean;
    isolated: boolean;
    state: PluginState;
    error: string | null;

    /**
     * Entry types registered by the plugin.
     */
    entries: {type: string; versions: number[];}[];
};

/**
 * Options of EntryPluginHost.
 */
export type EntryPluginHostOptions = {

    /**
     * Find plugin packages.
     */
    discover: () => Promise<FoundPlugin[]>;

    /**
     * Load + construct + enable a plugin, null when that failed.
     */
    instantiate: (plugin: FoundPlugin) => Promise<unknown>;

    /**
     * Admin decision: plugin may be loaded.
     */
    enabled: (name: string) => boolean;

    /**
     * Workers of an isolated plugin (run() of its entries in worker threads), null: in the node thread.
     */
    isolate?: (plugin: FoundPlugin) => PluginWorkers | null;
    logger?: Logger;
};

/**
 * What the host needs of EntryPluginWorkers.
 */
export type PluginWorkers = Pick<EntryPluginWorkers, 'start' | 'wrap' | 'close' | 'running'>;

/**
 * EntryPluginHost - finds entry plugins, loads the enabled ones and registers their handlers into the engine
 * registry. Every plugin registers into a registry of its own first: a type + version that already exists (basic
 * entries, another plugin) fails the whole plugin instead of silently replacing a handler. Load and register errors
 * mark the plugin failed, the node starts anyway.
 */
export class EntryPluginHost {

    protected _options: EntryPluginHostOptions;

    protected _logger: Logger;

    protected _records: Map<string, PluginRecord> = new Map<string, PluginRecord>();

    protected _plugins: Map<string, EntryPlugin> = new Map<string, EntryPlugin>();

    protected _owners: Map<string, string> = new Map<string, string>();

    protected _workers: Map<string, PluginWorkers> = new Map<string, PluginWorkers>();

    /**
     * Constructor.
     * @param {EntryPluginHostOptions} options
     */
    public constructor(options: EntryPluginHostOptions) {
        this._options = options;
        this._logger = options.logger ?? Logger.getChildLogger('EntryPluginHost');
    }

    /**
     * Discover and load the enabled plugins.
     */
    public async start(): Promise<void> {
        const found = await this._options.discover();

        for (const plugin of found) {
            const name = plugin.definition.name;

            if (this._records.has(name)) {
                this._logger.warning(`plugin ${name}: found twice, using ${this._records.get(name)?.path ?? '?'}`);
                continue;
            }

            const enabled = this._options.enabled(name);
            const record: PluginRecord = {manifest: plugin.definition, path: plugin.path, enabled: enabled, isolated: false, state: PluginState.disabled, error: null, entries: []};

            this._records.set(name, record);

            if (!enabled) {
                continue;
            }

            try {
                // eslint-disable-next-line no-await-in-loop -- plugins load one after another (order of discovery)
                const instance = await this._options.instantiate(plugin);

                if (!isEntryPlugin(instance)) {
                    throw new Error('the default export is not an entry plugin (getName, onEnable, onDisable, registerEntries)');
                }

                this._plugins.set(name, instance);

                const workers = this._options.isolate?.(plugin) ?? null;

                if (workers !== null) {
                    try {
                        // eslint-disable-next-line no-await-in-loop -- the workers load the plugin again
                        await workers.start();
                    } catch (e) {
                        // eslint-disable-next-line no-await-in-loop -- cleanup of the failed start
                        await workers.close().catch((): undefined => undefined);
                        throw new Error(`workers: ${EntryPluginHost._message(e)}`, {cause: e});
                    }

                    this._workers.set(name, workers);
                    record.isolated = true;
                }

                record.state = PluginState.loaded;
                this._logger.info(`plugin ${name} ${plugin.definition.version} loaded${record.isolated ? ' (isolated)' : ''}`);
            } catch (e) {
                this._fail(record, `load: ${EntryPluginHost._message(e)}`);
            }
        }
    }

    /**
     * Register the handlers of all loaded plugins.
     * @param {EntryHandlerRegistry} registry
     */
    public register(registry: EntryHandlerRegistry): void {
        for (const [name, plugin] of this._plugins) {
            const record = this._records.get(name);

            if (record === undefined || record.state !== PluginState.loaded) {
                continue;
            }

            const own = new EntryHandlerRegistry();

            try {
                plugin.registerEntries(own);

                const handlers = own.list();
                const taken = handlers.filter((h: AnyEntryHandler): boolean => registry.get(h.type, h.version)?.version === h.version);

                if (taken.length > 0) {
                    throw new Error(`entry types already registered: ${taken.map((h: AnyEntryHandler): string => `${h.type} v${h.version}${this._owners.has(h.type) ? ` (plugin ${this._owners.get(h.type) ?? ''})` : ''}`).join(', ')}`);
                }

                const workers = this._workers.get(name);

                for (const handler of handlers) {
                    registry.register(workers === undefined ? handler : workers.wrap(handler));
                    this._owners.set(handler.type, name);
                }

                record.entries = [...new Set(handlers.map((h: AnyEntryHandler): string => h.type))].map((type: string) => ({type: type, versions: own.versions(type)}));
            } catch (e) {
                this._fail(record, `register: ${EntryPluginHost._message(e)}`);
            }
        }
    }

    /**
     * All found plugins.
     * @returns {PluginRecord[]}
     */
    public records(): PluginRecord[] {
        return [...this._records.values()].sort((a: PluginRecord, b: PluginRecord): number => a.manifest.name.localeCompare(b.manifest.name));
    }

    /**
     * Plugin of an entry type, null for the basic entries.
     * @param {string} type
     * @returns {string|null}
     */
    public owner(type: string): string | null {
        return this._owners.get(type) ?? null;
    }

    /**
     * Disable all loaded plugins.
     */
    public async stop(): Promise<void> {
        for (const [name, plugin] of this._plugins) {
            try {
                // eslint-disable-next-line no-await-in-loop -- in load order
                await plugin.onDisable();
            } catch (e) {
                this._logger.warning(`plugin ${name}: onDisable failed: ${EntryPluginHost._message(e)}`);
            }
        }

        this._plugins.clear();

        for (const [name, workers] of this._workers) {
            try {
                // eslint-disable-next-line no-await-in-loop -- in load order
                await workers.close();
            } catch (e) {
                this._logger.warning(`plugin ${name}: closing the workers failed: ${EntryPluginHost._message(e)}`);
            }
        }

        this._workers.clear();
    }

    /**
     * Steps running in the workers of an isolated plugin.
     * @param {string} name
     * @returns {number}
     */
    public running(name: string): number {
        return this._workers.get(name)?.running() ?? 0;
    }

    /**
     * Mark a plugin failed.
     * @param {PluginRecord} record
     * @param {string} error
     */
    protected _fail(record: PluginRecord, error: string): void {
        record.state = PluginState.failed;
        record.error = error;
        record.entries = [];
        record.isolated = false;
        this._plugins.delete(record.manifest.name);
        this._workers.get(record.manifest.name)?.close().catch((): undefined => undefined);
        this._workers.delete(record.manifest.name);
        this._logger.severe(`plugin ${record.manifest.name}: ${error}`);
    }

    /**
     * Error text.
     * @param {unknown} e
     * @returns {string}
     */
    protected static _message(e: unknown): string {
        return e instanceof Error ? e.message : String(e);
    }

}