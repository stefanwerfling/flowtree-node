import {randomBytes, scrypt, timingSafeEqual} from 'node:crypto';

const N = 16384;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;

/**
 * Password hashes with node:crypto scrypt: `scrypt$N$r$p$<salt>$<hash>` (base64).
 */
export class PasswordHash {

    /**
     * Hash a password.
     * @param {string} password
     * @returns {Promise<string>}
     */
    public static async hash(password: string): Promise<string> {
        const salt = randomBytes(16);
        const key = await PasswordHash._derive(password, salt, N, R, P);

        return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
    }

    /**
     * Check a password (constant time).
     * @param {string} password
     * @param {string} stored
     * @returns {Promise<boolean>}
     */
    public static async verify(password: string, stored: string): Promise<boolean> {
        const [scheme, n, r, p, salt, hash] = stored.split('$');

        if (scheme !== 'scrypt' || salt === undefined || hash === undefined) {
            return false;
        }

        const expected = Buffer.from(hash, 'base64');
        const key = await PasswordHash._derive(password, Buffer.from(salt, 'base64'), Number(n), Number(r), Number(p));

        return key.length === expected.length && timingSafeEqual(key, expected);
    }

    /**
     * scrypt key derivation.
     * @param {string} password
     * @param {Buffer} salt
     * @param {number} n
     * @param {number} r
     * @param {number} p
     * @returns {Promise<Buffer>}
     */
    protected static async _derive(password: string, salt: Buffer, n: number, r: number, p: number): Promise<Buffer> {
        return new Promise<Buffer>((resolve: (b: Buffer) => void, reject: (e: Error) => void): void => {
            scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, {N: n, r: r, p: p, maxmem: 64 * 1024 * 1024}, (err: Error | null, key: Buffer): void => {
                if (err === null) {
                    resolve(key);
                } else {
                    reject(err);
                }
            });
        });
    }

}