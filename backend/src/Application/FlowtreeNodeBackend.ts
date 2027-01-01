import {ACL, BackendApp, HttpService, MariaDBService, RedisDBService, setupClusterRegistryFromConfig} from '@stefanwerfling/figtree';
import {type DefaultArgs, SchemaDefaultArgs} from 'figtree-schemas';
import type {Schema} from 'vts';
import {FlowtreeNodeAcl} from '../ACL/FlowtreeNodeAcl.js';
import {FlowtreeNodeConfig, type FlowtreeNodeConfigOptions} from '../Config/FlowtreeNodeConfig.js';
import {FlowtreeNodeDBLoader} from '../Db/FlowtreeNodeDBLoader.js';
import {FlowtreeNodeRouteLoader} from '../Routes/FlowtreeNodeRouteLoader.js';
import {EngineService} from '../Services/EngineService.js';
import {EntryPluginService} from '../Services/EntryPluginService.js';
import {EventBridgeService} from '../Services/EventBridgeService.js';
import {FederationHelloJob} from '../Services/FederationHelloJob.js';
import {NotificationCleanupJob} from '../Services/NotificationCleanupJob.js';
import {ProcessCleanupJob} from '../Services/ProcessCleanupJob.js';
import {ScheduleJob} from '../Services/ScheduleJob.js';
import {TickJob} from '../Services/TickJob.js';
import {FlowtreeNodeWsLoader} from '../Ws/FlowtreeNodeWsLoader.js';
import {AdminSetupHook} from './AdminSetupHook.js';

/**
 * flowtree-node backend: MariaDB + Redis, flowtree engine, REST + WebSocket API, UI (httpserver.publicdir).
 *
 * Single process: everything in one process. Cluster (BackendCluster, WORKER_ROLE): "http" serves the API, "worker"
 * consumes the execution queue, "cron" runs the tick — every role has an engine (start / resume from the API).
 */
export class FlowtreeNodeBackend extends BackendApp<DefaultArgs, FlowtreeNodeConfigOptions> {

    public static readonly NAME = 'flowtree-node';

    public constructor() {
        super(FlowtreeNodeBackend.NAME);
    }

    protected override _getConfigInstance(): FlowtreeNodeConfig {
        const config = FlowtreeNodeConfig.getInstance();

        config.setAppName(FlowtreeNodeBackend.NAME);
        config.setAppTitle('FlowTree Node');

        return config;
    }

    protected override _getArgSchema(): Schema<DefaultArgs> | null {
        return SchemaDefaultArgs;
    }

    protected override async _initServices(): Promise<void> {
        await setupClusterRegistryFromConfig();
        ACL.getInstance().addController(new FlowtreeNodeAcl());

        const http = new HttpService(FlowtreeNodeRouteLoader, undefined, [EngineService.NAME], {loader: FlowtreeNodeWsLoader});

        // tables come from the migrations only
        this._serviceManager.add(new MariaDBService(FlowtreeNodeDBLoader, undefined, undefined, {migrationsRun: true, synchronize: false}, [new AdminSetupHook()]));
        this._serviceManager.add(new RedisDBService([]));
        this._serviceManager.add(new EntryPluginService());
        this._serviceManager.add(new EngineService());
        this._serviceManager.add(http, ['http']);
        this._serviceManager.add(new EventBridgeService(http), ['http']);
        this._serviceManager.add(new TickJob(), ['cron']);
        this._serviceManager.add(new ScheduleJob(), ['cron']);
        this._serviceManager.add(new FederationHelloJob(), ['cron']);
        this._serviceManager.add(new NotificationCleanupJob(), ['cron']);
        this._serviceManager.add(new ProcessCleanupJob(), ['cron']);
    }

}