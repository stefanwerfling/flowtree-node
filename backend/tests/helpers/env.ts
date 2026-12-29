import {randomUUID} from 'node:crypto';
import {DBHelper, RedisClient} from '@stefanwerfling/figtree';
import {createConnection} from 'mysql2/promise';
import {FlowtreeNodeDBLoader} from '../../src/Db/FlowtreeNodeDBLoader.js';

/**
 * Integration tests run only with both URLs (scripts/test-integration.sh sets them).
 */
export const MARIADB_URL = process.env.FLOWTREE_TEST_MARIADB_URL ?? '';

export const REDIS_URL = process.env.FLOWTREE_TEST_REDIS_URL ?? '';

export const SKIP_INTEGRATION = MARIADB_URL === '' || REDIS_URL === '';

/**
 * Unique Redis namespace per test file / run.
 * @param {string} label
 * @returns {string}
 */
export const testNamespace = (label: string): string => `ftn-test-${label}-${randomUUID().slice(0, 8)}`;

/**
 * Fresh database with the flowtree-node migrations (drops it first).
 */
export const setupDatabase = async(): Promise<void> => {
    const url = new URL(MARIADB_URL);
    const database = url.pathname.replace(/^\//u, '');
    const options = {host: url.hostname, port: Number(url.port), user: decodeURIComponent(url.username), password: decodeURIComponent(url.password)};
    const conn = await createConnection(options);

    await conn.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await conn.query(`CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.end();

    await DBHelper.init({
        type: 'mysql',
        host: options.host,
        port: options.port,
        username: options.user,
        password: options.password,
        database: database,
        charset: 'utf8mb4_unicode_ci',
        entities: await FlowtreeNodeDBLoader.loadEntities(),
        migrations: FlowtreeNodeDBLoader.loadMigrations(),
        migrationsRun: true,
        synchronize: false
    });
};

/**
 * Connected Redis client.
 * @returns {Promise<RedisClient>}
 */
export const connectRedis = async(): Promise<RedisClient> => {
    const client = new RedisClient({url: REDIS_URL});

    await client.connect();

    return client;
};

/**
 * Wait until a condition holds.
 * @param {Function} check
 * @param {number} timeoutMs
 */
export const waitFor = async(check: () => Promise<boolean>, timeoutMs: number = 10_000): Promise<void> => {
    const end = Date.now() + timeoutMs;

    while (Date.now() < end) {
        // eslint-disable-next-line no-await-in-loop -- polling
        if (await check()) {
            return;
        }

        // eslint-disable-next-line no-await-in-loop -- polling
        await new Promise((r) => {
            setTimeout(r, 50);
        });
    }

    throw new Error('waitFor: timeout');
};