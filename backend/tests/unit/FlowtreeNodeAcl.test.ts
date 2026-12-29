import {describe, expect, it} from 'vitest';
import {Right, Role, ROLE_RIGHTS} from 'flowtree-node-schemas';
import {FlowtreeNodeAcl} from '../../src/ACL/FlowtreeNodeAcl.js';

describe('FlowtreeNodeAcl', () => {
    const acl = new FlowtreeNodeAcl();

    it('grants exactly the rights of ROLE_RIGHTS', async() => {
        for (const role of Object.values(Role)) {
            for (const right of Object.values(Right)) {
                // eslint-disable-next-line no-await-in-loop -- small matrix
                expect(await acl.checkAccess(role, right), `${role} / ${right}`).toBe(ROLE_RIGHTS[role].includes(right));
            }
        }
    });

    it('admin has everything, viewer can not write', async() => {
        expect(await acl.checkAccess(Role.admin, Right.user_admin)).toBe(true);
        expect(await acl.checkAccess(Role.viewer, Right.workflow_write)).toBe(false);
        expect(await acl.checkAccess(Role.viewer, Right.process_read)).toBe(true);
    });
});