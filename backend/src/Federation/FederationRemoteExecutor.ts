import {Protocol, type RemoteCancel, type RemoteExecutor, type RemoteStepRequest} from '@stefanwerfling/flowtree';
import {FederationEndpoint, type FederationTransport} from './FederationTransport.js';
import type {Peer, PeerSource} from './Peer.js';

/**
 * FederationRemoteExecutor - fire and forget steps on peers: the token stops "remote", the peer answers later on
 * /federation/result (ProcessEngine.complete()). A failed send rejects, the runtime then stops the token "error"
 * (retry / error port apply).
 */
export class FederationRemoteExecutor implements RemoteExecutor {

    protected _peers: PeerSource;

    protected _transport: FederationTransport;

    /**
     * Constructor.
     * @param {PeerSource} peers
     * @param {FederationTransport} transport
     */
    public constructor(peers: PeerSource, transport: FederationTransport) {
        this._peers = peers;
        this._transport = transport;
    }

    public async execute(node: string, request: RemoteStepRequest): Promise<void> {
        await this._transport.send(this._need(node), FederationEndpoint.step, request);
    }

    public async cancel(node: string, request: string): Promise<void> {
        const message: RemoteCancel = {protocol: Protocol.VERSION, request: request, reason: 'cancelled by the owner'};

        await this._transport.send(this._need(node), FederationEndpoint.cancel, message);
    }

    /**
     * Configured peer.
     * @param {string} node
     * @returns {Peer}
     * @throws {Error} unknown
     */
    protected _need(node: string): Peer {
        const peer = this._peers.peer(node);

        if (peer === null) {
            throw new Error(`unknown peer "${node}"`);
        }

        return peer;
    }

}