import {type AddressInfo, createServer, type Server, type Socket} from 'node:net';
import {
    EntryHandlerRegistry,
    MemoryCredentialProvider,
    ProcessStatus,
    registerBasicHandlers,
    type WorkflowDefinition,
    WorkflowRuntime
} from '@stefanwerfling/flowtree';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import EmailPlugin, {MailAddress, SmtpClient} from '../src/index.js';

/**
 * What the fake server saw in one session.
 */
type Session = {commands: string[]; data: string;};

let server: Server;
let port = 0;
const sessions: Session[] = [];

/**
 * Fake SMTP server: no TLS, AUTH PLAIN, refuses recipients at "nobody.test", answers 451 to MAIL FROM <busy@...>.
 */
beforeAll(async() => {
    server = createServer((socket: Socket) => {
        const session: Session = {commands: [], data: ''};
        let buffer = '';
        let inData = false;

        sessions.push(session);
        socket.setEncoding('utf8');
        socket.write('220 fake ESMTP\r\n');
        socket.on('data', (chunk: string) => {
            buffer += chunk;

            let end = buffer.indexOf('\r\n');

            while (end >= 0) {
                const line = buffer.slice(0, end);

                buffer = buffer.slice(end + 2);

                if (inData) {
                    if (line === '.') {
                        inData = false;
                        socket.write('250 2.0.0 queued as 42\r\n');
                    } else {
                        session.data += `${line}\r\n`;
                    }
                } else {
                    session.commands.push(line);

                    if (line.startsWith('EHLO')) {
                        socket.write('250-fake\r\n250-SIZE 10000000\r\n250 AUTH PLAIN LOGIN\r\n');
                    } else if (line.startsWith('AUTH PLAIN')) {
                        const [, user, password] = Buffer.from(line.slice(11), 'base64').toString('utf8').split('\u0000');

                        socket.write(user === 'shop' && password === 'p4ss' ? '235 ok\r\n' : '535 bad login\r\n');
                    } else if (line.startsWith('MAIL FROM:<busy@')) {
                        socket.write('451 try later\r\n');
                    } else if (line.startsWith('MAIL FROM')) {
                        socket.write('250 ok\r\n');
                    } else if (line.startsWith('RCPT TO')) {
                        socket.write(line.includes('@nobody.test') ? '550 no such user\r\n' : '250 ok\r\n');
                    } else if (line === 'DATA') {
                        inData = true;
                        socket.write('354 go on\r\n');
                    } else if (line === 'QUIT') {
                        socket.end('221 bye\r\n');
                    } else {
                        socket.write('502 unknown\r\n');
                    }
                }

                end = buffer.indexOf('\r\n');
            }
        });
        socket.on('error', () => undefined);
    });
    await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve());
    });
    port = (server.address() as AddressInfo).port;
});

afterAll(async() => {
    await new Promise<void>((resolve) => {
        server.close(() => resolve());
    });
});

const runtime = (password: string = 'p4ss'): WorkflowRuntime => {
    const registry = registerBasicHandlers(new EntryHandlerRegistry());

    new EmailPlugin({definition: {name: 'flowtree-plugin-email', description: '', version: '0.1.0', author: '', url: '', main: 'dist/index.js'}, path: '.'}).registerEntries(registry);

    return new WorkflowRuntime({
        handlers: registry,
        credentials: new MemoryCredentialProvider([{
            id: 'mail',
            type: 'smtp',
            value: {host: '127.0.0.1', port: port, security: 'none', user: 'shop', password: password, from: 'Shop <shop@example.com>'}
        }])
    });
};

const definition = (config: Record<string, unknown>): WorkflowDefinition => ({
    format: 2,
    id: 'mail',
    version: 1,
    name: 'mail',
    entries: [
        {id: 's', type: 'Start', typeVersion: 1, config: {}},
        {id: 'm', type: 'SendEmail', typeVersion: 1, config: config, credentials: {smtp: {id: 'mail', type: 'smtp'}}},
        {id: 'e', type: 'End', typeVersion: 1, config: {}}
    ],
    edges: [
        {from: {entry: 's', port: 'action'}, to: {entry: 'm'}},
        {from: {entry: 'm', port: 'action'}, to: {entry: 'e'}}
    ]
});

/**
 * Decoded base64 parts of a message.
 * @param {string} data
 * @returns {string[]}
 */
const parts = (data: string): string[] => [...data.matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+?)(?:\r\n--|\r\n$)/gu)]
.map((m: RegExpMatchArray): string => Buffer.from(m[1].replace(/\r\n/gu, ''), 'base64').toString('utf8'));

