import {DefaultRoute, DefaultRouteCheckUserIsLoginACL, RouteError} from '@stefanwerfling/figtree';
import type {ProcessFilter, ProcessStatus, WorkflowDefinition} from '@stefanwerfling/flowtree';
import type {Router} from 'express';
import {type DefaultReturn, SchemaDefaultReturn, StatusCodes} from 'figtree-schemas';
import {
    type ProcessAdoptResponse,
    type ProcessCleanupResponse,
    type ProcessCountResponse,
    type ProcessGetResponse,
    type ProcessListItem,
    type ProcessListPosition,
    type ProcessListResponse,
    type ProcessRetentionResponse,
    type ProcessStartResponse,
    Right,
    SchemaIdRequest,
    SchemaProcessAdoptRequest,
    SchemaProcessAdoptResponse,
    SchemaProcessCleanupResponse,
    SchemaProcessCountResponse,
    SchemaProcessGetResponse,
    SchemaProcessListRequest,
    SchemaProcessListResponse,
    SchemaProcessMoveRequest,
    SchemaProcessResumeRequest,
    SchemaProcessRetentionResponse,
    SchemaProcessStartRequest,
    SchemaProcessStartResponse,
    SchemaProcessTokenRequest
} from 'flowtree-node-schemas';
import type {ProcessTokenEntity} from '../Db/Entities/ProcessTokenEntity.js';
import type {ProcessRow} from '../Engine/MariaDbProcessStore.js';
import {EngineService} from '../Services/EngineService.js';
import {ProcessCleanupJob} from '../Services/ProcessCleanupJob.js';
import {ProcessCleanupService} from '../Services/ProcessCleanupService.js';
import {TaskService} from '../Services/TaskService.js';
import {WorkflowService} from '../Services/WorkflowService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * Processes: list, detail, start and token control.
 */
export class ProcessRoute extends DefaultRoute {

    public static BASE = 'process';

