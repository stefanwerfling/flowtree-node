import {HttpRouteLoader, type IDefaultRoute} from '@stefanwerfling/figtree';
import {CredentialRoute} from './CredentialRoute.js';
import {LoginRoute} from './LoginRoute.js';
import {NodeRoute} from './NodeRoute.js';
import {ProcessRoute} from './ProcessRoute.js';
import {UserRoute} from './UserRoute.js';
import {WorkflowRoute} from './WorkflowRoute.js';

/**
 * REST routes of flowtree-node (/json/v1/...).
 */
export class FlowtreeNodeRouteLoader extends HttpRouteLoader {

    public static override async loadRoutes(): Promise<IDefaultRoute[]> {
        return [
            new LoginRoute(),
            new UserRoute(),
            new WorkflowRoute(),
            new ProcessRoute(),
            new CredentialRoute(),
            new NodeRoute()
        ];
    }

}