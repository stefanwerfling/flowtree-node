import {request as httpRequest, type IncomingMessage} from 'node:http';
import {request as httpsRequest} from 'node:https';
import {FederationSigner} from './FederationSigner.js';
import {type FederationEndpoint, federationPath, type FederationTransport} from './FederationTransport.js';
import type {Peer} from './Peer.js';

/**
 * HttpFederationTransport - signed JSON POSTs to the peer URL (node:http / node:https, TLS verified unless the peer
 * is marked tlsInsecure).
 */
export class HttpFederationTransport implements FederationTransport {

    protected _self: string;

    protected _timeoutMs: number;

    protected _maxResponse: number;

    /**
     * Constructor.
     * @param {string} self id of this node (sender)
     * @param {number} timeoutMs per request
     * @param {number} maxResponse max answer size in bytes
     */
    public constructor(self: string, timeoutMs: number = 10_000, maxResponse: number = 1_048_576) {
        this._self = self;
        this._timeoutMs = timeoutMs;
        this._maxResponse = maxResponse;
    }

    public async send(peer: Peer, endpoint: FederationEndpoint, body: unknown): Promise<unknown> {
        if (!peer.enabled) {
            throw new Error(`peer "${peer.id}" is disabled`);
        }

        if (peer.keyOut === null) {
            throw new Error(`peer "${peer.id}" has no outgoing key`);
        }

        const url = new URL(federationPath(endpoint), `${peer.url}/`);
        const text = JSON.stringify(body);
        const path = url.pathname;
        const headers = FederationSigner.sign(peer.keyOut, this._self, peer.id, 'POST', path, text);
        const secure = url.protocol === 'https:';

        if (!secure && url.protocol !== 'http:') {
            throw new Error(`peer "${peer.id}": unsupported URL ${peer.url}`);
        }

        return new Promise<unknown>((resolve, reject) => {
            const req = (secure ? httpsRequest : httpRequest)(url, {
                method: 'POST',
                headers: {
                    ...headers,
                    'content-type': 'application/json',
                    'content-length': Buffer.byteLength(text)
                },
                timeout: this._timeoutMs,
                ...secure ? {rejectUnauthorized: !peer.tlsInsecure} : {}
            }, (res: IncomingMessage) => {
                const chunks: Buffer[] = [];
                let size = 0;

                res.on('data', (chunk: Buffer) => {
                    size += chunk.length;

                    if (size > this._maxResponse) {
                        req.destroy(new Error(`peer "${peer.id}": answer larger than ${this._maxResponse} bytes`));
                        return;
                    }

                    chunks.push(chunk);
                });

                res.on('end', () => {
                    const status = res.statusCode ?? 0;
                    const raw = Buffer.concat(chunks).toString('utf8');
                    let data: unknown;

                    try {
                        data = raw === '' ? null : JSON.parse(raw) as unknown;
                    } catch {
                        data = raw;
                    }

                    if (status < 200 || status >= 300) {
                        const msg = (data as {msg?: unknown;} | null)?.msg;

                        reject(new Error(`peer "${peer.id}" ${endpoint}: HTTP ${status}${typeof msg === 'string' ? ` ${msg}` : ''}`));
                        return;
                    }

                    resolve(data);
                });

                res.on('error', reject);
            });

            req.on('timeout', () => req.destroy(new Error(`peer "${peer.id}" ${endpoint}: timeout after ${this._timeoutMs} ms`)));
            req.on('error', reject);
            req.end(text);
        });
    }

}