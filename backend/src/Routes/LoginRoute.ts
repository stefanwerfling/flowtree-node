import {createBruteForceProtection, DefaultRoute} from '@stefanwerfling/figtree';
import type {Router} from 'express';
import {type DefaultReturn, SchemaDefaultReturn, SchemaSessionData, StatusCodes} from 'figtree-schemas';
import {
    type IsLoginResponse,
    type PasswordRequest,
    SchemaIsLoginResponse,
    SchemaLoginRequest,
    SchemaPasswordRequest
} from 'flowtree-node-schemas';
import {UserService} from '../Services/UserService.js';
import {RouteHelper} from './RouteHelper.js';

/**
 * Login, login state, logout, own password.
 */
export class LoginRoute extends DefaultRoute {

    public static BASE = 'login';

    public getExpressRouter(): Router {
        this._post(this._getUrl('v1', LoginRoute.BASE, 'login'), false, async(_req, _res, data): Promise<DefaultReturn> => {
            const body = RouteHelper.need(data.body);
            const session = data.session;

            if (session === undefined) {
                return {statusCode: StatusCodes.INTERNAL_ERROR, msg: 'no session'};
            }

            const user = await UserService.login(body.username, body.password);

            if (user === null) {
                session.user = {isLogin: false, userid: '', role: ''};
                return {statusCode: StatusCodes.UNAUTHORIZED, msg: 'user name or password is wrong'};
            }

            session.user = {isLogin: true, userid: user.id, role: user.role};

            return {statusCode: StatusCodes.OK};
        }, {
            description: 'Log in',
            tags: ['login'],
            parser: createBruteForceProtection({name: 'login', limit: 10}),
            bodySchema: SchemaLoginRequest,
            responseBodySchema: SchemaDefaultReturn,
            sessionSchema: SchemaSessionData
        });

        this._get(this._getUrl('v1', LoginRoute.BASE, 'islogin'), false, async(_req, _res, data): Promise<IsLoginResponse> => {
            const user = data.session?.user.isLogin === true ? await UserService.get(data.session.user.userid) : null;

            if (user === null || user.disabled) {
                return {statusCode: StatusCodes.OK, status: false};
            }

            return {statusCode: StatusCodes.OK, status: true, user: UserService.sessionUser(user)};
        }, {
            description: 'Login state and the logged in user',
            tags: ['login'],
            responseBodySchema: SchemaIsLoginResponse,
            sessionSchema: SchemaSessionData
        });

        this._get(this._getUrl('v1', LoginRoute.BASE, 'logout'), false, async(req): Promise<DefaultReturn> => {
            await new Promise<void>((resolve: () => void): void => {
                req.session.destroy((): void => resolve());
            });

            return {statusCode: StatusCodes.OK};
        }, {
            description: 'Log out',
            tags: ['login'],
            responseBodySchema: SchemaDefaultReturn
        });

        this._post(this._getUrl('v1', LoginRoute.BASE, 'password'), true, async(_req, _res, data): Promise<DefaultReturn> => RouteHelper.run(async() => {
            const body: PasswordRequest = RouteHelper.need(data.body);

            await UserService.changePassword(RouteHelper.sessionUserId(data.session), body.current, body.password);

            return {statusCode: StatusCodes.OK};
        }), {
            description: 'Change the own password',
            tags: ['login'],
            parser: createBruteForceProtection({name: 'password', limit: 10}),
            bodySchema: SchemaPasswordRequest,
            responseBodySchema: SchemaDefaultReturn,
            sessionSchema: SchemaSessionData
        });

        return super.getExpressRouter();
    }

}