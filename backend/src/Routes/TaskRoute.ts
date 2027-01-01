import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {type DefaultReturn, SchemaDefaultReturn, SchemaSessionData, StatusCodes} from 'figtree-schemas';
import {
    Right,
    SchemaIdRequest,
    SchemaTaskAssignRequest,
    SchemaTaskCountResponse,
    SchemaTaskGetResponse,
    SchemaTaskListRequest,
    SchemaTaskListResponse,
    SchemaTaskSubmitRequest,
    SchemaTaskSubmitResponse,
    type TaskCountResponse,
    type TaskGetResponse,
    type TaskListResponse,
    type TaskSubmitResponse
} from 'flowtree-node-schemas';
import {EngineService} from '../Services/EngineService.js';
import {TaskService} from '../Services/TaskService.js';
import {WorkflowService} from '../Services/WorkflowService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * User tasks: inbox lists, claim / release, submit, reassign (task_admin). The user comes from the session.
 */
export class TaskRoute extends DefaultRoute {

    public static BASE = 'task';

    public getExpressRouter(): Router {
        const service = (): TaskService => {
            const engine = EngineService.getInstance();

            return new TaskService(engine.getEngine(), engine.getStore());
        };

        const names = async(): Promise<Map<string, string>> => new Map((await WorkflowService.list()).map((w) => [w.id, w.name]));

        this._post(this._getUrl('v1', TaskRoute.BASE, 'list'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<TaskListResponse> => RouteHelper.run(async() => {
            const viewer = await TaskService.viewer(RouteHelper.sessionUserId(data.session));
            const result = await service().list(viewer, RouteHelper.need(data.body), await names());

            return {statusCode: StatusCodes.OK, ...result};
        }), {
            description: 'Tasks (mine, my queues, all for task_admin)',
            tags: ['task'],
            bodySchema: SchemaTaskListRequest,
            responseBodySchema: SchemaTaskListResponse,
            sessionSchema: SchemaSessionData,
            aclRight: Right.task_work
        });

        this._get(this._getUrl('v1', TaskRoute.BASE, 'count'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<TaskCountResponse> => RouteHelper.run(async() => {
            const viewer = await TaskService.viewer(RouteHelper.sessionUserId(data.session));

            return {statusCode: StatusCodes.OK, ...await service().count(viewer)};
        }), {
            description: 'Open task counts (bell)',
            tags: ['task'],
            responseBodySchema: SchemaTaskCountResponse,
            sessionSchema: SchemaSessionData,
            aclRight: Right.task_work
        });

        this._post(this._getUrl('v1', TaskRoute.BASE, 'get'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<TaskGetResponse> => RouteHelper.run(async() => {
            const viewer = await TaskService.viewer(RouteHelper.sessionUserId(data.session));

            return {statusCode: StatusCodes.OK, task: await service().get(viewer, RouteHelper.need(data.body).id, await names())};
        }), {
            description: 'Task with its form',
            tags: ['task'],
            bodySchema: SchemaIdRequest,
            responseBodySchema: SchemaTaskGetResponse,
            sessionSchema: SchemaSessionData,
            aclRight: Right.task_work
        });

        this._post(this._getUrl('v1', TaskRoute.BASE, 'claim'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            const viewer = await TaskService.viewer(RouteHelper.sessionUserId(data.session));

            await service().claim(viewer, RouteHelper.need(data.body).id);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Claim a task',
            tags: ['task'],
            bodySchema: SchemaIdRequest,
            responseBodySchema: SchemaDefaultReturn,
            sessionSchema: SchemaSessionData,
            aclRight: Right.task_work
        });

        this._post(this._getUrl('v1', TaskRoute.BASE, 'release'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            const viewer = await TaskService.viewer(RouteHelper.sessionUserId(data.session));

            await service().release(viewer, RouteHelper.need(data.body).id);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Release a claimed task',
            tags: ['task'],
            bodySchema: SchemaIdRequest,
            responseBodySchema: SchemaDefaultReturn,
            sessionSchema: SchemaSessionData,
            aclRight: Right.task_work
        });

        this._post(this._getUrl('v1', TaskRoute.BASE, 'submit'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<TaskSubmitResponse> => RouteHelper.run(async() => {
            const viewer = await TaskService.viewer(RouteHelper.sessionUserId(data.session));
            const body = RouteHelper.need(data.body);

            return {statusCode: StatusCodes.OK, ...await service().submit(viewer, body.id, body.outcome, body.values)};
        }), {
            description: 'Submit a task (the process continues on the outcome)',
            tags: ['task'],
            bodySchema: SchemaTaskSubmitRequest,
            responseBodySchema: SchemaTaskSubmitResponse,
            sessionSchema: SchemaSessionData,
            aclRight: Right.task_work
        });

        this._post(this._getUrl('v1', TaskRoute.BASE, 'assign'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            const viewer = await TaskService.viewer(RouteHelper.sessionUserId(data.session));
            const body = RouteHelper.need(data.body);

            await service().assign(viewer, body.id, body.candidates, body.claimedBy);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Reassign a task',
            tags: ['task'],
            bodySchema: SchemaTaskAssignRequest,
            responseBodySchema: SchemaDefaultReturn,
            sessionSchema: SchemaSessionData,
            aclRight: Right.task_admin
        });

        return super.getExpressRouter();
    }

}