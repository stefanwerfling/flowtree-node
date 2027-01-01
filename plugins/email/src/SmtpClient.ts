// New: small SMTP client of the SendEmail entry (Node built-ins only)
import {connect as netConnect, type Socket} from 'node:net';
import {hostname} from 'node:os';
import {connect as tlsConnect, type TLSSocket} from 'node:tls';

/**
 * Encryption of the connection: tls (implicit, port 465), starttls (upgrade, port 587), none (port 25, plain).
 */
export enum SmtpSecurity {
    tls = 'tls',
    starttls = 'starttls',
    none = 'none'
}

/**
 * Connection options (the value of the credential).
 */
export type SmtpOptions = {
    host: string;
    port?: number;
    security?: SmtpSecurity;
    user?: string;
    password?: string;
    rejectUnauthorized?: boolean;
};

/**
 * Reply of the server.
 */
export type SmtpReply = {
    code: number;
    text: string;
};

/**
 * Result of a send.
 */
export type SmtpResult = {
    accepted: string[];
    rejected: string[];
    response: string;
};

/**
 * SmtpClient - one connection, one message: greeting, EHLO, STARTTLS (required when chosen: no downgrade), AUTH
 * PLAIN or LOGIN, MAIL FROM, RCPT TO per recipient (refused ones are reported, the send fails only when nobody is
 * accepted), DATA with dot stuffing, QUIT. Errors carry the SMTP code (4xx: try again later); the password never
 * appears in errors.
 */
export class SmtpClient {

    /**
     * Default ports.
     */
    public static readonly PORTS: Readonly<Record<string, number>> = {
        [SmtpSecurity.tls]: 465,
        [SmtpSecurity.starttls]: 587,
        [SmtpSecurity.none]: 25
    };

    /**
     * Max. length of a reply (bytes), against endless servers.
     */
    public static readonly MAX_REPLY = 65536;

    /**
     * Max. wait for the reply to QUIT, ms.
     */
    public static readonly QUIT_WAIT = 2000;

    /**
     * Socket.
     * @protected
     */
    protected _socket: Socket | TLSSocket | null = null;

    /**
     * Received text not yet split into lines.
     * @protected
     */
    protected _buffer: string = '';

    /**
     * Lines of the reply being read.
     * @protected
     */
    protected _lines: string[] = [];

    /**
     * Complete replies not read yet.
     * @protected
     */
    protected _replies: SmtpReply[] = [];

    /**
     * Waiting reader.
     * @protected
     */
    protected _waiter: {resolve: (reply: SmtpReply) => void; reject: (e: Error) => void;} | null = null;

    /**
     * Connection error.
     * @protected
     */
    protected _error: Error | null = null;

    /**
     * Constructor.
     * @param {SmtpOptions} _options
     * @protected
     */
    protected constructor(protected readonly _options: SmtpOptions) {
    }

    /**
     * Send one message.
     * @param {SmtpOptions} options
     * @param {string} from envelope sender
     * @param {string[]} to envelope recipients (to, cc, bcc)
     * @param {string} data the message (CRLF lines)
     * @param {AbortSignal} signal timeout / cancel
     * @returns {Promise<SmtpResult>}
     */
    public static async send(options: SmtpOptions, from: string, to: readonly string[], data: string, signal: AbortSignal): Promise<SmtpResult> {
        const client = new SmtpClient(options);
        const abort = (): void => {
            client._fail(new Error(`SMTP ${options.host}: ${signal.reason instanceof Error ? signal.reason.message : 'aborted'}`));
        };

        signal.throwIfAborted();
        signal.addEventListener('abort', abort, {once: true});

        try {
            return await client._send(from, to, data);
        } finally {
            signal.removeEventListener('abort', abort);
            client._socket?.destroy();
        }
    }

    /**
     * Dot stuffing and the end marker.
     * @param {string} data
     * @returns {string}
     */
    public static dotStuff(data: string): string {
        const text = data.replace(/\r?\n/gu, '\r\n').replace(/^\./gmu, '..');

        return `${text}${text.endsWith('\r\n') ? '' : '\r\n'}.\r\n`;
    }

