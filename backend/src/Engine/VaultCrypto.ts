import {createCipheriv, createDecipheriv, randomBytes, scryptSync} from 'node:crypto';

/**
 * AES-256-GCM for vault values. Format `v1:<iv>:<tag>:<ciphertext>` (base64), the credential id is the additional
 * authenticated data (a value can not be moved to another credential).
 */
export class VaultCrypto {

    protected _key: Buffer;

    /**
     * Key from config: 32 bytes as hex (64 chars) or base64, otherwise a passphrase (scrypt with a fixed salt).
     * @param {string} secret
     * @returns {VaultCrypto}
     * @throws {Error} empty secret
     */
    public static fromSecret(secret: string): VaultCrypto {
        if (secret.length === 0) {
            throw new Error('vault key is empty (config flowtree.vault_key / env FLOWTREE_VAULT_KEY)');
        }

        if (/^[0-9a-f]{64}$/iu.test(secret)) {
            return new VaultCrypto(Buffer.from(secret, 'hex'));
        }

        const b64 = Buffer.from(secret, 'base64');

        if (b64.length === 32 && /^[A-Za-z0-9+/]+={0,2}$/u.test(secret)) {
            return new VaultCrypto(b64);
        }

        return new VaultCrypto(scryptSync(secret, 'flowtree-node-vault', 32));
    }

    /**
     * Constructor.
     * @param {Buffer} key 32 bytes
     */
    public constructor(key: Buffer) {
        if (key.length !== 32) {
            throw new Error('vault key must be 32 bytes');
        }

        this._key = key;
    }

    /**
     * Encrypt a JSON value.
     * @param {string} id credential id (AAD)
     * @param {unknown} value
     * @returns {string}
     */
    public encrypt(id: string, value: unknown): string {
        const iv = randomBytes(12);
        const cipher = createCipheriv('aes-256-gcm', this._key, iv);

        cipher.setAAD(Buffer.from(id, 'utf8'));

        const data = Buffer.concat([cipher.update(JSON.stringify(value ?? null), 'utf8'), cipher.final()]);

        return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${data.toString('base64')}`;
    }

    /**
     * Decrypt.
     * @param {string} id
     * @param {string} encoded
     * @returns {unknown}
     * @throws {Error} wrong key, manipulated data, other credential
     */
    public decrypt(id: string, encoded: string): unknown {
        const [version, iv, tag, data] = encoded.split(':');

        if (version !== 'v1' || iv === undefined || tag === undefined || data === undefined) {
            throw new Error(`credential "${id}": unknown vault format`);
        }

        const decipher = createDecipheriv('aes-256-gcm', this._key, Buffer.from(iv, 'base64'));

        decipher.setAAD(Buffer.from(id, 'utf8'));
        decipher.setAuthTag(Buffer.from(tag, 'base64'));

        const plain = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');

        return JSON.parse(plain) as unknown;
    }

}