import {describe, expect, it} from 'vitest';
import {VaultCrypto} from '../../src/Engine/VaultCrypto.js';

describe('VaultCrypto', () => {
    const crypto = VaultCrypto.fromSecret('a long test passphrase');

    it('round-trips JSON values with a fresh IV each time', () => {
        const value = {user: 'mail', password: 'p€ss 😀', port: 587};
        const a = crypto.encrypt('smtp-1', value);
        const b = crypto.encrypt('smtp-1', value);

        expect(a).toMatch(/^v1:[^:]+:[^:]+:[^:]+$/u);
        expect(a).not.toBe(b);
        expect(a).not.toContain('p€ss');
        expect(crypto.decrypt('smtp-1', a)).toEqual(value);
    });

    it('rejects another credential id, another key and manipulated data', () => {
        const enc = crypto.encrypt('k1', 'secret');

        expect(() => crypto.decrypt('k2', enc)).toThrow();
        expect(() => VaultCrypto.fromSecret('other passphrase').decrypt('k1', enc)).toThrow();

        const parts = enc.split(':');
        const data = Buffer.from(parts[3], 'base64');

        data[0] = data[0] === 0 ? 1 : 0;
        parts[3] = data.toString('base64');
        expect(() => crypto.decrypt('k1', parts.join(':'))).toThrow();
        expect(() => crypto.decrypt('k1', 'v2:a:b:c')).toThrow('unknown vault format');
    });

    it('accepts raw keys as hex and base64, refuses empty keys', () => {
        const key = Buffer.alloc(32, 7);
        const hex = VaultCrypto.fromSecret(key.toString('hex'));
        const b64 = VaultCrypto.fromSecret(key.toString('base64'));

        expect(b64.decrypt('x', hex.encrypt('x', 1))).toBe(1);
        expect(() => VaultCrypto.fromSecret('')).toThrow('vault key is empty');
        expect(() => new VaultCrypto(Buffer.alloc(16))).toThrow('32 bytes');
    });
});