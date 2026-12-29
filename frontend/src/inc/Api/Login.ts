import {SchemaDefaultReturn} from 'figtree-schemas';
import {SchemaIsLoginResponse, type SessionUser} from 'flowtree-node-schemas';
import {ApiCall} from './ApiCall';

/**
 * Login API (login/*).
 */
export class Login {

    /**
     * Log in (throws ApiError with the server message on wrong credentials).
     * @param {string} username
     * @param {string} password
     */
    public static async login(username: string, password: string): Promise<void> {
        await ApiCall.post('login/login', {username: username, password: password}, SchemaDefaultReturn);
    }

    /**
     * Logged in user, null when not logged in.
     * @returns {Promise<SessionUser|null>}
     */
    public static async isLogin(): Promise<SessionUser | null> {
        const response = await ApiCall.get('login/islogin', SchemaIsLoginResponse);

        if (response.status && response.user !== undefined) {
            return response.user;
        }

        return null;
    }

    /**
     * Log out.
     */
    public static async logout(): Promise<void> {
        await ApiCall.get('login/logout', SchemaDefaultReturn);
    }

    /**
     * Change the own password.
     * @param {string} current
     * @param {string} password
     */
    public static async changePassword(current: string, password: string): Promise<void> {
        await ApiCall.post('login/password', {current: current, password: password}, SchemaDefaultReturn);
    }

}