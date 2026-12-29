import {type EventSubscribe, type NodeEvent, SchemaNodeEvent, WS_EVENTS_PATH} from 'flowtree-node-schemas';
import {SchemaCompiler} from 'vts';

/**
 * Event handler.
 */
export type EventStreamHandler = (event: NodeEvent) => void;

/**
 * Connection state handler (true: connected).
 */
export type EventStreamStateHandler = (connected: boolean) => void;

/**
 * Live node events over the web socket (WS_EVENTS_PATH): sends the filter after connecting, reconnects with
 * a backoff, stops on an auth close (4401/4403). One instance per page, closed on unload.
 */
export class EventStream {

    /**
     * Close codes after which no reconnect is tried (figtree WebSocketCloseCode).
     */
    public static readonly NO_RECONNECT = [4400, 4401, 4403];

    /**
     * Socket.
     * @protected
     */
    protected _ws: WebSocket | null = null;

    /**
     * Filter.
     * @protected
     */
    protected _filter: EventSubscribe;

    /**
     * Closed by the page.
     * @protected
     */
    protected _closed: boolean = false;

    /**
     * Reconnect delay ms.
     * @protected
     */
    protected _delay: number = 1000;

    /**
     * Reconnect timer.
     * @protected
     */
    protected _timer: number | null = null;

    /**
     * Constructor.
     * @param {EventStreamHandler} _onEvent
     * @param {EventSubscribe} filter
     * @param {EventStreamStateHandler} [_onState]
     */
    public constructor(
        protected readonly _onEvent: EventStreamHandler,
        filter: EventSubscribe = {},
        protected readonly _onState?: EventStreamStateHandler
    ) {
        this._filter = filter;
    }

    /**
     * Url of the event stream (ws/wss from the page location).
     * @returns {string}
     */
    public static url(): string {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';

        return `${protocol}//${window.location.host}${WS_EVENTS_PATH}`;
    }

    /**
     * Connect.
     */
    public open(): void {
        this._closed = false;
        this._connect();
    }

    /**
     * Change the filter (sent at once when connected).
     * @param {EventSubscribe} filter
     */
    public setFilter(filter: EventSubscribe): void {
        this._filter = filter;
        this._sendFilter();
    }

    /**
     * Close for good.
     */
    public close(): void {
        this._closed = true;

        if (this._timer !== null) {
            window.clearTimeout(this._timer);
            this._timer = null;
        }

        if (this._ws !== null) {
            this._ws.close(1000, 'page closed');
            this._ws = null;
        }
    }

    /**
     * Open a socket.
     * @protected
     */
    protected _connect(): void {
        let ws: WebSocket;

        try {
            ws = new WebSocket(EventStream.url());
        } catch (e) {
            console.error(e);
            this._scheduleReconnect();
            return;
        }

        this._ws = ws;

        ws.addEventListener('open', (): void => {
            this._delay = 1000;
            this._sendFilter();
            this._onState?.(true);
        });

        ws.addEventListener('message', (message: MessageEvent): void => {
            this._handleMessage(message.data);
        });

        ws.addEventListener('close', (event: CloseEvent): void => {
            if (this._ws === ws) {
                this._ws = null;
            }

            this._onState?.(false);

            if (!this._closed && !EventStream.NO_RECONNECT.includes(event.code)) {
                this._scheduleReconnect();
            }
        });
    }

    /**
     * Parse and dispatch a message.
     * @param {unknown} data
     * @protected
     */
    protected _handleMessage(data: unknown): void {
        if (typeof data !== 'string') {
            return;
        }

        let event: unknown;

        try {
            event = JSON.parse(data);
        } catch {
            return;
        }

        if (SchemaCompiler.validate(SchemaNodeEvent, event, [])) {
            this._onEvent(event);
        }
    }

    /**
     * Send the filter.
     * @protected
     */
    protected _sendFilter(): void {
        if (this._ws !== null && this._ws.readyState === WebSocket.OPEN) {
            this._ws.send(JSON.stringify(this._filter));
        }
    }

    /**
     * Reconnect later (exponential backoff up to 30 s).
     * @protected
     */
    protected _scheduleReconnect(): void {
        if (this._closed || this._timer !== null) {
            return;
        }

        this._timer = window.setTimeout((): void => {
            this._timer = null;

            if (!this._closed) {
                this._connect();
            }
        }, this._delay);

        this._delay = Math.min(30000, this._delay * 2);
    }

}