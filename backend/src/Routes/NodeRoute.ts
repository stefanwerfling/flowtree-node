import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {StatusCodes} from 'figtree-schemas';
import {
    type NodeInfoResponse,
    type NodeStatsResponse,
    Right,
    SchemaNodeInfoResponse,
    SchemaNodeStatsRequest,
    SchemaNodeStatsResponse
} from 'flowtree-node-schemas';
import {NODE_VERSION} from '../Version.js';
import {EngineService} from '../Services/EngineService.js';
import {StatsService} from '../Services/StatsService.js';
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

        this._post(this._getUrl('v1', NodeRoute.BASE, 'stats'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<NodeStatsResponse> => ({
            statusCode: StatusCodes.OK,
            ...await StatsService.stats(data.body?.days)
        }), {
            description: 'Processes and user tasks per day over a period, with the totals of the period before',
            tags: ['node'],
            bodySchema: SchemaNodeStatsRequest,
            responseBodySchema: SchemaNodeStatsResponse,
            aclRight: Right.node_read
        });

        return super.getExpressRouter();
    }

}