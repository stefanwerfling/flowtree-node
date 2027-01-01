import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {type DefaultReturn, SchemaDefaultReturn, StatusCodes} from 'figtree-schemas';
import {type CredentialListResponse, Right, SchemaCredentialListResponse, SchemaCredentialSaveRequest, SchemaIdRequest} from 'flowtree-node-schemas';
import {CredentialService} from '../Services/CredentialService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * Credential vault administration (values are never returned).
 */
export class CredentialRoute extends DefaultRoute {

    public static BASE = 'credential';

    public getExpressRouter(): Router {
        this._get(this._getUrl('v1', CredentialRoute.BASE, 'list'), DefaultRouteCheckUserIsLoginACL, async(): Promise<CredentialListResponse> => ({
            statusCode: StatusCodes.OK,
            list: await CredentialService.list()
        }), {
            description: 'Credentials (without values)',
            tags: ['credential'],
            responseBodySchema: SchemaCredentialListResponse,
            aclRight: Right.credential_read
        });

        this._post(this._getUrl('v1', CredentialRoute.BASE, 'save'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            await CredentialService.save(RouteHelper.need(data.body));

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Create or update a credential (value is write only)',
            tags: ['credential'],
            bodySchema: SchemaCredentialSaveRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.credential_write
        });

        this._post(this._getUrl('v1', CredentialRoute.BASE, 'delete'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            await CredentialService.delete(RouteHelper.need(data.body).id);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Delete a credential',
            tags: ['credential'],
            bodySchema: SchemaIdRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.credential_write
        });

        return super.getExpressRouter();
    }

}