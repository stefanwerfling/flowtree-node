// Roles and rights of flowtree-node (backend ACL and frontend menu)

/**
 * Roles (user = participant: tasks and starting workflows only).
 */
export enum Role {
    user = 'user',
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
    plugin_admin = 'plugin_admin',

    /**
     * Work on own tasks (inbox, claim, submit).
     */
    task_work = 'task_work',

    /**
     * See all tasks, reassign.
     */
    task_admin = 'task_admin',

    /**
     * Start workflows (checked against the start permissions of a workflow).
     */
    workflow_start = 'workflow_start'
}

/**
 * Rights per role (each role includes the rights listed for it).
 */
export const ROLE_RIGHTS: Readonly<Record<Role, readonly Right[]>> = {
    [Role.user]: [Right.task_work, Right.workflow_start],
    [Role.viewer]: [Right.workflow_read, Right.process_read, Right.node_read, Right.task_work, Right.workflow_start],
    [Role.operator]: [
        Right.workflow_read, Right.process_read, Right.process_control, Right.node_read, Right.credential_read,
        Right.task_work, Right.task_admin, Right.workflow_start
    ],
    [Role.editor]: [
        Right.workflow_read, Right.workflow_write, Right.process_read, Right.process_control, Right.node_read,
        Right.credential_read, Right.credential_write, Right.task_work, Right.task_admin, Right.workflow_start
    ],
    [Role.admin]: Object.values(Right)
};