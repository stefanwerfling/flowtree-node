import {RouteError} from '@stefanwerfling/figtree';
import {EngineException, ModelException, StoreException} from '@stefanwerfling/flowtree';
import {type SessionData, StatusCodes} from 'figtree-schemas';
import {TaskServiceError} from '../Services/TaskServiceError.js';

/**
 * RouteHelper - error mapping, session user and body checks of the routes.
 */
export class RouteHelper {

    /**
     * Turn service errors into RouteErrors (status code + message).
     * @param {unknown} e
     * @returns {never}
     * @throws {RouteError}
     */
    public static fail(e: unknown): never {
        if (e instanceof RouteError) {
            throw e;
        }

        const message = e instanceof Error ? e.message : String(e);

        if (e instanceof TaskServiceError) {
            const status: Record<string, StatusCodes> = {
                [TaskServiceError.NOT_FOUND]: StatusCodes.NOT_FOUND,
                [TaskServiceError.FORBIDDEN]: StatusCodes.FORBIDDEN
            };

            throw new RouteError(status[e.kind] ?? StatusCodes.CONFLICT, message);
        }

        if (e instanceof EngineException && (e.getCode() === EngineException.UNKNOWN_PROCESS || e.getCode() === EngineException.UNKNOWN_WORKFLOW)) {
            throw new RouteError(StatusCodes.NOT_FOUND, message);
        }

        if ((e instanceof StoreException && e.getCode() === StoreException.CONFLICT) || (e instanceof EngineException && e.getCode() === EngineException.BUSY)) {
            throw new RouteError(StatusCodes.CONFLICT, message);
        }

        if (e instanceof ModelException) {
            throw new RouteError(StatusCodes.BAD_REQUEST, message);
        }

        throw new RouteError(StatusCodes.BAD_REQUEST, message);
    }

    /**
     * Run a route body, map errors.
     * @param {Function} body
     * @returns {Promise<T>}
     */
    public static async run<T>(body: () => Promise<T>): Promise<T> {
        try {
            return await body();
        } catch (e) {
            return RouteHelper.fail(e);
        }
    }

    /**
     * Id of the logged in user.
     * @param {SessionData|undefined} session
     * @returns {string}
     * @throws {RouteError} not logged in
     */
    public static sessionUserId(session: SessionData | undefined): string {
        const id = session?.user.userid;

        if (id === undefined || id === '' || session?.user.isLogin !== true) {
            throw new RouteError(StatusCodes.UNAUTHORIZED, 'not logged in');
        }

        return id;
    }

    /**
     * Required body.
     * @param {T|undefined} body
     * @returns {T}
     * @throws {RouteError}
     */
    public static need<T>(body: T | undefined): T {
        if (body === undefined) {
            throw new RouteError(StatusCodes.BAD_REQUEST, 'request body is missing');
        }

        return body;
    }

}