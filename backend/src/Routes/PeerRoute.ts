import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {type DefaultReturn, SchemaDefaultReturn, StatusCodes} from 'figtree-schemas';
import {
    type PeerEntry,
    type PeerKeyResponse,
    type PeerListResponse,
    Right,
    SchemaIdRequest,
    SchemaPeerKeyResponse,
    SchemaPeerListResponse,
    SchemaPeerSaveRequest
} from 'flowtree-node-schemas';
import {FederationSigner} from '../Federation/FederationSigner.js';
import {EngineService} from '../Services/EngineService.js';
import {type PeerRow, PeerService} from '../Services/PeerService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * Federation peers (admin): keys are write only.
 */
export class PeerRoute extends DefaultRoute {

    public static BASE = 'peer';

    public getExpressRouter(): Router {
        this._get(this._getUrl('v1', PeerRoute.BASE, 'list'), DefaultRouteCheckUserIsLoginACL, async(): Promise<PeerListResponse> => {
            const engine = EngineService.getInstance();
            const directory = engine.getFederation()?.directory ?? null;

            return {
                statusCode: StatusCodes.OK,
                self: engine.getNodeId(),
                list: (await PeerService.getInstance().list()).map((row: PeerRow): PeerEntry => {
                    const a = directory?.announcement(row.id) ?? null;

                    return {
                        ...row,
                        state: a === null ? null : {
                            seen: a.seen,
                            online: directory?.online(row.id) ?? false,
                            version: a.version,
                            load: a.load,
                            draining: a.draining,
                            handlers: a.handlers,
                            credentials: a.credentials,
                            labels: a.labels
                        }
                    };
                })
            };
        }, {
            description: 'Federation peers with their announced state (no keys)',
            tags: ['peer'],
            responseBodySchema: SchemaPeerListResponse,
            aclRight: Right.node_read
        });

        this._post(this._getUrl('v1', PeerRoute.BASE, 'save'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            await PeerService.getInstance().save(RouteHelper.need(data.body), EngineService.getInstance().getNodeId());

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Create or update a peer (keys are write only)',
            tags: ['peer'],
            bodySchema: SchemaPeerSaveRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.peer_admin
        });

        this._post(this._getUrl('v1', PeerRoute.BASE, 'delete'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            await PeerService.getInstance().delete(RouteHelper.need(data.body).id);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Delete a peer',
            tags: ['peer'],
            bodySchema: SchemaIdRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.peer_admin
        });

        this._get(this._getUrl('v1', PeerRoute.BASE, 'generatekey'), DefaultRouteCheckUserIsLoginACL, async(): Promise<PeerKeyResponse> => ({
            statusCode: StatusCodes.OK,
            key: FederationSigner.generateKey()
        }), {
            description: 'Random key for a peer direction (not stored)',
            tags: ['peer'],
            responseBodySchema: SchemaPeerKeyResponse,
            aclRight: Right.peer_admin
        });

        this._post(this._getUrl('v1', PeerRoute.BASE, 'announce'), DefaultRouteCheckUserIsLoginACL, async(): Promise<DefaultReturn> => RouteHelper.run(async() => {
            const federation = EngineService.getInstance().getFederation();

            if (federation === null) {
                throw new Error('federation is disabled on this node');
            }

            const answered = await federation.announce();

            return {statusCode: StatusCodes.OK, msg: answered.length === 0 ? 'no peer answered' : `answered: ${answered.join(', ')}`};
        }), {
            description: 'Send the hello to all peers now',
            tags: ['peer'],
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.peer_admin
        });

        return super.getExpressRouter();
    }

}