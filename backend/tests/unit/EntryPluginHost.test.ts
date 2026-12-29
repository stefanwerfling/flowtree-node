/* eslint-disable max-classes-per-file -- plugin classes as test fixtures */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PluginManager} from '@stefanwerfling/figtree';
import {type EntryHandlerRegistry, EntryHandlerRegistry as Registry, EntryPluginBase, Ports, registerBasicHandlers, Step} from '@stefanwerfling/flowtree';
import {PluginStateName} from 'flowtree-node-schemas';
import {describe, expect, it} from 'vitest';
import {EntryPluginHost, type FoundPlugin} from '../../src/Plugins/EntryPluginHost.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const found = (name: string): FoundPlugin => ({definition: {name: name, description: '', version: '1.0.0', author: '', url: '', main: 'dist/index.js'}, path: `/p/${name}`});

const pluginWith = (types: string[]): new (info: FoundPlugin) => EntryPluginBase => class extends EntryPluginBase {

    public registerEntries(registry: EntryHandlerRegistry): void {
        for (const type of types) {
            registry.register({type: type, version: 1, outputs: () => [{name: Ports.ACTION}], run: () => Step.next(Ports.ACTION, {})});
        }
    }

};

describe('EntryPluginHost', () => {
    it('loads enabled plugins only and refuses type collisions', async() => {
        const classes: Record<string, new (info: FoundPlugin) => unknown> = {
            'p-a': pluginWith(['A1', 'A2']),
            'p-b': pluginWith(['A2']),
            'p-core': pluginWith(['Set']),
            'p-off': pluginWith(['Off']),
            'p-bad': class {}
        };
        const host = new EntryPluginHost({
            discover: async(): Promise<FoundPlugin[]> => Object.keys(classes).map(found),
            instantiate: async(p: FoundPlugin): Promise<unknown> => new (classes[p.definition.name] as new (info: FoundPlugin) => unknown)(p),
            enabled: (name: string): boolean => name !== 'p-off'
        });
        const registry = registerBasicHandlers(new Registry());

        await host.start();
        host.register(registry);

        const states = Object.fromEntries(host.records().map((r) => [r.manifest.name, [r.state, r.error, r.entries.map((e) => e.type)]]));

        expect(states['p-a']).toEqual([PluginStateName.loaded, null, ['A1', 'A2']]);
        expect(states['p-b']?.[0]).toBe(PluginStateName.failed);
        expect(String(states['p-b']?.[1])).toContain('A2 v1 (plugin p-a)');
        expect(states['p-core']?.[0]).toBe(PluginStateName.failed);
        expect(states['p-off']).toEqual([PluginStateName.disabled, null, []]);
        expect(String(states['p-bad']?.[1])).toContain('not an entry plugin');
        expect(registry.versions('A1')).toEqual([1]);
        expect(registry.has('Off')).toBe(false);
        expect(host.owner('A2')).toBe('p-a');
        expect(host.owner('Set')).toBeNull();
    });

    it('finds and loads flowtree-plugin-http with the figtree PluginManager', async() => {
        const scan = await new PluginManager('test', {appPath: ROOT, pluginKey: 'flowtree'}).scan();
        const manager = new PluginManager('test', {pluginKey: 'flowtree'});
        const host = new EntryPluginHost({
            discover: async(): Promise<FoundPlugin[]> => scan as FoundPlugin[],
            instantiate: async(p: FoundPlugin): Promise<unknown> => await manager.load(p) ? manager.getLoadedPlugin(p.definition.name) : null,
            enabled: (): boolean => true
        });
        const registry = new Registry();

        expect(scan.map((s) => s.definition.name)).toContain('flowtree-plugin-http');
        await host.start();
        host.register(registry);
        expect(host.records().find((r) => r.manifest.name === 'flowtree-plugin-http')).toMatchObject({state: PluginStateName.loaded, entries: [{type: 'HttpRequest', versions: [1]}]});
        expect(registry.has('HttpRequest')).toBe(true);
        await host.stop();
    });
});