describe('MailAddress', () => {
    it('parses lists and refuses header injection', () => {
        expect(MailAddress.list('a@b.de, "Müller, Hans" <hans@example.com>; ')).toEqual([{name: '', email: 'a@b.de'}, {name: 'Müller, Hans', email: 'hans@example.com'}]);
        expect(MailAddress.list('a@b.de; Hans <hans@example.com>')).toEqual([{name: '', email: 'a@b.de'}, {name: 'Hans', email: 'hans@example.com'}]);
        expect(() => MailAddress.parse('a@b.de\r\nBcc: x@y.de')).toThrow(/line break/u);
        expect(() => MailAddress.parse('no address')).toThrow(/no e-mail address/u);
        expect(MailAddress.format({name: 'Jürgen', email: 'j@x.de'})).toBe(`=?UTF-8?B?${Buffer.from('Jürgen').toString('base64')}?= <j@x.de>`);
    });

    it('dot stuffs the data', () => {
        expect(SmtpClient.dotStuff('a\n.b\r\n..c')).toBe('a\r\n..b\r\n...c\r\n.\r\n');
    });
});

describe('SendEmail entry', () => {
    it('sends text and HTML with templates, bcc only in the envelope', async() => {
        const rt = runtime();

        rt.loadDefinition(definition({
            to: '{{params.customer.email}}, lost@nobody.test',
            bcc: 'archive@example.com',
            subject: 'Bestellung {{params.order}} – danke',
            text: 'Hallo {{params.customer.name}},\n.Punkt am Anfang',
            html: '<p>Hallo <b>{{params.customer.name}}</b></p>'
        }));

        const state = await rt.run(rt.create('mail', {params: {order: 4711, customer: {email: 'anna@example.com', name: 'Anna <& Co>'}}}));

        expect(state.status).toBe(ProcessStatus.ended);

        const result = (state.result as {email: {messageId: string; accepted: string[]; rejected: string[];};}).email;

        expect(result.accepted).toEqual(['anna@example.com', 'archive@example.com']);
        expect(result.rejected).toEqual(['lost@nobody.test']);
        expect(result.messageId).toMatch(/^<[\w-]+@example\.com>$/u);

        const session = sessions.at(-1) as Session;

        expect(session.commands.filter((c: string): boolean => !c.startsWith('EHLO'))).toEqual([
            `AUTH PLAIN ${Buffer.from('\u0000shop\u0000p4ss').toString('base64')}`,
            'MAIL FROM:<shop@example.com>',
            'RCPT TO:<anna@example.com>',
            'RCPT TO:<lost@nobody.test>',
            'RCPT TO:<archive@example.com>',
            'DATA',
            'QUIT'
        ]);
        expect(session.data).toContain('From: "Shop" <shop@example.com>');
        expect(session.data).toContain('To: anna@example.com,\r\n lost@nobody.test');
        expect(session.data).not.toContain('archive@example.com');
        expect(session.data).toContain(`Subject: ${MailAddress.encodeWord('Bestellung 4711 – danke')}`);
        expect(session.data).toContain('multipart/alternative');
        expect(parts(session.data)).toEqual(['Hallo Anna <& Co>,\r\n.Punkt am Anfang', '<p>Hallo <b>Anna &lt;&amp; Co&gt;</b></p>']);
    });

    it('fails on a bad login, a temporary error and when nobody is accepted', async() => {
        const bad = runtime('wrong');

        bad.loadDefinition(definition({to: 'a@example.com', subject: 'x', text: 'y'}));

        const login = await bad.run(bad.create('mail'));

        expect(login.status).toBe(ProcessStatus.failed);
        expect(JSON.stringify(login.tokens[0]?.stop)).toContain('login answered 535');
        expect(JSON.stringify(login.tokens[0]?.stop)).not.toContain('wrong');

        const rt = runtime();

        rt.loadDefinition(definition({to: 'a@example.com', from: 'busy@example.com', subject: 'x', text: 'y'}));
        expect(JSON.stringify((await rt.run(rt.create('mail'))).tokens[0]?.stop)).toContain('MAIL FROM answered 451');

        rt.loadDefinition(definition({to: 'x@nobody.test', subject: 'x', text: 'y'}));
        expect(JSON.stringify((await rt.run(rt.create('mail'))).tokens[0]?.stop)).toContain('no recipient accepted');
    });

    it('checks fixed addresses at compile time', () => {
        const rt = runtime();

        expect(() => {
            rt.loadDefinition(definition({to: 'not-an-address', subject: '', text: 'y'}));
        }).toThrow(/subject: enter a subject; to: "not-an-address" is no e-mail address/u);
    });
});