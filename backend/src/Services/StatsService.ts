import {DBHelper} from '@stefanwerfling/figtree';
import {ProcessStatus} from '@stefanwerfling/flowtree/schemas';
import {TaskStatus, type NodeStatsResponse} from 'flowtree-node-schemas';
import {ProcessEntity} from '../Db/Entities/ProcessEntity.js';
import {TaskEntity} from '../Db/Entities/TaskEntity.js';

/**
 * Counts of a period, per day.
 */
type DayCounts = {
    days: number[];
    previous: number;
};

/**
 * Node statistics for the dashboard: processes started / ended / failed and user tasks done per day over a period
 * (days of 24 h back from now, not calendar days), totals of the period before, active and overdue tasks and the
 * average task time. Counts all processes, sub-processes included; ended / failed by their last update.
 */
export class StatsService {

    /**
     * One day in ms.
     */
    public static readonly DAY = 86400000;

    /**
     * Allowed period lengths.
     */
    public static readonly MIN_DAYS = 1;
    public static readonly MAX_DAYS = 90;

    /**
     * Statistics.
     * @param {number} [days]
     * @param {number} [now]
     * @returns {Promise<Omit<NodeStatsResponse, 'statusCode'>>}
     */
    public static async stats(days: number = 14, now: number = Date.now()): Promise<Omit<NodeStatsResponse, 'statusCode'>> {
        const period = Math.min(StatsService.MAX_DAYS, Math.max(StatsService.MIN_DAYS, Math.round(days)));
        const since = now - (period * StatsService.DAY);
        const before = since - (period * StatsService.DAY);

        const [started, ended, failed, done, active, avg, avgPrev] = await Promise.all([
            StatsService._perDay(ProcessEntity, 'created', before, since, period),
            StatsService._perDay(ProcessEntity, 'updated', before, since, period, 'status', ProcessStatus.ended),
            StatsService._perDay(ProcessEntity, 'updated', before, since, period, 'status', ProcessStatus.failed),
            StatsService._perDay(TaskEntity, 'completed_at', before, since, period, 'status', TaskStatus.done),
            StatsService._activeTasks(now),
            StatsService._avgTaskSeconds(since, now),
            StatsService._avgTaskSeconds(before, since)
        ]);

        return {
            days: period,
            since: since,
            started: started.days,
            ended: ended.days,
            failed: failed.days,
            tasksDone: done.days,
            previous: {
                started: started.previous,
                ended: ended.previous,
                failed: failed.previous,
                tasksDone: done.previous,
                avgTaskSeconds: avgPrev
            },
            tasks: active,
            avgTaskSeconds: avg
        };
    }

    /**
     * Rows per day of the period and the total of the period before.
     * @param {typeof ProcessEntity|typeof TaskEntity} entity
     * @param {string} column time column (unix ms)
     * @param {number} before start of the previous period
     * @param {number} since start of the period
     * @param {number} period days
     * @param {string} [filterColumn]
     * @param {string} [filterValue]
     * @returns {Promise<DayCounts>}
     * @protected
     */
    protected static async _perDay(
        entity: typeof ProcessEntity | typeof TaskEntity,
        column: string,
        before: number,
        since: number,
        period: number,
        filterColumn?: string,
        filterValue?: string
    ): Promise<DayCounts> {
        const query = (await DBHelper.getRepository(entity)).createQueryBuilder('e')
        .select(`FLOOR((e.${column} - :since) / :day)`, 'bucket')
        .addSelect('COUNT(*)', 'count')
        .where(`e.${column} >= :before`, {before: before})
        .andWhere(`e.${column} < :end`, {end: since + (period * StatsService.DAY)})
        .setParameters({since: since, day: StatsService.DAY})
        .groupBy('bucket');

        if (filterColumn !== undefined) {
            query.andWhere(`e.${filterColumn} = :value`, {value: filterValue});
        }

        const rows = await query.getRawMany<{bucket: string | number; count: string | number;}>();

        return StatsService.buckets(rows.map((r): [number, number] => [Number(r.bucket), Number(r.count)]), period);
    }

    /**
     * Spread bucket rows over the period (pure): buckets 0 .. period-1 are the days, negative ones the period before.
     * @param {[number, number][]} rows bucket, count
     * @param {number} period
     * @returns {DayCounts}
     */
    public static buckets(rows: [number, number][], period: number): DayCounts {
        const days = new Array<number>(period).fill(0);
        let previous = 0;

        for (const [bucket, count] of rows) {
            if (bucket < 0) {
                previous += count;
            } else if (bucket < period) {
                days[bucket] = (days[bucket] ?? 0) + count;
            }
        }

        return {days: days, previous: previous};
    }

    /**
     * Active user tasks now.
     * @param {number} now
     * @returns {Promise<NodeStatsResponse['tasks']>}
     * @protected
     */
    protected static async _activeTasks(now: number): Promise<NodeStatsResponse['tasks']> {
        const row = await (await DBHelper.getRepository(TaskEntity)).createQueryBuilder('t')
        .select('SUM(CASE WHEN t.status = :open THEN 1 ELSE 0 END)', 'open')
        .addSelect('SUM(CASE WHEN t.status = :claimed THEN 1 ELSE 0 END)', 'claimed')
        .addSelect('SUM(CASE WHEN t.due IS NOT NULL AND t.due <= :now THEN 1 ELSE 0 END)', 'overdue')
        .where('t.status IN (:...active)', {active: [TaskStatus.open, TaskStatus.claimed]})
        .setParameters({open: TaskStatus.open, claimed: TaskStatus.claimed, now: now})
        .getRawOne<{open: string | number | null; claimed: string | number | null; overdue: string | number | null;}>();

        return {
            open: Number(row?.open ?? 0),
            claimed: Number(row?.claimed ?? 0),
            overdue: Number(row?.overdue ?? 0)
        };
    }

    /**
     * Average seconds from creation to done of the tasks done in [from, to).
     * @param {number} from
     * @param {number} to
     * @returns {Promise<number|null>}
     * @protected
     */
    protected static async _avgTaskSeconds(from: number, to: number): Promise<number | null> {
        const row = await (await DBHelper.getRepository(TaskEntity)).createQueryBuilder('t')
        .select('AVG(t.completed_at - t.created)', 'avg')
        .where('t.status = :done', {done: TaskStatus.done})
        .andWhere('t.completed_at >= :from AND t.completed_at < :to', {from: from, to: to})
        .getRawOne<{avg: string | number | null;}>();

        return row?.avg === null || row?.avg === undefined ? null : Math.round(Number(row.avg) / 1000);
    }

}