    public getExpressRouter(): Router {
        const engine = (): EngineService => EngineService.getInstance();

        this._post(this._getUrl('v1', ProcessRoute.BASE, 'list'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<ProcessListResponse> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);
            const filter: ProcessFilter & {search?: string; roots?: boolean;} = {};

            if (body.workflow !== undefined) {
                filter.workflow = body.workflow;
            }

            if (body.status !== undefined) {
                filter.status = body.status;
            }

            if (body.reason !== undefined) {
                filter.reason = body.reason;
            }

            if (body.entry !== undefined) {
                filter.entry = body.entry;
            }

            if (body.parentId !== undefined) {
                filter.parentId = body.parentId;
            }

            if (body.search !== undefined) {
                filter.search = body.search;
            }

            if (body.roots === true && body.parentId === undefined) {
                filter.roots = true;
            }

            const limit = Math.min(500, Math.max(1, body.limit ?? 50));
            const {rows, total} = await engine().getStore().list(filter, Math.max(0, body.offset ?? 0), limit);
            const names = new Map((await WorkflowService.list()).map((w) => [w.id, w.name]));
            const ids = rows.map((r: ProcessRow): string => r.process.id);
            const [children, tasks] = await Promise.all([
                engine().getStore().childCounts(ids),
                new TaskService(engine().getEngine(), engine().getStore()).openByProcess(ids)
            ]);
            const definitions = new Map<string, WorkflowDefinition | null>();

            for (const r of rows) {
                const key = `${r.process.workflowId}@${r.process.version}`;

                if (!definitions.has(key)) {
                    // eslint-disable-next-line no-await-in-loop -- one load per workflow version of the page
                    definitions.set(key, await engine().getStore().loadDefinition(r.process.workflowId, r.process.version));
                }
            }

            const position = (r: ProcessRow, t: ProcessTokenEntity): ProcessListPosition => {
                const entry = definitions.get(`${r.process.workflowId}@${r.process.version}`)?.entries.find((e): boolean => e.id === t.entry);

                return {entry: t.entry, name: entry?.name ?? t.entry, reason: t.reason};
            };

            return {
                statusCode: StatusCodes.OK,
                total: total,
                list: rows.map((r: ProcessRow): ProcessListItem => ({
                    id: r.process.id,
                    workflow: r.process.workflowId,
                    version: r.process.version,
                    name: names.get(r.process.workflowId) ?? r.process.workflowId,
                    status: r.process.status as ProcessStatus,
                    tenant: r.process.tenant,
                    parentId: r.process.parentId,
                    tokens: r.process.tokens,
                    entries: [...new Set(r.tokens.map((t: ProcessTokenEntity): string => t.entry))],
                    reasons: [...new Set(r.tokens.map((t: ProcessTokenEntity) => t.reason).filter((x): x is string => x !== null))],
                    created: r.process.created,
                    updated: r.process.updated,
                    wakeAt: r.process.wakeAt,
                    began: r.process.began,
                    ended: r.process.ended,
                    runTime: r.process.runTime,
                    reached: r.process.reached,
                    total: definitions.get(`${r.process.workflowId}@${r.process.version}`)?.entries.length ?? null,
                    error: r.process.error,
                    positions: r.tokens.map((t: ProcessTokenEntity): ProcessListPosition => position(r, t)),
                    tasks: tasks.get(r.process.id) ?? [],
                    children: children.get(r.process.id) ?? 0
                }))
            };
        }), {
            description: 'Processes (filter, paging)',
            tags: ['process'],
            bodySchema: SchemaProcessListRequest,
            responseBodySchema: SchemaProcessListResponse,
            aclRight: Right.process_read
        });

        this._post(this._getUrl('v1', ProcessRoute.BASE, 'get'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<ProcessGetResponse> => RouteHelper.run(async() => {
            const state = await engine().getEngine().get(RouteHelper.need(data.body).id);

            if (state === null) {
                throw new RouteError(StatusCodes.NOT_FOUND, 'unknown process');
            }

            const response: ProcessGetResponse = {statusCode: StatusCodes.OK, process: state};
            const definition = await engine().getStore().loadDefinition(state.workflow, state.version);

            if (definition !== null) {
                response.definition = definition;
            }

            return response;
        }), {
            description: 'Process state and its workflow version',
            tags: ['process'],
            bodySchema: SchemaIdRequest,
            responseBodySchema: SchemaProcessGetResponse,
            aclRight: Right.process_read
        });

        this._post(this._getUrl('v1', ProcessRoute.BASE, 'start'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<ProcessStartResponse> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);
            const state = await engine().getEngine().start(body.workflow, {
                ...body.version === undefined ? {} : {version: body.version},
                ...body.start === undefined ? {} : {start: body.start},
                params: body.params ?? {},
                tenant: body.tenant ?? null,
                triggerSource: 'api'
            });

            return {statusCode: StatusCodes.OK, id: state.id};
        }), {
            description: 'Start a process',
            tags: ['process'],
            bodySchema: SchemaProcessStartRequest,
            responseBodySchema: SchemaProcessStartResponse,
            aclRight: Right.process_control
        });

        this._post(this._getUrl('v1', ProcessRoute.BASE, 'resume'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<ProcessCountResponse> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);

            return {statusCode: StatusCodes.OK, count: await engine().getEngine().resume(body.id, body.event, body.data, body.token)};
        }), {
            description: 'Send an event to waiting tokens',
            tags: ['process'],
            bodySchema: SchemaProcessResumeRequest,
            responseBodySchema: SchemaProcessCountResponse,
            aclRight: Right.process_control
        });

        this._post(this._getUrl('v1', ProcessRoute.BASE, 'retry'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<ProcessCountResponse> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);

            return {statusCode: StatusCodes.OK, count: await engine().getEngine().retry(body.id, body.token)};
        }), {
            description: 'Retry stopped tokens',
            tags: ['process'],
            bodySchema: SchemaProcessTokenRequest,
            responseBodySchema: SchemaProcessCountResponse,
            aclRight: Right.process_control
        });

        this._post(this._getUrl('v1', ProcessRoute.BASE, 'cancel'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);

            await engine().getEngine().cancel(body.id, body.token);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Cancel a process or a token',
            tags: ['process'],
            bodySchema: SchemaProcessTokenRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.process_control
        });

        this._post(this._getUrl('v1', ProcessRoute.BASE, 'moveto'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);

            await engine().getEngine().moveTo(body.id, body.token, body.entry);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Move a token to another entry',
            tags: ['process'],
            bodySchema: SchemaProcessMoveRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.process_control
        });

        this._post(this._getUrl('v1', ProcessRoute.BASE, 'adopt'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<ProcessAdoptResponse> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);
            const report = await engine().getEngine().adopt(body.id, body.version, body.mapping ?? {}, body.check === true);

            return {statusCode: StatusCodes.OK, report: report};
        }), {
            description: 'Move a process to another workflow version (check: report only)',
            tags: ['process'],
            bodySchema: SchemaProcessAdoptRequest,
            responseBodySchema: SchemaProcessAdoptResponse,
            aclRight: Right.process_control
        });

        this._post(this._getUrl('v1', ProcessRoute.BASE, 'delete'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            await engine().getStore().delete(RouteHelper.need(data.body).id);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Delete a process and its sub-processes',
            tags: ['process'],
            bodySchema: SchemaIdRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.process_control
        });

        this._get(this._getUrl('v1', ProcessRoute.BASE, 'retention'), DefaultRouteCheckUserIsLoginACL, async(): Promise<ProcessRetentionResponse> => RouteHelper.run(async() => ({
            statusCode: StatusCodes.OK,
            ...ProcessCleanupJob.defaults()
        })), {
            description: 'Retention defaults of the node (process_days, process_failed_days)',
            tags: ['process'],
            responseBodySchema: SchemaProcessRetentionResponse,
            aclRight: Right.workflow_read
        });

        this._post(this._getUrl('v1', ProcessRoute.BASE, 'cleanup'), DefaultRouteCheckUserIsLoginACL, async(): Promise<ProcessCleanupResponse> => RouteHelper.run(async() => ({
            statusCode: StatusCodes.OK,
            deleted: await new ProcessCleanupService(engine().getStore()).cleanup(Date.now(), ProcessCleanupJob.defaults())
        })), {
            description: 'Delete the old finished processes now (same rules as the hourly cleanup)',
            tags: ['process'],
            responseBodySchema: SchemaProcessCleanupResponse,
            aclRight: Right.process_control
        });

        return super.getExpressRouter();
    }

}