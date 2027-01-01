import {DefaultRoute, DefaultRouteCheckUserIsLoginACL} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {type DefaultReturn, SchemaDefaultReturn, StatusCodes} from 'figtree-schemas';
import {
    type PluginEntry,
    type PluginListResponse,
    Right,
    SchemaPluginListResponse,
    SchemaPluginSaveRequest
} from 'flowtree-node-schemas';
import type {PluginRecord} from '../Plugins/EntryPluginHost.js';
import {EntryPluginService, type PluginDecision} from '../Services/EntryPluginService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * Entry plugins (admin): list, enable / disable for the next start.
 */
export class PluginRoute extends DefaultRoute {

    public static BASE = 'plugin';

    public getExpressRouter(): Router {
        this._get(this._getUrl('v1', PluginRoute.BASE, 'list'), DefaultRouteCheckUserIsLoginACL, async(): Promise<PluginListResponse> => {
            const service = EntryPluginService.getInstance();
            const decisions = await service?.decisions() ?? new Map<string, PluginDecision>();

            return {
                statusCode: StatusCodes.OK,
                list: (service?.records() ?? []).map((r: PluginRecord): PluginEntry => ({
                    name: r.manifest.name,
                    version: r.manifest.version,
                    description: r.manifest.description,
                    author: r.manifest.author,
                    url: r.manifest.url,
                    path: r.path,
                    enabled: r.enabled,
                    enabledNext: decisions.get(r.manifest.name)?.enabled ?? r.enabled,
                    isolated: r.isolated,
                    isolatedNext: decisions.get(r.manifest.name)?.isolated ?? r.isolated,
                    state: r.state,
                    error: r.error,
                    entries: r.entries
                }))
            };
        }, {
            description: 'Entry plugins found on this node',
            tags: ['plugin'],
            responseBodySchema: SchemaPluginListResponse,
            aclRight: Right.node_read
        });

        this._post(this._getUrl('v1', PluginRoute.BASE, 'save'), DefaultRouteCheckUserIsLoginACL, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            const body = RouteHelper.need(data.body);
            const service = EntryPluginService.getInstance();

            if (service === null) {
                throw new Error('plugins are not available on this node');
            }

            await service.setEnabled(body.name, body.enabled, body.isolated);

            return {statusCode: StatusCodes.OK, msg: 'applies on the next start of the node'};
        }), {
            description: 'Enable or disable a plugin (next start)',
            tags: ['plugin'],
            bodySchema: SchemaPluginSaveRequest,
            responseBodySchema: SchemaDefaultReturn,
            aclRight: Right.plugin_admin
        });

        return super.getExpressRouter();
    }

}