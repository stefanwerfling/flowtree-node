// New: starts the due Schedule entries (cluster exclusive), E1 of flowtree docs/entries-roadmap.md
import {ServiceJobAbstract} from '@stefanwerfling/figtree';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {EngineService} from './EngineService.js';

/**
 * Schedule tick (cluster exclusive, every second by default): ProcessEngine.triggers.tick() starts the due schedules
 * of the latest workflow versions; runs missed while no node ticked are dropped.
 */
export class ScheduleJob extends ServiceJobAbstract {

    public static readonly NAME = 'flowtree-schedule';

    public constructor() {
        super(ScheduleJob.NAME, [EngineService.NAME]);
        this._cron = FlowtreeNodeConfig.options().schedule_cron ?? '* * * * * *';
    }

    protected async _execute(): Promise<void> {
        await EngineService.getInstance().getEngine().triggers.tick(Date.now());
    }

}