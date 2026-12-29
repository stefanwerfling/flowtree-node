/**
 * Rejected federation message (HTTP 400 / 403 / 409 / 503 at the route).
 */
export class FederationRejection extends Error {

    public readonly status: number;

    public constructor(status: number, message: string) {
        super(message);
        this.name = 'FederationRejection';
        this.status = status;
    }

}