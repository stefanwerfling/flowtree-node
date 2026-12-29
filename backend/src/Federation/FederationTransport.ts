import type {Peer} from './Peer.js';

/**
 * Federation endpoints (POST /json/v1/federation/<name>).
 */
export enum FederationEndpoint {
    hello = 'hello',
    heartbeat = 'heartbeat',
    step = 'step',
    result = 'result',
    cancel = 'cancel'
}

/**
 * Path of an endpoint.
 * @param {FederationEndpoint} endpoint
 * @returns {string}
 */
export const federationPath = (endpoint: FederationEndpoint): string => `/json/v1/federation/${endpoint}`;

/**
 * Sends signed messages to a peer. Resolves with the parsed answer, rejects on transport errors and non-2xx answers.
 */
export type FederationTransport = {
    send(peer: Peer, endpoint: FederationEndpoint, body: unknown): Promise<unknown>;
};