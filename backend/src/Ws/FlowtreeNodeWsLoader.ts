import {type WebSocketEndpoint, WebSocketEndpointLoader} from '@stefanwerfling/figtree';
import {EventsEndpoint} from './EventsEndpoint.js';

/**
 * WebSocket endpoints of flowtree-node.
 */
export class FlowtreeNodeWsLoader extends WebSocketEndpointLoader {
     
    public static override async loadEndpoints(): Promise<WebSocketEndpoint<any, any>[]> {
        return [new EventsEndpoint()];
    }

}