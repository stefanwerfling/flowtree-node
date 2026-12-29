import {Right, type SessionUser} from 'flowtree-node-schemas';

/**
 * Client side snapshot of the logged in user (menu and button gating). UX only: every route checks its
 * right on the server.
 */
export class Session {

    /**
     * Logged in user.
     * @protected
     */
    protected static _user: SessionUser | null = null;

    /**
     * Rights of the user.
     * @protected
     */
    protected static _rights: Set<string> = new Set<string>();

    /**
     * Store the user of login/islogin.
     * @param {SessionUser|null} user
     */
    public static setUser(user: SessionUser | null): void {
        Session._user = user;
        Session._rights = new Set<string>(user?.rights ?? []);
    }

    /**
     * Logged in user.
     * @returns {SessionUser|null}
     */
    public static getUser(): SessionUser | null {
        return Session._user;
    }

    /**
     * True when the user has the right (no right: always).
     * @param {string} [right]
     * @returns {boolean}
     */
    public static hasRight(right?: string): boolean {
        return right === undefined || Session._rights.has(right);
    }

    /**
     * May edit workflows.
     * @returns {boolean}
     */
    public static canWriteWorkflows(): boolean {
        return Session.hasRight(Right.workflow_write);
    }

    /**
     * May control processes (start, resume, retry, cancel, move, adopt, delete).
     * @returns {boolean}
     */
    public static canControlProcesses(): boolean {
        return Session.hasRight(Right.process_control);
    }

}