    /**
     * The dialog.
     * @param {string} from
     * @param {string[]} to
     * @param {string} data
     * @returns {Promise<SmtpResult>}
     * @protected
     */
    protected async _send(from: string, to: readonly string[], data: string): Promise<SmtpResult> {
        const security = this._options.security ?? SmtpSecurity.starttls;
        const port = this._options.port ?? SmtpClient.PORTS[security];

        await this._connect(security, port);
        this._expect(await this._read(), 220, 'greeting');

        let features = await this._ehlo();

        if (security === SmtpSecurity.starttls) {
            if (!features.some((f: string): boolean => f.toUpperCase() === 'STARTTLS')) {
                throw new Error(`SMTP ${this._options.host}: the server offers no STARTTLS (choose security tls or none)`);
            }

            this._expect(await this._command('STARTTLS'), 220, 'STARTTLS');
            await this._upgrade();
            features = await this._ehlo();
        }

        if (this._options.user !== undefined && this._options.user !== '') {
            await this._auth(features);
        }

        this._expect(await this._command(`MAIL FROM:<${from}>`), 250, 'MAIL FROM');

        const accepted: string[] = [];
        const rejected: string[] = [];

        for (const rcpt of to) {
            // eslint-disable-next-line no-await-in-loop -- SMTP is a dialog: one command, one reply
            const reply = await this._command(`RCPT TO:<${rcpt}>`);

            if (reply.code === 250 || reply.code === 251) {
                accepted.push(rcpt);
            } else {
                rejected.push(rcpt);
            }
        }

        if (accepted.length === 0) {
            await this._quit();
            throw Object.assign(new Error(`SMTP ${this._options.host}: no recipient accepted (${rejected.join(', ')})`), {code: 550});
        }

        this._expect(await this._command('DATA'), 354, 'DATA');
        this._write(SmtpClient.dotStuff(data));

        const done = this._expect(await this._read(), 250, 'message');

        await this._quit();

        return {accepted: accepted, rejected: rejected, response: `${done.code} ${done.text}`};
    }

    /**
     * Open the socket.
     * @param {SmtpSecurity} security
     * @param {number} port
     * @returns {Promise<void>}
     * @protected
     */
    protected async _connect(security: SmtpSecurity, port: number): Promise<void> {
        await new Promise<void>((resolve, reject): void => {
            const onError = (e: Error): void => {
                reject(new Error(`SMTP ${this._options.host}:${port}: ${e.message}`));
            };
            const socket = security === SmtpSecurity.tls ?
                tlsConnect({host: this._options.host, port: port, servername: this._options.host, rejectUnauthorized: this._options.rejectUnauthorized !== false}, (): void => {
                    resolve();
                }) :
                netConnect({host: this._options.host, port: port}, (): void => {
                    resolve();
                });

            socket.once('error', onError);
            this._attach(socket);
        });
    }

    /**
     * Upgrade to TLS after STARTTLS.
     * @returns {Promise<void>}
     * @protected
     */
    protected async _upgrade(): Promise<void> {
        const plain = this._socket as Socket;

        plain.removeAllListeners('data');

        await new Promise<void>((resolve, reject): void => {
            const secure = tlsConnect({socket: plain, servername: this._options.host, rejectUnauthorized: this._options.rejectUnauthorized !== false}, (): void => {
                resolve();
            });

            secure.once('error', (e: Error): void => {
                reject(new Error(`SMTP ${this._options.host}: TLS: ${e.message}`));
            });
            this._attach(secure);
        });
    }

    /**
     * Listen on a socket.
     * @param {Socket|TLSSocket} socket
     * @protected
     */
    protected _attach(socket: Socket | TLSSocket): void {
        this._socket = socket;
        socket.setEncoding('utf8');
        socket.on('data', (chunk: string): void => {
            this._receive(chunk);
        });
        socket.on('error', (e: Error): void => {
            this._fail(new Error(`SMTP ${this._options.host}: ${e.message}`));
        });
        socket.on('close', (): void => {
            this._fail(new Error(`SMTP ${this._options.host}: connection closed`));
        });
    }

    /**
     * Split received text into replies.
     * @param {string} chunk
     * @protected
     */
    protected _receive(chunk: string): void {
        this._buffer += chunk;

        if (this._buffer.length > SmtpClient.MAX_REPLY) {
            this._fail(new Error(`SMTP ${this._options.host}: reply too long`));
            return;
        }

        let end = this._buffer.indexOf('\n');

        while (end >= 0) {
            const line = this._buffer.slice(0, end).replace(/\r$/u, '');

            this._buffer = this._buffer.slice(end + 1);
            this._lines.push(line);

            // "250-..." goes on, "250 ..." (or only the code) ends the reply
            if (!/^\d{3}-/u.test(line)) {
                const reply: SmtpReply = {code: Number(line.slice(0, 3)) || 0, text: this._lines.map((l: string): string => l.slice(4)).join('\n')};

                this._lines = [];

                if (this._waiter === null) {
                    this._replies.push(reply);
                } else {
                    const waiter = this._waiter;

                    this._waiter = null;
                    waiter.resolve(reply);
                }
            }

            end = this._buffer.indexOf('\n');
        }
    }

