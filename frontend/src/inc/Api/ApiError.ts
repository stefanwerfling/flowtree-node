/**
 * Error answer of the API (statusCode other than OK, with the server message).
 */
export class ApiError extends Error {

    /**
     * Status code of the answer (figtree StatusCodes value, e.g. "404").
     * @protected
     */
    protected _statusCode: string;

    /**
     * Constructor.
     * @param {string} statusCode
     * @param {string} message
     */
    public constructor(statusCode: string, message: string) {
        super(message);
        this.name = 'ApiError';
        this._statusCode = statusCode;
    }

    /**
     * Status code of the answer.
     * @returns {string}
     */
    public getStatusCode(): string {
        return this._statusCode;
    }

}