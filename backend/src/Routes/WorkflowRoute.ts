import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import {EntryCategories} from '@stefanwerfling/flowtree';
import type {Router} from 'express';
import {type DefaultReturn, SchemaDefaultReturn, SchemaSessionData, StatusCodes} from 'figtree-schemas';
import {
    type EntryPortsResponse,
    type EntrySampleResponse,
    type LatestRunResponse,
    type FollowUpResponse,
    SchemaEntrySampleRequest,
    SchemaEntrySampleResponse,
    SchemaLatestRunRequest,
    SchemaLatestRunResponse,
    SchemaFollowUpResponse,
    type WorkflowParamsResponse,
    type EntryTypeListResponse,
    Right,
    SchemaEntryPortsRequest,
    SchemaEntryPortsResponse,
    SchemaWorkflowParamsRequest,
    SchemaWorkflowParamsResponse,
    SchemaEntryTypeListResponse,
    type SchedulePreviewResponse,
    SchemaSchedulePreviewRequest,
    SchemaSchedulePreviewResponse,
    SchemaIdRequest,
    SchemaWorkflowGetRequest,
    SchemaWorkflowGetResponse,
    SchemaWorkflowListResponse,
    SchemaWorkflowPermissionResponse,
    SchemaWorkflowPermissionSaveRequest,
    SchemaWorkflowSaveRequest,
    SchemaWorkflowSaveResponse,
    type WorkflowGetResponse,
    type WorkflowListResponse,
    type WorkflowPermissionResponse,
    type WorkflowSaveResponse
} from 'flowtree-node-schemas';
import {EngineService} from '../Services/EngineService.js';
import {StartService} from '../Services/StartService.js';
import {TaskServiceError} from '../Services/TaskServiceError.js';
import {UserService} from '../Services/UserService.js';
import {WorkflowService} from '../Services/WorkflowService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * Workflow definitions and entry types.
 */
export class WorkflowRoute extends DefaultRoute {

    public static BASE = 'workflow';

    public getExpressRouter(): Router {
        this._get(this._getUrl('v1', WorkflowRoute.BASE, 'list'), DefaultRouteCheckUserIsLoginACL, async(): Promise<WorkflowListResponse> => ({
            statusCode: StatusCodes.OK,
            list: await WorkflowService.list()
        }), {
            description: 'Workflows (latest versions)',
            tags: ['workflow'],
            responseBodySchema: SchemaWorkflowListResponse,
            aclRight: Right.workflow_read
        });

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'get'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<WorkflowGetResponse> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);
            const result = await WorkflowService.get(body.id, body.version);
            const response: WorkflowGetResponse = {statusCode: result.definition === null ? StatusCodes.NOT_FOUND : StatusCodes.OK, versions: result.versions};

            if (result.definition !== null) {
                response.definition = result.definition;
            }

