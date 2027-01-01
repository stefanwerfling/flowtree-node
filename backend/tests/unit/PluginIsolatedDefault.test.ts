// New: plugins asking to be isolated by default ("flowtree-node": {"isolated": true} in their package.json)
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {describe, expect, it} from 'vitest';
import {EntryPluginService} from '../../src/Services/EntryPluginService.js';

const plugins = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'plugins');

describe('EntryPluginService.isolatedByDefault', () => {
    it('reads the package.json of the plugin', () => {
        expect(EntryPluginService.isolatedByDefault({path: path.join(plugins, 'sql')})).toBe(true);
        expect(EntryPluginService.isolatedByDefault({path: path.join(plugins, 'code')})).toBe(true);
        expect(EntryPluginService.isolatedByDefault({path: path.join(plugins, 'http')})).toBe(false);
        expect(EntryPluginService.isolatedByDefault({path: path.join(plugins, 'missing')})).toBe(false);
    });
});