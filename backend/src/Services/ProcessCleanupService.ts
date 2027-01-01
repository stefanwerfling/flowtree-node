// New: removes old finished processes (retention of the node, per workflow overridable)
import {DBHelper, Logger} from '@stefanwerfling/figtree';
import {ProcessStatus, type WorkflowDefinition, type WorkflowSettings} from '@stefanwerfling/flowtree';
import {ProcessEntity} from '../Db/Entities/ProcessEntity.js';
import {WorkflowDefinitionEntity} from '../Db/Entities/WorkflowDefinitionEntity.js';
import type {MariaDbProcessStore} from '../Engine/MariaDbProcessStore.js';

/**
 * Days finished processes are kept (0 = forever).
 */
export type RetentionDays = {

    /**
     * Ended or aborted processes.
     */
    days: number;

    /**
     * Failed processes (they can still be retried, so they have their own value).
     */
    failedDays: number;
};

/**
 * ProcessCleanupService - deletes root processes that ended (ended, aborted) or failed longer ago than the retention
 * of their workflow: settings.retention of the latest version, else the node defaults (process_days,
 * process_failed_days). A root is deleted with its sub-processes, tokens and tasks (MariaDbProcessStore.delete).
 * Open processes (new, running, waiting) are never touched.
 */
export class ProcessCleanupService {

    /**
     * One day in ms.
     */
    public static readonly DAY = 86400000;

    /**
     * Deleted per run at most (the next run goes on).
     */
    public static readonly LIMIT = 1000;

    /**
     * Statuses of ended processes.
     */
    public static readonly ENDED: readonly ProcessStatus[] = [ProcessStatus.ended, ProcessStatus.aborted];

    /**
     * Constructor.
     * @param {MariaDbProcessStore} _store
     */
    public constructor(protected readonly _store: MariaDbProcessStore) {
    }

    /**
     * Retention of a workflow: its settings win over the node defaults; negative or broken values count as the default.
     * @param {WorkflowSettings|undefined} settings
     * @param {RetentionDays} defaults
     * @returns {RetentionDays}
     */
    public static retention(settings: WorkflowSettings | undefined, defaults: RetentionDays): RetentionDays {
        const pick = (value: number | undefined, fallback: number): number => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;

        return {
            days: pick(settings?.retention?.days, defaults.days),
            failedDays: pick(settings?.retention?.failedDays, defaults.failedDays)
        };
    }

    /**
     * Cut-off time of a number of days (null: keep forever).
     * @param {number} now
     * @param {number} days
     * @returns {number|null}
     */
    public static cutoff(now: number, days: number): number | null {
        return days > 0 ? now - (days * ProcessCleanupService.DAY) : null;
    }

    /**
     * Delete the old processes.
     * @param {number} now
     * @param {RetentionDays} defaults
     * @param {number} limit
     * @returns {Promise<number>} deleted root processes
     */
    public async cleanup(now: number, defaults: RetentionDays, limit: number = ProcessCleanupService.LIMIT): Promise<number> {
        const processes = await DBHelper.getRepository(ProcessEntity);
        const workflows = await processes.createQueryBuilder('p')
        .select('DISTINCT p.workflow_id', 'id')
        .where('p.parent_id IS NULL')
        .andWhere('p.status IN (:...final)', {final: [...ProcessCleanupService.ENDED, ProcessStatus.failed]})
        .getRawMany<{id: string;}>();
        let deleted = 0;

        for (const workflow of workflows) {
            if (deleted >= limit) {
                break;
            }

            // eslint-disable-next-line no-await-in-loop -- one workflow after the other, the run is bounded by limit
            const retention = ProcessCleanupService.retention(await ProcessCleanupService._settings(workflow.id), defaults);
            const ended = ProcessCleanupService.cutoff(now, retention.days);
            const failed = ProcessCleanupService.cutoff(now, retention.failedDays);

            if (ended === null && failed === null) {
                continue;
            }

            const query = processes.createQueryBuilder('p')
            .select('p.id', 'id')
            .where('p.workflow_id = :workflow', {workflow: workflow.id})
            .andWhere('p.parent_id IS NULL');
            const rules: string[] = [];

            if (ended !== null) {
                rules.push('(p.status IN (:...ended) AND COALESCE(p.ended, p.updated) < :endedBefore)');
                query.setParameter('ended', [...ProcessCleanupService.ENDED]).setParameter('endedBefore', ended);
            }

            if (failed !== null) {
                rules.push('(p.status = :failed AND COALESCE(p.ended, p.updated) < :failedBefore)');
                query.setParameter('failed', ProcessStatus.failed).setParameter('failedBefore', failed);
            }

            // eslint-disable-next-line no-await-in-loop -- see above
            const rows = await query.andWhere(`(${rules.join(' OR ')})`).orderBy('p.updated', 'ASC').limit(limit - deleted).getRawMany<{id: string;}>();

            for (const row of rows) {
                // eslint-disable-next-line no-await-in-loop -- one transaction per process tree
                await this._store.delete(row.id);
                deleted++;
            }
        }

        if (deleted > 0) {
            Logger.getLogger().info(`ProcessCleanupService: ${deleted} finished process(es) deleted`);
        }

        return deleted;
    }

    /**
     * Settings of the latest version of a workflow (undefined: no definition any more).
     * @param {string} workflowId
     * @returns {Promise<WorkflowSettings|undefined>}
     * @protected
     */
    protected static async _settings(workflowId: string): Promise<WorkflowSettings | undefined> {
        const row = await (await DBHelper.getRepository(WorkflowDefinitionEntity)).findOne({
            where: {workflowId: workflowId},
            order: {version: 'DESC'},
            select: {definition: true}
        });

        if (row === null) {
            return undefined;
        }

        try {
            return (JSON.parse(row.definition) as WorkflowDefinition).settings;
        } catch {
            return undefined;
        }
    }

}