import {type WebSocketContext, WebSocketEndpoint, type WebSocketEndpointOptions} from '@stefanwerfling/figtree';
import {type SessionData, SchemaSessionData} from 'figtree-schemas';
import {type EventSubscribe, type NodeEvent, Right, SchemaEventSubscribe, WS_EVENTS_PATH} from 'flowtree-node-schemas';
import type {WebSocket} from 'ws';

/**
 * Live events (process status, new workflow versions). A client narrows them with a subscribe message
 * ({workflow?, process?}); an empty message subscribes to everything again.
 */
export class EventsEndpoint extends WebSocketEndpoint<EventSubscribe, SessionData> {

    protected _filters: WeakMap<WebSocket, EventSubscribe> = new WeakMap<WebSocket, EventSubscribe>();

    public getPath(): string {
        return WS_EVENTS_PATH;
    }

    public getOptions(): WebSocketEndpointOptions<EventSubscribe, SessionData> {
        return {
            description: 'Live process and workflow events',
            bodySchema: SchemaEventSubscribe,
            sessionSchema: SchemaSessionData,
            aclRight: Right.process_read
        };
    }

    public override async onMessage(ctx: WebSocketContext<SessionData>, body: EventSubscribe): Promise<void> {
        this._filters.set(ctx.ws, body);
    }

    public override acceptsBroadcast(ctx: WebSocketContext<SessionData>, message: unknown): boolean {
        const filter = this._filters.get(ctx.ws);

        if (filter === undefined) {
            return true;
        }

        const event = message as NodeEvent;

        if (event.type === 'workflow') {
            return filter.workflow === undefined || filter.workflow === event.id;
        }

        return (filter.workflow === undefined || filter.workflow === event.workflow) &&
            (filter.process === undefined || filter.process === event.id || filter.process === event.parentId);
    }

}