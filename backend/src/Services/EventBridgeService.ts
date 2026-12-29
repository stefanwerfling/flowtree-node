import {ClusterEvents, type HttpService, ServiceAbstract} from '@stefanwerfling/figtree';
import {ServiceStatus} from 'figtree-schemas';
import {WS_EVENTS_PATH} from 'flowtree-node-schemas';
import {EventHub} from './EventHub.js';

/**
 * Forwards the node events (ClusterEvents, i.e. from every worker) to the WebSocket clients of this worker.
 */
export class EventBridgeService extends ServiceAbstract {

    public static readonly NAME = 'flowtree-events';

    protected _http: HttpService;

    protected _handler: ((message: unknown) => Promise<void>) | null = null;

    /**
     * Constructor.
     * @param {HttpService} http
     */
    public constructor(http: HttpService) {
        super(EventBridgeService.NAME, [http.getServiceName()]);
        this._http = http;
    }

    public override async start(): Promise<void> {
        this._handler = async(message: unknown): Promise<void> => {
            this._http.getWebSocketServer()?.broadcastLocal(WS_EVENTS_PATH, message);
        };

        await ClusterEvents.on(EventHub.CHANNEL_NODE, this._handler);
        this._status = ServiceStatus.Success;
    }

    public override async stop(): Promise<void> {
        if (this._handler !== null) {
            ClusterEvents.off(EventHub.CHANNEL_NODE, this._handler);
            this._handler = null;
        }

        this._status = ServiceStatus.None;
    }

}