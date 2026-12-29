import type {DBSetupHook} from '@stefanwerfling/figtree';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {UserService} from '../Services/UserService.js';

/**
 * Creates the first admin while the user table is empty (runs on every start, does nothing once users exist).
 */
export class AdminSetupHook implements DBSetupHook {

    public readonly id = 'flowtree-node:first-admin';

    public readonly mode = 'always';

    public async run(): Promise<void> {
        await UserService.ensureAdmin(FlowtreeNodeConfig.options().admin_password);
    }

}