// New: messages of the Notify entry for the logged-in user
import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {type DefaultReturn, SchemaDefaultReturn, SchemaSessionData, StatusCodes} from 'figtree-schemas';
import {
    type NotificationListResponse,
    Right,
    SchemaNotificationListRequest,
    SchemaNotificationListResponse,
    SchemaNotificationReadRequest
} from 'flowtree-node-schemas';
import {NotificationService} from '../Services/NotificationService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * Messages of the user (bell): list, mark as read. Only the own messages, the user comes from the session.
 */
export class NotificationRoute extends DefaultRoute {

    public static readonly BASE = 'notification';

    public getExpressRouter(): Router {
        const service = new NotificationService();

        this._post(this._getUrl('v1', NotificationRoute.BASE, 'list'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<NotificationListResponse> => RouteHelper.run(async() => ({
            statusCode: StatusCodes.OK,
            ...await service.list(RouteHelper.sessionUserId(data.session), RouteHelper.need(data.body))
        })), {
            description: 'Messages of the user, newest first',
            tags: ['notification'],
            bodySchema: SchemaNotificationListRequest,
            responseBodySchema: SchemaNotificationListResponse,
            sessionSchema: SchemaSessionData,
            aclRight: Right.task_work
        });

        this._post(this._getUrl('v1', NotificationRoute.BASE, 'read'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);

            await service.read(RouteHelper.sessionUserId(data.session), body.all === true ? null : body.ids ?? []);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Mark messages of the user as read',
            tags: ['notification'],
            bodySchema: SchemaNotificationReadRequest,
            responseBodySchema: SchemaDefaultReturn,
            sessionSchema: SchemaSessionData,
            aclRight: Right.task_work
        });

        return super.getExpressRouter();
    }

}