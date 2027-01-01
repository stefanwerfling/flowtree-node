import {type WebSocketContext, WebSocketEndpoint, type WebSocketEndpointOptions} from '@stefanwerfling/figtree';
import {type SessionData, SchemaSessionData} from 'figtree-schemas';
import {type EventSubscribe, type NodeEvent, Right, type Role, ROLE_RIGHTS, SchemaEventSubscribe, WS_EVENTS_PATH} from 'flowtree-node-schemas';
import type {WebSocket} from 'ws';

/**
 * Live events (process status, new workflow versions, tasks). A client narrows them with a subscribe message
 * ({workflow?, process?}); an empty message subscribes to everything again. Connecting needs task_work (every
 * role); process / workflow events need process_read, task events task_work (they carry no titles or names).
 */
export class EventsEndpoint extends WebSocketEndpoint<EventSubscribe, SessionData> {

    protected _filters: WeakMap<WebSocket, EventSubscribe> = new WeakMap<WebSocket, EventSubscribe>();

    public getPath(): string {
        return WS_EVENTS_PATH;
    }

    public getOptions(): WebSocketEndpointOptions<EventSubscribe, SessionData> {
        return {
            description: 'Live process, workflow and task events',
            bodySchema: SchemaEventSubscribe,
            sessionSchema: SchemaSessionData,
            aclRight: Right.task_work
        };
    }

    public override async onMessage(ctx: WebSocketContext<SessionData>, body: EventSubscribe): Promise<void> {
        this._filters.set(ctx.ws, body);
    }

    /**
     * The session has a right.
     * @param {WebSocketContext<SessionData>} ctx
     * @param {Right} right
     * @returns {boolean}
     */
    public static hasRight(ctx: WebSocketContext<SessionData>, right: Right): boolean {
        const user = ctx.session?.user;

        if (user?.isLogin !== true) {
            return false;
        }

        return ROLE_RIGHTS[user.role as Role]?.includes(right) ?? false;
    }

    public override acceptsBroadcast(ctx: WebSocketContext<SessionData>, message: unknown): boolean {
        const event = message as NodeEvent;
        const filter = this._filters.get(ctx.ws) ?? {};

        if (event.type === 'notification') {
            return ctx.session?.user.isLogin === true && ctx.session.user.userid === event.user;
        }

        if (event.type === 'task') {
            return EventsEndpoint.hasRight(ctx, Right.task_work) &&
                (filter.workflow === undefined || filter.workflow === event.workflow) &&
                (filter.process === undefined || filter.process === event.process);
        }

        if (!EventsEndpoint.hasRight(ctx, Right.process_read)) {
            return false;
        }

        if (event.type === 'workflow') {
            return filter.workflow === undefined || filter.workflow === event.id;
        }

        return (filter.workflow === undefined || filter.workflow === event.workflow) &&
            (filter.process === undefined || filter.process === event.id || filter.process === event.parentId);
    }

}