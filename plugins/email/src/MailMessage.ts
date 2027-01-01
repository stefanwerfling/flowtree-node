// New: MIME message of the SendEmail entry
import {randomUUID} from 'node:crypto';
import {type Address, MailAddress} from './MailAddress.js';

/**
 * Content of a message.
 */
export type MailContent = {
    from: Address;
    to: readonly Address[];
    cc: readonly Address[];
    replyTo: readonly Address[];
    subject: string;
    text?: string;
    html?: string;
    date?: Date;
};

/**
 * MailMessage - builds the RFC 5322 message: headers (subject and names encoded when not ASCII, no Bcc header),
 * text and / or HTML in UTF-8 as base64 (multipart/alternative with both). Lines end with CRLF.
 */
export class MailMessage {

    /**
     * Build the message.
     * @param {MailContent} content
     * @returns {{id: string; data: string}} Message-ID and the message
     */
    public static build(content: MailContent): {id: string; data: string;} {
        if (/[\r\n]/u.test(content.subject)) {
            throw new Error('the subject contains a line break');
        }

        const domain = content.from.email.split('@')[1] ?? 'localhost';
        const id = `<${randomUUID()}@${domain}>`;
        const headers: string[] = [
            `From: ${MailAddress.format(content.from)}`,
            `To: ${content.to.map((a: Address): string => MailAddress.format(a)).join(',\r\n ')}`
        ];

        if (content.cc.length > 0) {
            headers.push(`Cc: ${content.cc.map((a: Address): string => MailAddress.format(a)).join(',\r\n ')}`);
        }

        if (content.replyTo.length > 0) {
            headers.push(`Reply-To: ${content.replyTo.map((a: Address): string => MailAddress.format(a)).join(', ')}`);
        }

        headers.push(
            `Subject: ${/^[\x20-\x7e]*$/u.test(content.subject) ? content.subject : MailAddress.encodeWord(content.subject)}`,
            `Date: ${(content.date ?? new Date()).toUTCString().replace('GMT', '+0000')}`,
            `Message-ID: ${id}`,
            'MIME-Version: 1.0'
        );

        const text = content.text ?? '';
        const html = content.html ?? '';
        let body: string;

        if (html !== '' && text !== '') {
            const boundary = `=_ft_${randomUUID().replace(/-/gu, '')}`;

            headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
            body = [
                `--${boundary}`,
                MailMessage._part('text/plain', text),
                `--${boundary}`,
                MailMessage._part('text/html', html),
                `--${boundary}--`,
                ''
            ].join('\r\n');
        } else {
            const part = MailMessage._part(html === '' ? 'text/plain' : 'text/html', html === '' ? text : html).split('\r\n\r\n');

            headers.push(part[0]);
            body = part.slice(1).join('\r\n\r\n');
        }

        return {id: id, data: `${headers.join('\r\n')}\r\n\r\n${body}`};
    }

    /**
     * A part: headers, empty line, base64 in lines of 76.
     * @param {string} type
     * @param {string} content
     * @returns {string}
     * @protected
     */
    protected static _part(type: string, content: string): string {
        const base64 = Buffer.from(content.replace(/\r?\n/gu, '\r\n'), 'utf8').toString('base64');
        const lines = base64.match(/.{1,76}/gu) ?? [''];

        return `Content-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${lines.join('\r\n')}`;
    }

}