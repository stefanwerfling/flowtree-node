import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DBHelper, Logger, PluginManager, ServiceAbstract} from '@stefanwerfling/figtree';
import type {EntryHandlerRegistry} from '@stefanwerfling/flowtree';
import {ServiceImportance, ServiceStatus} from 'figtree-schemas';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {PluginEntity} from '../Db/Entities/PluginEntity.js';
import {EntryPluginHost, type FoundPlugin, type PluginRecord} from '../Plugins/EntryPluginHost.js';

/**
 * Key of the plugin manifest in package.json.
 */
export const PLUGIN_KEY = 'flowtree';

/**
 * Entry plugins of this node: packages with a "flowtree" manifest in the node_modules of the backend and the project
 * root (or flowtree.plugins.paths). Found plugins are disabled until an admin enables them (table plugin) or the config
 * lists them (flowtree.plugins.enabled); changes apply on the next start, so all workers of a node run the same
 * entries. Loading uses figtree's PluginManager (import, construct with (info, manager), onEnable, optional dist hash
 * check); EngineService registers the handlers.
 */
export class EntryPluginService extends ServiceAbstract {

    public static readonly NAME = 'flowtree-plugins';

    protected static _instance: EntryPluginService | null = null;

    protected override readonly _importance: ServiceImportance = ServiceImportance.Important;

    protected _host: EntryPluginHost | null = null;

    public constructor() {
        super(EntryPluginService.NAME, ['mariadb']);
        EntryPluginService._instance = this;
    }

    /**
     * Service of this process, null when not added (no plugins).
     * @returns {EntryPluginService|null}
     */
    public static getInstance(): EntryPluginService | null {
        return EntryPluginService._instance;
    }

    /**
     * Default scan directories: backend and project root.
     * @returns {string[]}
     */
    public static defaultPaths(): string[] {
        // dist/Services/EntryPluginService.js -> backend -> project root
        const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

        return [backend, path.dirname(backend)];
    }

    public override async start(): Promise<void> {
        this._inProcess = true;
        this._status = ServiceStatus.Progress;

        try {
            const options = FlowtreeNodeConfig.options().plugins ?? {};
            const decisions = new Map<string, boolean>();

            for (const row of await (await DBHelper.getRepository(PluginEntity)).find()) {
                decisions.set(row.name, row.enabled);
            }

            const fromConfig = new Set(options.enabled ?? []);
            const checkDistHash = options.check_dist_hash === true;
            // created after the scan managers: the last constructed PluginManager is figtree's singleton
            let manager: PluginManager | null = null;

            this._host = new EntryPluginHost({
                discover: async(): Promise<FoundPlugin[]> => EntryPluginService._discover(options.paths ?? EntryPluginService.defaultPaths()),
                instantiate: async(plugin: FoundPlugin): Promise<unknown> => {
                    manager ??= new PluginManager(EntryPluginService.NAME, {pluginKey: PLUGIN_KEY, checkDistHash: checkDistHash});

                    if (!await manager.load(plugin)) {
                        throw new Error('the plugin manager could not load it (see the log)');
                    }

                    return manager.getLoadedPlugin(plugin.definition.name);
                },
                enabled: (name: string): boolean => decisions.get(name) ?? fromConfig.has(name)
            });
            await this._host.start();
        } catch (error) {
            this._status = ServiceStatus.Error;
            this._statusMsg = `EntryPluginService::start: ${error instanceof Error ? error.message : String(error)}`;
            this._inProcess = false;
            Logger.getLogger().error(this._statusMsg);
            throw error;
        }

        this._statusMsg = '';
        this._status = ServiceStatus.Success;
        this._inProcess = false;
    }

    public override async stop(): Promise<void> {
        await this._host?.stop();
        this._status = ServiceStatus.None;
    }

    /**
     * Register the handlers of the loaded plugins (EngineService, before the engine is built).
     * @param {EntryHandlerRegistry} registry
     */
    public register(registry: EntryHandlerRegistry): void {
        this._host?.register(registry);
    }

    /**
     * Found plugins.
     * @returns {PluginRecord[]}
     */
    public records(): PluginRecord[] {
        return this._host?.records() ?? [];
    }

    /**
     * Plugin of an entry type.
     * @param {string} type
     * @returns {string|null}
     */
    public owner(type: string): string | null {
        return this._host?.owner(type) ?? null;
    }

    /**
     * Store the admin decision (applies on the next start).
     * @param {string} name
     * @param {boolean} enabled
     * @throws {Error} unknown plugin
     */
    public async setEnabled(name: string, enabled: boolean): Promise<void> {
        if (!this.records().some((r: PluginRecord): boolean => r.manifest.name === name)) {
            throw new Error(`unknown plugin "${name}"`);
        }

        const row = new PluginEntity();

        row.name = name;
        row.enabled = enabled;
        row.updated = Date.now();
        await (await DBHelper.getRepository(PluginEntity)).save(row);
    }

    /**
     * Admin decisions.
     * @returns {Promise<Map<string, boolean>>}
     */
    public async decisions(): Promise<Map<string, boolean>> {
        const map = new Map<string, boolean>();

        for (const row of await (await DBHelper.getRepository(PluginEntity)).find()) {
            map.set(row.name, row.enabled);
        }

        return map;
    }

    /**
     * Scan directories (missing node_modules are skipped).
     * @param {string[]} paths
     * @returns {Promise<FoundPlugin[]>}
     */
    protected static async _discover(paths: string[]): Promise<FoundPlugin[]> {
        const found: FoundPlugin[] = [];

        for (const dir of paths) {
            try {
                // a manager per directory only to scan
                // eslint-disable-next-line no-await-in-loop -- directories one after another
                const list = await new PluginManager(EntryPluginService.NAME, {appPath: dir, pluginKey: PLUGIN_KEY}).scan();

                found.push(...list as FoundPlugin[]);
            } catch (e) {
                Logger.getLogger().info(`EntryPluginService: no plugins in ${dir}: ${e instanceof Error ? e.message : String(e)}`);
            }
        }

        return found;
    }

}