import type {NodeEvent, NotificationEvent, TaskEvent} from 'flowtree-node-schemas';
import {EventStream} from '../Ws/EventStream';

/**
 * Task event listener.
 */
export type TaskEventListener = (event: TaskEvent) => void;

/**
 * Listener of the own messages (Notify).
 */
export type NotificationEventListener = (event: NotificationEvent) => void;

/**
 * One event stream for the task parts of the app (bell, inbox, process detail card) and the messages of the user
 * (message bell): started once after the login, listeners subscribe / unsubscribe per page.
 */
export class TaskEvents {

    /**
     * Stream.
     * @protected
     */
    protected static _stream: EventStream | null = null;

    /**
     * Listeners.
     * @protected
     */
    protected static _listeners: Set<TaskEventListener> = new Set();

    /**
     * Listeners of the own messages.
     * @protected
     */
    protected static _notificationListeners: Set<NotificationEventListener> = new Set();

    /**
     * Open the stream (once).
     */
    public static start(): void {
        if (TaskEvents._stream !== null) {
            return;
        }

        TaskEvents._stream = new EventStream((event: NodeEvent): void => {
            if (event.type === 'notification') {
                for (const listener of [...TaskEvents._notificationListeners]) {
                    try {
                        listener(event);
                    } catch (e) {
                        console.error(e);
                    }
                }

                return;
            }

            if (event.type !== 'task') {
                return;
            }

            for (const listener of [...TaskEvents._listeners]) {
                try {
                    listener(event);
                } catch (e) {
                    console.error(e);
                }
            }
        });

        TaskEvents._stream.open();
    }

    /**
     * Subscribe.
     * @param {TaskEventListener} listener
     * @returns {Function} unsubscribe
     */
    public static on(listener: TaskEventListener): () => void {
        TaskEvents._listeners.add(listener);

        return (): void => {
            TaskEvents._listeners.delete(listener);
        };
    }

    /**
     * Subscribe to the own messages (new / read).
     * @param {NotificationEventListener} listener
     * @returns {Function} unsubscribe
     */
    public static onNotification(listener: NotificationEventListener): () => void {
        TaskEvents._notificationListeners.add(listener);

        return (): void => {
            TaskEvents._notificationListeners.delete(listener);
        };
    }

}