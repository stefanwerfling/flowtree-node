import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {type DefaultReturn, SchemaDefaultReturn, StatusCodes} from 'figtree-schemas';
import {type GroupListResponse, Right, SchemaGroupListResponse, SchemaGroupSaveRequest, SchemaIdRequest} from 'flowtree-node-schemas';
import {GroupService} from '../Services/GroupService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * User groups (right user_admin).
 */
export class GroupRoute extends DefaultRoute {

    public static BASE = 'group';

    public getExpressRouter(): Router {
        this._get(this._getUrl('v1', GroupRoute.BASE, 'list'), DefaultRouteCheckUserIsLoginACL, async(): Promise<GroupListResponse> => ({
            statusCode: StatusCodes.OK,
            list: await GroupService.list()
        }), {
            description: 'Groups with their members',
            tags: ['group'],
            responseBodySchema: SchemaGroupListResponse,
            aclRight: Right.user_admin
        });

        this._post(this._getUrl('v1', GroupRoute.BASE, 'save'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            await GroupService.save(RouteHelper.need(data.body));

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Create or update a group',
            tags: ['group'],
            bodySchema: SchemaGroupSaveRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.user_admin
        });

        this._post(this._getUrl('v1', GroupRoute.BASE, 'delete'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            await GroupService.delete(RouteHelper.need(data.body).id);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Delete a group',
            tags: ['group'],
            bodySchema: SchemaIdRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.user_admin
        });

        return super.getExpressRouter();
    }

}