import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {StatusCodes} from 'figtree-schemas';
import {type NodeInfoResponse, Right, SchemaNodeInfoResponse} from 'flowtree-node-schemas';
import {NODE_VERSION} from '../Version.js';
import {EngineService} from '../Services/EngineService.js';
import {WorkflowService} from '../Services/WorkflowService.js';

/**
 * Node info (dashboard).
 */
export class NodeRoute extends DefaultRoute {

    public static BASE = 'node';

    public getExpressRouter(): Router {
        this._get(this._getUrl('v1', NodeRoute.BASE, 'info'), DefaultRouteCheckUserIsLoginACL, async(): Promise<NodeInfoResponse> => {
            const engine = EngineService.getInstance();

            return {
                statusCode: StatusCodes.OK,
                node: engine.getNodeId(),
                version: NODE_VERSION,
                uptime: Math.round(process.uptime()),
                entryTypes: WorkflowService.entryTypes().length,
                workflows: (await WorkflowService.list()).length,
                processes: await engine.getStore().countByStatus(),
                queue: await engine.getQueue().getQueue().stats()
            };
        }, {
            description: 'Node, process and queue counters',
            tags: ['node'],
            responseBodySchema: SchemaNodeInfoResponse,
            aclRight: Right.node_read
        });

        return super.getExpressRouter();
    }

}