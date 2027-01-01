// New: e-mail addresses of the SendEmail entry

/**
 * A parsed address.
 */
export type Address = {
    name: string;
    email: string;
};

/**
 * MailAddress - parses `a@b.de`, `Name <a@b.de>` and lists of them (comma or semicolon separated), refuses line
 * breaks and brackets where they do not belong (no header injection) and formats addresses for a header (names
 * with other than printable ASCII as RFC 2047 encoded word).
 */
export class MailAddress {

    /**
     * Plain e-mail address (simple, no quoted local parts).
     */
    public static readonly EMAIL = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:".]+$/u;

    /**
     * Max. addresses of one field.
     */
    public static readonly MAX = 100;

    /**
     * Parse one address (throws).
     * @param {string} text
     * @returns {Address}
     */
    public static parse(text: string): Address {
        const value = text.trim();

        if (/[\r\n]/u.test(value)) {
            throw new Error(`address "${value.replace(/[\r\n]+/gu, ' ')}" contains a line break`);
        }

        const named = /^(.*?)\s*<([^<>]+)>$/u.exec(value);
        const email = (named === null ? value : named[2]).trim();
        const name = named === null ? '' : named[1].trim().replace(/^"(.*)"$/u, '$1');

        if (!MailAddress.EMAIL.test(email)) {
            throw new Error(`"${value}" is no e-mail address`);
        }

        return {name: name, email: email};
    }

    /**
     * Parse a list (empty parts ignored).
     * @param {string|string[]|undefined} value
     * @returns {Address[]}
     */
    public static list(value: string | readonly string[] | undefined): Address[] {
        if (value === undefined) {
            return [];
        }

        const parts = (typeof value === 'string' ? [value] : value).flatMap((v: string): string[] => MailAddress.split(v));
        const list = parts.filter((p: string): boolean => p.trim() !== '').map((p: string): Address => MailAddress.parse(p));

        if (list.length > MailAddress.MAX) {
            throw new Error(`${list.length} addresses, at most ${MailAddress.MAX}`);
        }

        return list;
    }

    /**
     * Split at commas / semicolons outside of quotes and angle brackets.
     * @param {string} text
     * @returns {string[]}
     */
    public static split(text: string): string[] {
        const parts: string[] = [];
        let part = '';
        let quoted = false;
        let angle = false;

        for (const ch of text) {
            if (ch === '"' && !angle) {
                quoted = !quoted;
            } else if (ch === '<' && !quoted) {
                angle = true;
            } else if (ch === '>' && !quoted) {
                angle = false;
            } else if ((ch === ',' || ch === ';') && !quoted && !angle) {
                parts.push(part);
                part = '';
                continue;
            }

            part += ch;
        }

        parts.push(part);

        return parts;
    }

    /**
     * Address for a header.
     * @param {Address} address
     * @returns {string}
     */
    public static format(address: Address): string {
        if (address.name === '') {
            return address.email;
        }

        const name = /^[\x20-\x7e]*$/u.test(address.name) ? `"${address.name.replace(/["\\]/gu, '\\$&')}"` : MailAddress.encodeWord(address.name);

        return `${name} <${address.email}>`;
    }

    /**
     * RFC 2047 encoded word (UTF-8, base64), split so no word is longer than 75 characters.
     * @param {string} text
     * @returns {string}
     */
    public static encodeWord(text: string): string {
        const words: string[] = [];
        let chunk = '';

        // whole characters per word (no split inside a UTF-8 sequence)
        for (const ch of text) {
            if (Buffer.byteLength(chunk + ch, 'utf8') > 45) {
                words.push(chunk);
                chunk = '';
            }

            chunk += ch;
        }

        words.push(chunk);

        return words.map((w: string): string => `=?UTF-8?B?${Buffer.from(w, 'utf8').toString('base64')}?=`).join('\r\n ');
    }

}