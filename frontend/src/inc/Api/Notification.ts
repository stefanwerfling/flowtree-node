import {SchemaDefaultReturn} from 'figtree-schemas';
import {
    type NotificationListRequest,
    type NotificationListResponse,
    type NotificationReadRequest,
    SchemaNotificationListResponse
} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * Message API (notification/*): the messages of the logged-in user.
 */
export class Notification {

    /**
     * Messages, newest first, and the unread count.
     * @param {NotificationListRequest} request
     * @returns {Promise<NotificationListResponse>}
     */
    public static async list(request: NotificationListRequest): Promise<NotificationListResponse> {
        return ApiCall.post('notification/list', request, SchemaNotificationListResponse);
    }

    /**
     * Mark messages as read.
     * @param {NotificationReadRequest} request
     * @returns {Promise<void>}
     */
    public static async read(request: NotificationReadRequest): Promise<void> {
        await ApiCall.post('notification/read', request, SchemaDefaultReturn);
    }

}