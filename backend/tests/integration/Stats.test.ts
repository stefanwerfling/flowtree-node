import {DBHelper} from '@stefanwerfling/figtree';
import {ProcessStatus} from '@stefanwerfling/flowtree';
import {TaskStatus} from 'flowtree-node-schemas';
import {randomUUID} from 'node:crypto';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {ProcessEntity} from '../../src/Db/Entities/ProcessEntity.js';
import {TaskEntity} from '../../src/Db/Entities/TaskEntity.js';
import {StatsService} from '../../src/Services/StatsService.js';
import {setupDatabase, SKIP_INTEGRATION} from '../helpers/env.js';

const DAY = StatsService.DAY;
// far in the future: rows of the other suites (real timestamps) fall outside both periods
const NOW = Date.UTC(2100, 0, 1);

describe('StatsService.buckets', () => {
    it('spreads rows over the period, negative buckets into the previous total', () => {
        expect(StatsService.buckets([[0, 2], [3, 1], [-1, 4], [-3, 1], [9, 5]], 4)).toEqual({days: [2, 0, 0, 1], previous: 5});
        expect(StatsService.buckets([], 2)).toEqual({days: [0, 0], previous: 0});
    });
});

describe.skipIf(SKIP_INTEGRATION)('node statistics on MariaDB', () => {
    const ids: string[] = [];
    const taskIds: string[] = [];

    const proc = async(status: string, created: number, updated: number): Promise<void> => {
        const e = new ProcessEntity();

        e.id = `stats-${randomUUID()}`;
        e.workflowId = 'stats';
        e.version = 1;
        e.status = status;
        e.tenant = null;
        e.parentId = null;
        e.rootId = null;
        e.triggerSource = null;
        e.startedBy = null;
        e.wakeAt = null;
        e.revision = 1;
        e.tokens = 0;
        e.created = created;
        e.updated = updated;
        e.state = '{}';
        await (await DBHelper.getRepository(ProcessEntity)).save(e);
        ids.push(e.id);
    };

    const task = async(status: string, created: number, completedAt: number | null, due: number | null = null): Promise<void> => {
        const t = new TaskEntity();

        t.id = randomUUID();
        t.processId = 'stats';
        t.tokenId = 'k';
        t.entryId = 'u';
        t.workflowId = 'stats';
        t.tenant = null;
        t.title = 'Stats';
        t.priority = 'normal';
        t.due = due;
        t.created = created;
        t.status = status;
        t.claimedBy = null;
        t.claimedAt = null;
        t.completedBy = null;
        t.completedAt = completedAt;
        t.outcome = null;
        t.updated = completedAt ?? created;
        await (await DBHelper.getRepository(TaskEntity)).save(t);
        taskIds.push(t.id);
    };

    beforeAll(async() => {
        await setupDatabase();
    });

    afterAll(async() => {
        if (ids.length > 0) {
            await (await DBHelper.getRepository(ProcessEntity)).delete(ids);
        }

        if (taskIds.length > 0) {
            await (await DBHelper.getRepository(TaskEntity)).delete(taskIds);
        }
    });

    it('counts per day, the period before and the task times', async() => {
        const before = await StatsService.stats(7, NOW);
        const since = NOW - (7 * DAY);

        // period: started day 0 (ended day 1), day 6 (failed day 6); previous period: one started
        await proc(ProcessStatus.ended, since + 1000, since + DAY + 1000);
        await proc(ProcessStatus.failed, since + (6 * DAY) + 5, since + (6 * DAY) + 10);
        await proc(ProcessStatus.running, since - DAY, since - DAY);
        // tasks: two done in the period (1 h and 3 h), one in the period before (10 h), one open overdue
        await task(TaskStatus.done, since + 1000, since + 1000 + 3600000);
        await task(TaskStatus.done, since + DAY, since + DAY + (3 * 3600000));
        await task(TaskStatus.done, since - (2 * DAY), since - (2 * DAY) + (10 * 3600000));
        await task(TaskStatus.open, since, null, NOW - 1);

        const s = await StatsService.stats(7, NOW);

        expect(s.days).toBe(7);
        expect(s.since).toBe(since);
        expect(s.started).toEqual([1, 0, 0, 0, 0, 0, 1]);
        expect(s.ended).toEqual([0, 1, 0, 0, 0, 0, 0]);
        expect(s.failed).toEqual([0, 0, 0, 0, 0, 0, 1]);
        expect(s.tasksDone).toEqual([1, 1, 0, 0, 0, 0, 0]);
        expect(s.previous).toEqual({started: 1, ended: 0, failed: 0, tasksDone: 1, avgTaskSeconds: 36000});
        expect(s.avgTaskSeconds).toBe(7200);
        expect(s.tasks.open - before.tasks.open).toBe(1);
        expect(s.tasks.overdue - before.tasks.overdue).toBe(1);
    });

    it('clamps the period', async() => {
        expect((await StatsService.stats(0, NOW)).days).toBe(1);
        expect((await StatsService.stats(500, NOW)).started.length).toBe(90);
    });
});