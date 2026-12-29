import {ACLRbac} from '@stefanwerfling/figtree';
import {Right, Role, ROLE_RIGHTS} from 'flowtree-node-schemas';
import {Rbac} from 'rbac-simple';

/**
 * Roles and rights (flowtree-node-schemas ROLE_RIGHTS) for figtree's ACL.
 */
export class FlowtreeNodeAcl extends ACLRbac<Role, Right> {

    public constructor() {
        super();

        const rights: Record<string, Record<string, never>> = {};

        for (const right of Object.values(Right)) {
            rights[right] = {};
        }

        this._rbac = new Rbac<Role, Right>(
            Object.values(Role),
            rights as Record<Right, Record<string, never>>,
            {...ROLE_RIGHTS} as Record<Role, Right[]>
        );
    }

}