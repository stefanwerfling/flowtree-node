import {connect} from 'node:net';
import {
    EntryHandlerRegistry,
    MemoryCredentialProvider,
    ProcessStatus,
    registerBasicHandlers,
    type WorkflowDefinition,
    WorkflowRuntime
} from '@stefanwerfling/flowtree';
import {describe, expect, it} from 'vitest';
import SqlPlugin, {SqlStatement} from '../src/index.js';

/**
 * Test database: the MariaDB of the integration tests (scripts/test-integration.sh), never 3306.
 */
const DB = {host: '127.0.0.1', port: Number(process.env.FT_SQL_TEST_PORT ?? 3392), user: 'root', password: process.env.FT_SQL_TEST_PASSWORD ?? 'flowtree'};

const reachable = await new Promise<boolean>((resolve) => {
    const socket = connect(DB.port, DB.host, () => {
        socket.destroy();
        resolve(true);
    });

    socket.on('error', () => resolve(false));
    socket.setTimeout(1000, () => {
        socket.destroy();
        resolve(false);
    });
});

const prepare = (query: string, params: Record<string, unknown>): {sql: string; values: unknown[];} => SqlStatement.prepare(SqlStatement.parse(query), {params: params});

describe('SqlStatement', () => {
    it('binds placeholders, lists for IN, objects as JSON', () => {
        expect(prepare('SELECT * FROM t WHERE id = {{params.id}} AND s IN ({{params.list}}) AND j = {{params.o}} AND x = {{params.none}};', {id: 7, list: ['a', 'b'], o: {k: 1}}))
        .toEqual({sql: 'SELECT * FROM t WHERE id = ? AND s IN (?, ?) AND j = ? AND x = ?', values: [7, 'a', 'b', '{"k":1}', null]});
        expect(prepare('SELECT 1 WHERE a IN ({{params.empty}})', {empty: []})).toEqual({sql: 'SELECT 1 WHERE a IN (NULL)', values: []});
        expect(prepare('SELECT \'{a}; it\'\'s\' -- ok ; \nFROM dual', {}).sql).toBe('SELECT \'{a}; it\'\'s\' -- ok ; \nFROM dual');
    });

    it('refuses values that would not be bound', () => {
        expect(() => SqlStatement.parse('SELECT * FROM t WHERE name LIKE \'%{{params.q}}%\'')).toThrow(/inside quotes/u);
        expect(() => SqlStatement.parse('SELECT * FROM t /* {{params.q}} */')).toThrow(/inside a comment/u);
        expect(() => SqlStatement.parse('SELECT * FROM t WHERE id = ?')).toThrow(/instead of \?/u);
        expect(() => SqlStatement.parse('DELETE FROM t; DROP TABLE t')).toThrow(/one statement/u);
        expect(() => SqlStatement.parse('SELECT \'open')).toThrow(/not closed/u);
        expect(SqlStatement.parse('SELECT 1; -- end').length).toBe(1);
    });
});

describe.skipIf(!reachable)('Sql entry (MariaDB)', () => {
    const runtime = (): WorkflowRuntime => {
        const registry = registerBasicHandlers(new EntryHandlerRegistry());

        new SqlPlugin({definition: {name: 'flowtree-plugin-sql', description: '', version: '0.1.0', author: '', url: '', main: 'dist/index.js'}, path: '.'}).registerEntries(registry);

        return new WorkflowRuntime({
            handlers: registry,
            credentials: new MemoryCredentialProvider([{id: 'db', type: 'mysql', value: DB}])
        });
    };

    const run = async(config: Record<string, unknown>, params: Record<string, unknown> = {}): Promise<{status: string; result: Record<string, unknown>; stop: string;}> => {
        const rt = runtime();
        const definition: WorkflowDefinition = {
            format: 2,
            id: 'sql',
            version: 1,
            name: 'sql',
            entries: [
                {id: 's', type: 'Start', typeVersion: 1, config: {}},
                {id: 'q', type: 'Sql', typeVersion: 1, config: config, credentials: {db: {id: 'db', type: 'mysql'}}},
                {id: 'e', type: 'End', typeVersion: 1, config: {}}
            ],
            edges: [{from: {entry: 's', port: 'action'}, to: {entry: 'q'}}, {from: {entry: 'q', port: 'action'}, to: {entry: 'e'}}]
        };

        rt.loadDefinition(definition);

        const state = await rt.run(rt.create('sql', {params: params}));

        return {status: state.status, result: state.result ?? {}, stop: JSON.stringify(state.tokens[0]?.stop ?? null)};
    };

    it('writes, reads with bound values and truncates', async() => {
        expect((await run({query: 'CREATE DATABASE IF NOT EXISTS ft_plugin_sql_test'})).status).toBe(ProcessStatus.ended);
        await run({query: 'DROP TABLE IF EXISTS ft_plugin_sql_test.orders'});
        await run({query: 'CREATE TABLE ft_plugin_sql_test.orders (id int AUTO_INCREMENT PRIMARY KEY, customer varchar(64), total decimal(10,2), created datetime)'});

        const insert = await run({query: 'INSERT INTO ft_plugin_sql_test.orders (customer, total, created) VALUES ({{params.c}}, {{params.t}}, \'2027-01-01 10:00:00\')', resultParam: 'ins'}, {c: 'Anna\'; DROP TABLE x; --', t: 19.5});

        expect(insert.result.ins).toMatchObject({affectedRows: 1, insertId: 1, rows: []});

        for (let i = 0; i < 4; i++) {
            // eslint-disable-next-line no-await-in-loop -- rows one after another
            await run({query: 'INSERT INTO ft_plugin_sql_test.orders (customer, total) VALUES ({{params.c}}, {{params.t}})'}, {c: `c${i}`, t: i});
        }

        const read = await run({query: 'SELECT id, customer, total, created FROM ft_plugin_sql_test.orders WHERE id IN ({{params.ids}}) ORDER BY id', readOnly: true}, {ids: [1, 2]});

        expect(read.status).toBe(ProcessStatus.ended);
        expect(read.result.sql).toEqual({
            rows: [{id: 1, customer: 'Anna\'; DROP TABLE x; --', total: 19.5, created: '2027-01-01 10:00:00'}, {id: 2, customer: 'c0', total: 0, created: null}],
            count: 2,
            truncated: false,
            affectedRows: 0,
            insertId: 0
        });

        const limited = await run({query: 'SELECT id FROM ft_plugin_sql_test.orders ORDER BY id', maxRows: 3});

        expect(limited.result.sql).toMatchObject({count: 3, truncated: true});
        expect((await run({query: 'SELECT id FROM ft_plugin_sql_test.orders', maxRows: 3, failOnTruncate: true})).stop).toContain('more than 3 rows');
    });

    it('fails on SQL errors and on changes in read only mode', async() => {
        expect((await run({query: 'SELECT nope FROM ft_plugin_sql_test.orders'})).stop).toContain('Unknown column');
        expect((await run({query: 'DELETE FROM ft_plugin_sql_test.orders', readOnly: true})).stop).toMatch(/READ ONLY/iu);
        expect((await run({query: 'DROP DATABASE ft_plugin_sql_test'})).status).toBe(ProcessStatus.ended);
    });
});