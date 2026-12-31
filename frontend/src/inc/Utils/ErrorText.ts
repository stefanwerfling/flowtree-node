import {HttpError, SchemaError, UnauthorizedError} from 'bambooo';
import {ApiError} from '../Api/ApiError';
import {I18n} from '../I18n/I18n';

/**
 * Readable message of an error thrown by an API call.
 */
export class ErrorText {

    /**
     * Message of an error.
     * @param {unknown} e
     * @returns {string}
     */
    public static of(e: unknown): string {
        if (e instanceof ApiError) {
            return e.message;
        }

        if (e instanceof UnauthorizedError) {
            return I18n.t('Not logged in (session expired).');
        }

        if (e instanceof SchemaError) {
            return `${e.message} ${e.errorsToStr()}`;
        }

        if (e instanceof HttpError) {
            return `HTTP ${e.getStatus()}: ${e.message}`;
        }

        if (e instanceof Error) {
            return e.message;
        }

        return String(e);
    }

}