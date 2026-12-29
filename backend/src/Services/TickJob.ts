import {ServiceJobAbstract} from '@stefanwerfling/figtree';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {EngineService} from './EngineService.js';

/**
 * Wake-up tick (cluster exclusive): enqueues processes whose wakeAt is due (waits, retries, join timeouts).
 */
export class TickJob extends ServiceJobAbstract {

    public static readonly NAME = 'flowtree-tick';

    public constructor() {
        super(TickJob.NAME, [EngineService.NAME]);
        this._cron = FlowtreeNodeConfig.options().tick_cron ?? '*/5 * * * * *';
    }

    protected async _execute(): Promise<void> {
        await EngineService.getInstance().getEngine().tick(Date.now());
    }

}