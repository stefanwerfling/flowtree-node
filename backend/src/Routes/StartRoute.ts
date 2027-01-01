import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {SchemaSessionData, StatusCodes} from 'figtree-schemas';
import {
    type MyProcessListResponse,
    Right,
    SchemaMyProcessListRequest,
    SchemaMyProcessListResponse,
    SchemaStartListResponse,
    SchemaStartRunRequest,
    SchemaStartRunResponse,
    type StartListResponse,
    type StartRunResponse
} from 'flowtree-node-schemas';
import {EngineService} from '../Services/EngineService.js';
import {StartService} from '../Services/StartService.js';
import {TaskService} from '../Services/TaskService.js';
import {WorkflowService} from '../Services/WorkflowService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * Start page and home page of participants: workflows I may start, start with the start form, my processes.
 * The user comes from the session; the start permissions are checked per workflow.
 */
export class StartRoute extends DefaultRoute {

    public static BASE = 'start';

    public getExpressRouter(): Router {
        const service = (): StartService => {
            const engine = EngineService.getInstance();

            return new StartService(engine.getEngine(), engine.getStore());
        };

        this._get(this._getUrl('v1', StartRoute.BASE, 'list'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<StartListResponse> => RouteHelper.run(async() => {
            const viewer = await TaskService.viewer(RouteHelper.sessionUserId(data.session));

            return {statusCode: StatusCodes.OK, list: await service().startable(viewer)};
        }), {
            description: 'Workflows I may start (with their start forms)',
            tags: ['start'],
            responseBodySchema: SchemaStartListResponse,
            sessionSchema: SchemaSessionData,
            aclRight: Right.workflow_start
        });

        this._post(this._getUrl('v1', StartRoute.BASE, 'run'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<StartRunResponse> => RouteHelper.run(async() => {
            const viewer = await TaskService.viewer(RouteHelper.sessionUserId(data.session));

            return service().start(viewer, RouteHelper.need(data.body));
        }), {
            description: 'Start a workflow with the values of its start form',
            tags: ['start'],
            bodySchema: SchemaStartRunRequest,
            responseBodySchema: SchemaStartRunResponse,
            sessionSchema: SchemaSessionData,
            aclRight: Right.workflow_start
        });

        this._post(this._getUrl('v1', StartRoute.BASE, 'processes'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<MyProcessListResponse> => RouteHelper.run(async() => {
            const viewer = await TaskService.viewer(RouteHelper.sessionUserId(data.session));
            const names = new Map((await WorkflowService.list()).map((w) => [w.id, w.name]));

            return {statusCode: StatusCodes.OK, ...await service().processes(viewer, RouteHelper.need(data.body), names)};
        }), {
            description: 'Processes started by me or of workflows I may follow',
            tags: ['start'],
            bodySchema: SchemaMyProcessListRequest,
            responseBodySchema: SchemaMyProcessListResponse,
            sessionSchema: SchemaSessionData,
            aclRight: Right.workflow_start
        });

        return super.getExpressRouter();
    }

}