    /**
     * Stop with an error (the first one wins).
     * @param {Error} error
     * @protected
     */
    protected _fail(error: Error): void {
        if (this._error === null) {
            this._error = error;
        }

        if (this._waiter !== null) {
            const waiter = this._waiter;

            this._waiter = null;
            waiter.reject(this._error);
        }

        this._socket?.destroy();
    }

    /**
     * Next reply.
     * @returns {Promise<SmtpReply>}
     * @protected
     */
    protected async _read(): Promise<SmtpReply> {
        const next = this._replies.shift();

        if (next !== undefined) {
            return next;
        }

        if (this._error !== null) {
            throw this._error;
        }

        return new Promise<SmtpReply>((resolve, reject): void => {
            this._waiter = {resolve: resolve, reject: reject};
        });
    }

    /**
     * Write raw text.
     * @param {string} text
     * @protected
     */
    protected _write(text: string): void {
        if (this._error !== null) {
            throw this._error;
        }

        this._socket?.write(text);
    }

    /**
     * Send a command, read the reply.
     * @param {string} line
     * @returns {Promise<SmtpReply>}
     * @protected
     */
    protected async _command(line: string): Promise<SmtpReply> {
        this._write(`${line}\r\n`);

        return this._read();
    }

    /**
     * Check the code of a reply (throws with the code: 4xx is temporary).
     * @param {SmtpReply} reply
     * @param {number} code
     * @param {string} step
     * @returns {SmtpReply}
     * @protected
     */
    protected _expect(reply: SmtpReply, code: number, step: string): SmtpReply {
        if (reply.code !== code) {
            throw Object.assign(new Error(`SMTP ${this._options.host}: ${step} answered ${reply.code} ${reply.text.replace(/\s+/gu, ' ').trim()}`), {code: reply.code});
        }

        return reply;
    }

    /**
     * EHLO, the features of the server.
     * @returns {Promise<string[]>}
     * @protected
     */
    protected async _ehlo(): Promise<string[]> {
        const name = /^[\w.-]+$/u.test(hostname()) ? hostname() : 'localhost';
        const reply = this._expect(await this._command(`EHLO ${name}`), 250, 'EHLO');

        return reply.text.split('\n').slice(1).map((l: string): string => l.trim());
    }

    /**
     * Log in with PLAIN (preferred) or LOGIN.
     * @param {string[]} features
     * @returns {Promise<void>}
     * @protected
     */
    protected async _auth(features: string[]): Promise<void> {
        const auth = features.find((f: string): boolean => /^AUTH[ =]/iu.test(f));
        const methods = (auth ?? '').slice(5).toUpperCase().split(/\s+/u);
        const user = this._options.user ?? '';
        const password = this._options.password ?? '';
        const b64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64');

        if (methods.includes('PLAIN')) {
            this._expect(await this._command(`AUTH PLAIN ${b64(`\u0000${user}\u0000${password}`)}`), 235, 'login');
            return;
        }

        if (methods.includes('LOGIN')) {
            this._expect(await this._command('AUTH LOGIN'), 334, 'login');
            this._expect(await this._command(b64(user)), 334, 'login');
            this._expect(await this._command(b64(password)), 235, 'login');
            return;
        }

        throw new Error(`SMTP ${this._options.host}: the server offers no login with PLAIN or LOGIN${auth === undefined ? ' (is STARTTLS needed?)' : ''}`);
    }

    /**
     * Say goodbye (errors ignored: the message is sent).
     * @returns {Promise<void>}
     * @protected
     */
    protected async _quit(): Promise<void> {
        try {
            this._socket?.removeAllListeners('close');
            this._write('QUIT\r\n');
            // some servers close without a reply: do not wait for the timeout
            await Promise.race([this._read(), new Promise<void>((resolve): void => {
                setTimeout(resolve, SmtpClient.QUIT_WAIT).unref();
            })]);
        } catch {
            // the server may close at once
        }
    }

}