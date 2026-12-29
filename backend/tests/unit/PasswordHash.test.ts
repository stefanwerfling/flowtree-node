import {describe, expect, it} from 'vitest';
import {PasswordHash} from '../../src/Auth/PasswordHash.js';

describe('PasswordHash', () => {
    it('hashes with a salt and verifies', async() => {
        const a = await PasswordHash.hash('correct horse');
        const b = await PasswordHash.hash('correct horse');

        expect(a).toMatch(/^scrypt\$16384\$8\$1\$/u);
        expect(a).not.toBe(b);
        expect(await PasswordHash.verify('correct horse', a)).toBe(true);
        expect(await PasswordHash.verify('wrong horse', a)).toBe(false);
    });

    it('normalizes unicode and rejects foreign formats', async() => {
        const hash = await PasswordHash.hash('café');

        expect(await PasswordHash.verify('café', hash)).toBe(true);
        expect(await PasswordHash.verify('x', '$2b$10$abc')).toBe(false);
        expect(await PasswordHash.verify('x', '')).toBe(false);
    });
});