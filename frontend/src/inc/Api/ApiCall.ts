import {NetFetch, Response as NetResponse, type ResponseValidate, UnauthorizedError} from 'bambooo';
import {StatusCodes} from 'figtree-schemas';
import {type ExtractSchemaResultType, type Schema, Vts} from 'vts';
import {ApiError} from './ApiError';
import {I18n} from '../I18n/I18n';

/**
 * Envelope every figtree JSON answer has (statusCode + msg); other keys are checked afterwards against the
 * response schema of the route. Errors (RouteError) come with HTTP 200 and only statusCode/msg, which the
 * strict response schema would reject — so the status is checked first.
 */
const SchemaEnvelope = Vts.object({
    statusCode: Vts.string(),
    msg: Vts.optional(Vts.string())
}, {
    objectSchema: {
        ignoreAdditionalItems: true
    }
});

type Envelope = ExtractSchemaResultType<typeof SchemaEnvelope>;

/**
 * Handler called on an UNAUTHORIZED answer (session expired).
 */
export type ApiUnauthorizedHandler = () => void;

/**
 * REST calls of the flowtree-node API (/json/v1/<base>/<name>) through bambooo's NetFetch.
 */
export class ApiCall {

    /**
     * Base url of the API.
     */
    public static readonly BASE = '/json/v1/';

    /**
     * Unauthorized handler.
     * @protected
     */
    protected static _onUnauthorized: ApiUnauthorizedHandler | null = null;

    /**
     * Set the handler for an expired session.
     * @param {ApiUnauthorizedHandler|null} handler
     */
    public static setUnauthorizedHandler(handler: ApiUnauthorizedHandler | null): void {
        ApiCall._onUnauthorized = handler;
    }

    /**
     * GET request.
     * @param {string} path e.g. 'workflow/list'
     * @param {Schema} schema response schema
     * @param {string[]} accept accepted status codes
     * @returns {Promise<T>}
     */
    public static async get<T>(path: string, schema: Schema<T>, accept: string[] = [StatusCodes.OK]): Promise<T> {
        const data = await NetFetch.get(`${ApiCall.BASE}${path}`, SchemaEnvelope, ApiCall._validator(accept));

        return ApiCall._strict(data, schema);
    }

    /**
     * POST request.
     * @param {string} path e.g. 'workflow/save'
     * @param {object} body request body
     * @param {Schema} schema response schema
     * @param {string[]} accept accepted status codes
     * @returns {Promise<T>}
     */
    public static async post<T>(path: string, body: object, schema: Schema<T>, accept: string[] = [StatusCodes.OK]): Promise<T> {
        const data = await NetFetch.post(`${ApiCall.BASE}${path}`, body, SchemaEnvelope, ApiCall._validator(accept));

        return ApiCall._strict(data, schema);
    }

    /**
     * Validator: status code check (throws ApiError / UnauthorizedError).
     * @param {string[]} accept
     * @returns {ResponseValidate}
     * @protected
     */
    protected static _validator(accept: string[]): ResponseValidate {
        return {
            isValidate: <T>(data: T): data is T => {
                const envelope = data as unknown as Envelope;

                if (accept.includes(envelope.statusCode)) {
                    return true;
                }

                if (envelope.statusCode === StatusCodes.UNAUTHORIZED) {
                    if (ApiCall._onUnauthorized !== null) {
                        ApiCall._onUnauthorized();
                    }

                    throw new UnauthorizedError(envelope.msg ?? I18n.t('not logged in'));
                }

                throw new ApiError(envelope.statusCode, envelope.msg ?? I18n.t('request failed (status %s)', envelope.statusCode));
            }
        };
    }

    /**
     * Strict check against the response schema of the route.
     * @param {Envelope} data
     * @param {Schema} schema
     * @returns {T}
     * @protected
     */
    protected static _strict<T>(data: Envelope, schema: Schema<T>): T {
        if (NetResponse.isSchemaValidate(schema, data)) {
            return data;
        }

        throw new ApiError(StatusCodes.INTERNAL_ERROR, I18n.t('invalid response'));
    }

}