// New: removes old messages of the Notify entry
import {ServiceJobAbstract} from '@stefanwerfling/figtree';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {EngineService} from './EngineService.js';
import {NotificationService} from './NotificationService.js';

/**
 * Cleanup of the table notification (cluster exclusive, hourly): messages older than notification_days (default 30).
 */
export class NotificationCleanupJob extends ServiceJobAbstract {

    public static readonly NAME = 'flowtree-notification-cleanup';

    /**
     * Default days a message is kept.
     */
    public static readonly DAYS = 30;

    public constructor() {
        super(NotificationCleanupJob.NAME, [EngineService.NAME]);
        this._cron = '0 17 * * * *';
    }

    protected async _execute(): Promise<void> {
        await new NotificationService().cleanup(FlowtreeNodeConfig.options().notification_days ?? NotificationCleanupJob.DAYS);
    }

}