import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {DBHelper, Logger, PluginManager, ServiceAbstract} from '@stefanwerfling/figtree';
import type {EntryHandlerRegistry} from '@stefanwerfling/flowtree';
import {EntryPluginWorkers} from '@stefanwerfling/flowtree/node';
import {ServiceImportance, ServiceStatus} from 'figtree-schemas';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {PluginEntity} from '../Db/Entities/PluginEntity.js';
import {EntryPluginHost, type FoundPlugin, type PluginRecord} from '../Plugins/EntryPluginHost.js';

/**
 * Key of the plugin manifest in package.json.
 */
export const PLUGIN_KEY = 'flowtree';

/**
 * Admin decision of a plugin (table plugin).
 */
export type PluginDecision = {enabled: boolean; isolated: boolean;};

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
            const decisions = await this.decisions();
            const fromConfig = new Set(options.enabled ?? []);
            const isolatedFromConfig = new Set(options.isolated ?? []);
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
                enabled: (name: string): boolean => decisions.get(name)?.enabled ?? fromConfig.has(name),
                isolate: (plugin: FoundPlugin): EntryPluginWorkers | null => {
                    const name = plugin.definition.name;

                    if (!(decisions.get(name)?.isolated ?? (isolatedFromConfig.has(name) || EntryPluginService.isolatedByDefault(plugin)))) {
                        return null;
                    }

                    return new EntryPluginWorkers({
                        main: EntryPluginService.mainFile(plugin),
                        info: plugin,
                        size: options.workers ?? 1,
                        resourceLimits: {maxOldGenerationSizeMb: options.worker_heap_mb ?? 256}
                    });
                }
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
     * @param {boolean} isolated unchanged when undefined
     */
    public async setEnabled(name: string, enabled: boolean, isolated?: boolean): Promise<void> {
        const record = this.records().find((r: PluginRecord): boolean => r.manifest.name === name);

        if (record === undefined) {
            throw new Error(`unknown plugin "${name}"`);
        }

        const repository = await DBHelper.getRepository(PluginEntity);
        const row = await repository.findOne({where: {name: name}}) ?? new PluginEntity();

        row.name = name;
        row.enabled = enabled;
        // without an earlier decision: as it runs now, or isolated when the plugin asks for it
        row.isolated = isolated ?? row.isolated ?? (record.isolated || EntryPluginService.isolatedByDefault(record));
        row.updated = Date.now();
        await repository.save(row);
    }

    /**
     * Admin decisions (table plugin).
     * @returns {Promise<Map<string, PluginDecision>>}
     */
    public async decisions(): Promise<Map<string, PluginDecision>> {
        const map = new Map<string, PluginDecision>();

        for (const row of await (await DBHelper.getRepository(PluginEntity)).find()) {
            map.set(row.name, {enabled: row.enabled, isolated: row.isolated});
        }

        return map;
    }

    /**
     * Module file of a plugin as figtree's PluginManager finds it (main_directory first), as file URL.
     * @param {FoundPlugin} plugin
     * @returns {string}
     */
    public static mainFile(plugin: FoundPlugin): string {
        const {definition} = plugin;
        const candidates = [...(definition.main_directory ?? []).map((dir: string): string => path.join(plugin.path, dir, definition.main)), path.join(plugin.path, definition.main)];
        const file = candidates.find((c: string): boolean => existsSync(c)) ?? candidates[candidates.length - 1];

        return pathToFileURL(file).href;
    }

    /**
     * The plugin asks to be isolated until an admin decides: `"flowtree-node": {"isolated": true}` in its package.json
     * (next to the "flowtree" manifest, whose schema allows no extra keys), e.g. plugins running foreign code or
     * database drivers.
     * @param {{path: string}} plugin package directory
     * @returns {boolean}
     */
    public static isolatedByDefault(plugin: {path: string;}): boolean {
        try {
            const pkg = JSON.parse(readFileSync(path.join(plugin.path, 'package.json'), 'utf8')) as {'flowtree-node'?: {isolated?: unknown;};};

            return pkg['flowtree-node']?.isolated === true;
        } catch {
            return false;
        }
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