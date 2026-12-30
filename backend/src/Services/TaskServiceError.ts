/**
 * Error of the task API with an HTTP-like kind.
 */
export class TaskServiceError extends Error {

    public static readonly NOT_FOUND = 'not_found';
    public static readonly FORBIDDEN = 'forbidden';
    public static readonly CONFLICT = 'conflict';

    public readonly kind: string;

    /**
     * Constructor.
     * @param {string} kind
     * @param {string} message
     */
    public constructor(kind: string, message: string) {
        super(message);
        this.kind = kind;
    }

}