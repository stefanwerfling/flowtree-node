// New: hourly cleanup of old finished processes
import {ServiceJobAbstract} from '@stefanwerfling/figtree';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {EngineService} from './EngineService.js';
import {ProcessCleanupService, type RetentionDays} from './ProcessCleanupService.js';

/**
 * Cleanup of finished processes (cluster exclusive, hourly): ended / aborted after process_days, failed after
 * process_failed_days (both default 0 = kept forever); settings.retention of a workflow wins.
 */
export class ProcessCleanupJob extends ServiceJobAbstract {

    public static readonly NAME = 'flowtree-process-cleanup';

    public constructor() {
        super(ProcessCleanupJob.NAME, [EngineService.NAME]);
        this._cron = '0 23 * * * *';
    }

    /**
     * Node defaults from the config.
     * @returns {RetentionDays}
     */
    public static defaults(): RetentionDays {
        const options = FlowtreeNodeConfig.options();

        return ProcessCleanupService.retention(undefined, {days: options.process_days ?? 0, failedDays: options.process_failed_days ?? 0});
    }

    protected async _execute(): Promise<void> {
        await new ProcessCleanupService(EngineService.getInstance().getStore()).cleanup(Date.now(), ProcessCleanupJob.defaults());
    }

}