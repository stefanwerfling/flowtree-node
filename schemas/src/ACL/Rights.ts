// Roles and rights of flowtree-node (backend ACL and frontend menu)

/**
 * Roles.
 */
export enum Role {
    admin = 'admin',
    editor = 'editor',
    operator = 'operator',
    viewer = 'viewer'
}

/**
 * Rights.
 */
export enum Right {
    workflow_read = 'workflow_read',
    workflow_write = 'workflow_write',
    process_read = 'process_read',
    process_control = 'process_control',
    credential_read = 'credential_read',
    credential_write = 'credential_write',
    user_admin = 'user_admin',
    node_read = 'node_read',
    peer_admin = 'peer_admin',
    plugin_admin = 'plugin_admin'
}

/**
 * Rights per role (each role includes the rights listed for it).
 */
export const ROLE_RIGHTS: Readonly<Record<Role, readonly Right[]>> = {
    [Role.viewer]: [Right.workflow_read, Right.process_read, Right.node_read],
    [Role.operator]: [Right.workflow_read, Right.process_read, Right.process_control, Right.node_read, Right.credential_read],
    [Role.editor]: [
        Right.workflow_read, Right.workflow_write, Right.process_read, Right.process_control, Right.node_read,
        Right.credential_read, Right.credential_write
    ],
    [Role.admin]: Object.values(Right)
};