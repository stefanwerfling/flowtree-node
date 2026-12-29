import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {SchemaSessionData, StatusCodes} from 'figtree-schemas';
import {
    type EntryPortsResponse,
    type EntryTypeListResponse,
    Right,
    SchemaEntryPortsRequest,
    SchemaEntryPortsResponse,
    SchemaEntryTypeListResponse,
    SchemaWorkflowGetRequest,
    SchemaWorkflowGetResponse,
    SchemaWorkflowListResponse,
    SchemaWorkflowSaveRequest,
    SchemaWorkflowSaveResponse,
    type WorkflowGetResponse,
    type WorkflowListResponse,
    type WorkflowSaveResponse
} from 'flowtree-node-schemas';
import {UserService} from '../Services/UserService.js';
import {WorkflowService} from '../Services/WorkflowService.js';
import {need, routeRun, sessionUserId} from './RouteHelper.js';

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

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'get'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<WorkflowGetResponse> => routeRun(async() => {
            const body = need(data.body);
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

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'save'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<WorkflowSaveResponse> => routeRun(async() => {
            const body = need(data.body);
            const user = await UserService.get(sessionUserId(data.session));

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
            list: WorkflowService.entryTypes()
        }), {
            description: 'Entry types of this node (palette, config forms)',
            tags: ['workflow'],
            responseBodySchema: SchemaEntryTypeListResponse,
            aclRight: Right.workflow_read
        });

        this._post(this._getUrl('v1', WorkflowRoute.BASE, 'ports'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<EntryPortsResponse> => {
            const body = need(data.body);

            return WorkflowService.ports(body.type, body.version, body.config);
        }, {
            description: 'Ports of an entry for a config',
            tags: ['workflow'],
            bodySchema: SchemaEntryPortsRequest,
            responseBodySchema: SchemaEntryPortsResponse,
            aclRight: Right.workflow_read
        });

        return super.getExpressRouter();
    }

}