import {ServiceJobAbstract} from '@stefanwerfling/figtree';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {EngineService} from './EngineService.js';

/**
 * Federation hello (cluster exclusive): updates the load of this node and sends the NodeHello to every enabled peer;
 * the answers are the hellos of the peers. A peer that does not answer within the stale time gets no more steps.
 */
export class FederationHelloJob extends ServiceJobAbstract {

    public static readonly NAME = 'flowtree-federation-hello';

    public constructor() {
        super(FederationHelloJob.NAME, [EngineService.NAME]);
        this._cron = FlowtreeNodeConfig.options().federation?.hello_cron ?? '*/15 * * * * *';
    }

    protected async _execute(): Promise<void> {
        const engine = EngineService.getInstance();
        const federation = engine.getFederation();

        if (federation === null) {
            return;
        }

        const stats = await engine.getQueue().getQueue().stats();
        const capacity = Math.max(1, FlowtreeNodeConfig.options().concurrency ?? 4);

        engine.setLoad((stats.pending + stats.ready) / (2 * capacity));
        await federation.announce();
    }

}