            return response;
        }), {
            description: 'A workflow version and the version list',
            tags: ['workflow'],
            bodySchema: SchemaWorkflowGetRequest,
            responseBodySchema: SchemaWorkflowGetResponse,
            aclRight: Right.workflow_read
        });

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'save'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<WorkflowSaveResponse> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);
            const user = await UserService.get(RouteHelper.sessionUserId(data.session));

            return WorkflowService.save(body.definition, user?.username ?? null, body.validateOnly === true);
        }), {
            description: 'Compile and store a definition as the next version (validateOnly: compile only)',
            tags: ['workflow'],
            bodySchema: SchemaWorkflowSaveRequest,
            responseBodySchema: SchemaWorkflowSaveResponse,
            sessionSchema: SchemaSessionData,
            aclRight: Right.workflow_write
        });

        this._get(this._getUrl('v1', WorkflowRoute.BASE, 'entrytypes'), DefaultRouteCheckUserIsLoginACL, async(): Promise<EntryTypeListResponse> => ({
            statusCode: StatusCodes.OK,
            list: WorkflowService.entryTypes(),
            categories: EntryCategories.ALL.map((c): {key: string; label: string;} => ({key: c.key, label: c.label}))
        }), {
            description: 'Entry types of this node (palette, config forms)',
            tags: ['workflow'],
            responseBodySchema: SchemaEntryTypeListResponse,
            aclRight: Right.workflow_read
        });

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'params'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<WorkflowParamsResponse> => {
            const body = RouteHelper.need(data.body);

            return WorkflowService.params(body.definition, body.entry);
        }, {
            description: 'Design-time params per entry of a (draft) definition: what a value picker can offer',
            tags: ['workflow'],
            bodySchema: SchemaWorkflowParamsRequest,
            responseBodySchema: SchemaWorkflowParamsResponse,
            aclRight: Right.workflow_read
        });

        this._get(this._getUrl('v1', WorkflowRoute.BASE, 'followups'), DefaultRouteCheckUserIsLoginACL, async(): Promise<FollowUpResponse> => RouteHelper.run(async() => ({
            statusCode: StatusCodes.OK,
            list: await WorkflowService.followUps()
        })), {
            description: 'Which entry types follow which ports (suggestions on a free port)',
            tags: ['workflow'],
            responseBodySchema: SchemaFollowUpResponse,
            aclRight: Right.workflow_read
        });

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'sample'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<EntrySampleResponse> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);

            return {statusCode: StatusCodes.OK, sample: await WorkflowService.sample(body.workflow, body.entry)};
        }), {
            description: 'Input and output values of an entry in the latest run with run data (process data: needs process_read)',
            tags: ['workflow'],
            bodySchema: SchemaEntrySampleRequest,
            responseBodySchema: SchemaEntrySampleResponse,
            aclRight: Right.process_read
        });

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'latestrun'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<LatestRunResponse> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);

            return {statusCode: StatusCodes.OK, run: await WorkflowService.latestRun(body.workflow, body.process)};
        }), {
            description: 'What every entry did in the latest run with run data (process data: needs process_read)',
            tags: ['workflow'],
            bodySchema: SchemaLatestRunRequest,
            responseBodySchema: SchemaLatestRunResponse,
            aclRight: Right.process_read
        });

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'schedule'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<SchedulePreviewResponse> => {
            const body = RouteHelper.need(data.body);

            return WorkflowService.schedulePreview(body.config, body.count);
        }, {
            description: 'Next runs of a Schedule config',
            tags: ['workflow'],
            bodySchema: SchemaSchedulePreviewRequest,
            responseBodySchema: SchemaSchedulePreviewResponse,
            aclRight: Right.workflow_read
        });

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'ports'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<EntryPortsResponse> => {
            const body = RouteHelper.need(data.body);

            return WorkflowService.ports(body.type, body.version, body.config);
        }, {
            description: 'Ports of an entry for a config',
            tags: ['workflow'],
            bodySchema: SchemaEntryPortsRequest,
            responseBodySchema: SchemaEntryPortsResponse,
            aclRight: Right.workflow_read
        });

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'permissions'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<WorkflowPermissionResponse> => RouteHelper.run(async() => ({
            statusCode: StatusCodes.OK,
            list: await StartService.permissions(RouteHelper.need(data.body).id)
        })), {
            description: 'Start / read permissions of a workflow',
            tags: ['workflow'],
            bodySchema: SchemaIdRequest,
            responseBodySchema: SchemaWorkflowPermissionResponse,
            aclRight: Right.workflow_read
        });

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'permissionsave'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);

            if (await EngineService.getInstance().getStore().loadDefinition(body.workflow) === null) {
                throw new TaskServiceError(TaskServiceError.NOT_FOUND, `workflow "${body.workflow}" not found`);
            }

            await StartService.savePermissions(body.workflow, body.list);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Replace the start / read permissions of a workflow (not versioned)',
            tags: ['workflow'],
            bodySchema: SchemaWorkflowPermissionSaveRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.workflow_write
        });

        return super.getExpressRouter();
    }

}