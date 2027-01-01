import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {type DefaultReturn, SchemaDefaultReturn, SchemaSessionData, StatusCodes} from 'figtree-schemas';
import {Right, SchemaIdRequest, SchemaUserListResponse, SchemaUserSaveRequest, type UserListResponse} from 'flowtree-node-schemas';
import {UserService} from '../Services/UserService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * User administration (right user_admin).
 */
export class UserRoute extends DefaultRoute {

    public static BASE = 'user';

    public getExpressRouter(): Router {
        this._get(this._getUrl('v1', UserRoute.BASE, 'list'), DefaultRouteCheckUserIsLoginACL, async(): Promise<UserListResponse> => ({
            statusCode: StatusCodes.OK,
            list: await UserService.list()
        }), {
            description: 'Users',
            tags: ['user'],
            responseBodySchema: SchemaUserListResponse,
            aclRight: Right.user_admin
        });

        this._post(this._getUrl('v1', UserRoute.BASE, 'save'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            await UserService.save(RouteHelper.need(data.body));

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Create or update a user',
            tags: ['user'],
            bodySchema: SchemaUserSaveRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.user_admin
        });

        this._post(this._getUrl('v1', UserRoute.BASE, 'delete'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            await UserService.delete(RouteHelper.need(data.body).id, RouteHelper.sessionUserId(data.session));

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Delete a user',
            tags: ['user'],
            bodySchema: SchemaIdRequest,
            responseBodySchema: SchemaDefaultReturn,
            sessionSchema: SchemaSessionData,
            aclRight: Right.user_admin
        });

        return super.getExpressRouter();
    }

}