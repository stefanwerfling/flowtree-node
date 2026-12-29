import {DefaultRoute, Logger, RedisClient} from '@stefanwerfling/figtree';
import type {Request, Response, Router} from 'express';
import {type DefaultHandlerReturn, HandlerResultType, StatusCodes} from 'figtree-schemas';
import type {Federation} from '../Federation/Federation.js';
import {FederationRejection} from '../Federation/FederationRejection.js';
import {FederationSigner, type NonceCache} from '../Federation/FederationSigner.js';
import {FederationEndpoint, federationPath} from '../Federation/FederationTransport.js';
import type {Peer} from '../Federation/Peer.js';
import {FlowtreeNodeConfig} from '../Config/FlowtreeNodeConfig.js';
import {EngineService} from '../Services/EngineService.js';
import {PeerService} from '../Services/PeerService.js';

/**
 * Nonces of the replay protection in Redis (all workers of the node).
 */
const redisNonces: NonceCache = {
    remember: async(nonce: string, ttlMs: number): Promise<boolean> => RedisClient.getInstance().setIfAbsent(
        nonce,
        '1',
        `${FlowtreeNodeConfig.options().namespace ?? 'flowtree'}:fed-nonce`,
        ttlMs
    )
};

/**
 * Peer of a verified request.
 */
const PEER = 'flowtreePeer';

/**
 * Node to node API (/json/v1/federation/...): no session, every request HMAC signed by a configured, enabled peer
 * (FederationSigner). Answers 401 for a bad signature, the FederationRejection status for invalid messages.
 */
export class FederationRoute extends DefaultRoute {

    public static BASE = 'federation';

    /**
     * Verify the signature; sets res.locals.flowtreePeer.
     * @param {Request} req
     * @param {Response} res
     * @returns {Promise<boolean>}
     */
    public static async verify(req: Request, res: Response): Promise<boolean> {
        const engine = EngineService.getInstance();
        const peers = PeerService.getInstance();

        if (engine.getFederation() === null) {
            FederationRoute._send(res, 403, {statusCode: StatusCodes.FORBIDDEN, msg: 'federation is disabled on this node'});
            return false;
        }

        const body = req.body === undefined ? '' : JSON.stringify(req.body);
        const path = req.originalUrl.split('?')[0] ?? '';
        const result = await FederationSigner.verify(req.headers, engine.getNodeId(), (id: string): string | null => peers.keyIn(id), req.method, path, body, redisNonces);

        if (!result.ok) {
            Logger.getLogger().warn(`federation: rejected ${req.method} ${path} from ${req.ip ?? '?'}: ${result.reason}`);
            FederationRoute._send(res, 401, {statusCode: StatusCodes.UNAUTHORIZED, msg: 'invalid federation signature'});
            return false;
        }

        res.locals[PEER] = peers.peer(result.node);

        return true;
    }

    /**
     * Send a JSON answer with an HTTP status (figtree answers 200 / 204 otherwise).
     * @param {Response} res
     * @param {number} status
     * @param {unknown} body
     * @returns {DefaultHandlerReturn}
     */
    protected static _send(res: Response, status: number, body: unknown): DefaultHandlerReturn {
        res.status(status).json(body);

        return {type: HandlerResultType.handled};
    }

    /**
     * Run a handler with the verified peer, answer its result (200) or the rejection.
     * @param {Response} res
     * @param {Function} body
     * @returns {Promise<DefaultHandlerReturn>}
     */
    protected static async _run(res: Response, body: (federation: Federation, peer: Peer) => Promise<unknown>): Promise<DefaultHandlerReturn> {
        const peer = res.locals[PEER] as Peer | null | undefined;
        const federation = EngineService.getInstance().getFederation();

        if (peer === null || peer === undefined || federation === null) {
            return FederationRoute._send(res, 401, {statusCode: StatusCodes.UNAUTHORIZED, msg: 'unknown peer'});
        }

        try {
            return FederationRoute._send(res, 200, await body(federation, peer) ?? {statusCode: StatusCodes.OK});
        } catch (e) {
            const status = e instanceof FederationRejection ? e.status : 500;
            const msg = e instanceof Error ? e.message : String(e);

            Logger.getLogger().warn(`federation: ${peer.id}: ${msg}`);

            return FederationRoute._send(res, status, {statusCode: String(status), msg: msg});
        }
    }

    public getExpressRouter(): Router {
        const post = (endpoint: FederationEndpoint, description: string, body: (federation: Federation, peer: Peer, data: unknown) => Promise<unknown>): void => {
            this._post(federationPath(endpoint), FederationRoute.verify, async(req: Request, res: Response) => FederationRoute._run(res, async(f, peer) => body(f, peer, req.body as unknown)), {
                description: description,
                tags: ['federation']
            });
        };

        post(FederationEndpoint.hello, 'Peer announces itself (NodeHello), answer: the NodeHello of this node', async(f, peer, data) => f.onHello(peer, data));

        post(FederationEndpoint.heartbeat, 'Peer load / draining (NodeHeartbeat)', async(f, peer, data) => {
            f.onHeartbeat(peer, data);
            return null;
        });

        post(FederationEndpoint.step, 'Run a step for the peer (RemoteStepRequest); the result is posted back to /federation/result', async(f, peer, data) => {
            f.receiver.step(peer, data);
            return null;
        });

        post(FederationEndpoint.result, 'Result of a step that ran on the peer (RemoteStepResult)', async(f, peer, data) => ({
            statusCode: StatusCodes.OK,
            msg: await f.receiver.result(peer, data) ? 'applied' : 'ignored (late or unknown)'
        }));

        post(FederationEndpoint.cancel, 'Drop the result of a running step of the peer (RemoteCancel)', async(f, peer, data) => {
            f.onCancel(peer, data);
            return null;
        });

        return super.getExpressRouter();
    }

}