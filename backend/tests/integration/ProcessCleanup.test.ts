// New: tests of ProcessCleanupService (retention rules, deleting old process trees on MariaDB)
import {DBHelper} from '@stefanwerfling/figtree';
import {ProcessStatus} from '@stefanwerfling/flowtree';
import {randomUUID} from 'node:crypto';
import {beforeAll, describe, expect, it} from 'vitest';
import {ProcessEntity} from '../../src/Db/Entities/ProcessEntity.js';
import {WorkflowDefinitionEntity} from '../../src/Db/Entities/WorkflowDefinitionEntity.js';
import {MariaDbProcessStore} from '../../src/Engine/MariaDbProcessStore.js';
import {ProcessCleanupService} from '../../src/Services/ProcessCleanupService.js';
import {setupDatabase, SKIP_INTEGRATION} from '../helpers/env.js';

const DAY = ProcessCleanupService.DAY;
const NOW = Date.UTC(2030, 0, 1);

describe('ProcessCleanupService rules', () => {
    it('takes the workflow settings over the node defaults', () => {
        const defaults = {days: 30, failedDays: 0};

        expect(ProcessCleanupService.retention(undefined, defaults)).toEqual({days: 30, failedDays: 0});
        expect(ProcessCleanupService.retention({retention: {days: 0}}, defaults)).toEqual({days: 0, failedDays: 0});
        expect(ProcessCleanupService.retention({retention: {days: 7.9, failedDays: 90}}, defaults)).toEqual({days: 7, failedDays: 90});
        expect(ProcessCleanupService.retention({retention: {days: -1}}, defaults)).toEqual({days: 30, failedDays: 0});
    });

    it('keeps forever at 0 days', () => {
        expect(ProcessCleanupService.cutoff(NOW, 0)).toBeNull();
        expect(ProcessCleanupService.cutoff(NOW, 2)).toBe(NOW - (2 * DAY));
    });
});

describe.skipIf(SKIP_INTEGRATION)('ProcessCleanupService on MariaDB', () => {
    const run = randomUUID().slice(0, 8);
    const wf = `cleanup-${run}`;
    const keep = `cleanup-keep-${run}`;

    const proc = async(id: string, workflow: string, status: string, endedDaysAgo: number, parent: string | null = null): Promise<void> => {
        const e = new ProcessEntity();

        e.id = `${id}-${run}`;
        e.workflowId = workflow;
        e.version = 1;
        e.status = status;
        e.tenant = null;
        e.parentId = parent === null ? null : `${parent}-${run}`;
        e.rootId = parent === null ? null : `${parent}-${run}`;
        e.triggerSource = null;
        e.startedBy = null;
        e.wakeAt = null;
        e.revision = 1;
        e.tokens = 0;
        e.created = NOW - ((endedDaysAgo + 1) * DAY);
        e.updated = NOW - (endedDaysAgo * DAY);
        e.ended = status === ProcessStatus.running ? null : e.updated;
        e.state = JSON.stringify({id: e.id, workflow: workflow, status: status});
        await (await DBHelper.getRepository(ProcessEntity)).save(e);
    };

    const exists = async(id: string): Promise<boolean> => await (await DBHelper.getRepository(ProcessEntity)).countBy({id: `${id}-${run}`}) > 0;

    beforeAll(async() => {
        await setupDatabase();

        const def = new WorkflowDefinitionEntity();

        def.workflowId = keep;
        def.version = 1;
        def.name = keep;
        def.tenant = null;
        def.hash = 'x';
        def.definition = JSON.stringify({format: 2, id: keep, version: 1, name: keep, entries: [], edges: [], settings: {retention: {days: 0}}});
        def.created = NOW;
        def.createdBy = null;
        await (await DBHelper.getRepository(WorkflowDefinitionEntity)).save(def);

        await proc('old', wf, ProcessStatus.ended, 40);
        await proc('old-child', 'other', ProcessStatus.ended, 40, 'old');
        await proc('young', wf, ProcessStatus.ended, 10);
        await proc('aborted', wf, ProcessStatus.aborted, 31);
        await proc('failed', wf, ProcessStatus.failed, 400);
        await proc('running', wf, ProcessStatus.running, 400);
        await proc('kept', keep, ProcessStatus.ended, 400);
    });

    it('deletes old ended and aborted roots with their children, keeps the rest', async() => {
        const store = new MariaDbProcessStore(async() => null);
        const deleted = await new ProcessCleanupService(store).cleanup(NOW, {days: 30, failedDays: 0});

        expect(deleted).toBe(2);
        expect(await exists('old')).toBe(false);
        expect(await exists('old-child')).toBe(false);
        expect(await exists('aborted')).toBe(false);
        expect(await exists('young')).toBe(true);
        expect(await exists('failed')).toBe(true);
        expect(await exists('running')).toBe(true);
        expect(await exists('kept')).toBe(true);
    });

    it('deletes failed processes only with failedDays', async() => {
        const store = new MariaDbProcessStore(async() => null);

        expect(await new ProcessCleanupService(store).cleanup(NOW, {days: 30, failedDays: 365})).toBe(1);
        expect(await exists('failed')).toBe(false);
        expect(await exists('running')).toBe(true);
    });
});