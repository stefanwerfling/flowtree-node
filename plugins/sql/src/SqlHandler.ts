// New: entry Sql of the plugin flowtree-plugin-sql (E4 of flowtree docs/entries-roadmap.md)
import {
    type ConfigFieldHint,
    ConfigWidget,
    type EntryHandler,
    ParamPath,
    type Params,
    type ParamSpec,
    ParamSpecs,
    ParamType,
    type PortDefinition,
    Ports,
    type RunContext,
    Step,
    type StepResult,
    type TemplateScope
} from '@stefanwerfling/flowtree';
import mysql, {type Connection, type ExecuteValues} from 'mysql2';
import {type ExtractSchemaResultType, Vts} from 'vts';
import {type PreparedSql, SqlStatement} from './SqlStatement.js';

export const SchemaSqlConfig = Vts.object({
    query: Vts.string({description: 'One SQL statement; values as placeholders like {{params.order.id}} (always bound, lists for IN)'}),
    readOnly: Vts.optional(Vts.boolean({description: 'Run in a read only transaction (changes fail), default false'})),
    resultParam: Vts.optional(Vts.string({description: 'Param path for {rows, count, truncated, affectedRows, insertId}, default sql'})),
    maxRows: Vts.optional(Vts.number({description: 'Max. rows kept, default 1000 (at most 100000); more: truncated'})),
    failOnTruncate: Vts.optional(Vts.boolean({description: 'More rows than maxRows is an error, default false'})),
    timeoutMs: Vts.optional(Vts.number({description: 'Timeout of the query, default 30000'}))
}, {description: 'Sql config'});

export type SqlConfig = ExtractSchemaResultType<typeof SchemaSqlConfig>;

/**
 * Value of the credential slot "db" (type mysql).
 */
type MysqlCredential = {
    host: string;
    port?: number;
    user: string;
    password?: string;
    database?: string;
    ssl?: boolean;
    rejectUnauthorized?: boolean;
};

/**
 * Result of a query.
 */
export type SqlResult = {
    rows: Record<string, unknown>[];
    count: number;
    truncated: boolean;
    affectedRows: number;
    insertId: number;
};

/**
 * Sql - one statement on MariaDB / MySQL of the credential "db" (type mysql): values only as bound placeholders (see
 * SqlStatement), rows as a list (at most maxRows, the connection is closed when more arrive), affected rows and the
 * insert id of changes. One connection per run. The plugin asks to be isolated (worker threads) by default.
 */
export class SqlHandler implements EntryHandler<SqlConfig> {

    /**
     * Entry type.
     */
    public static readonly TYPE = 'Sql';

    /**
     * Limits.
     */
    public static readonly MAX_ROWS = 1000;
    public static readonly MAX_ROWS_LIMIT = 100000;

    public readonly type = SqlHandler.TYPE;
    public readonly version = 1;
    public readonly category = 'integration';
    public readonly description = 'SQL query on MariaDB / MySQL';
    public readonly configSchema = SchemaSqlConfig;
    public readonly configHints: readonly ConfigFieldHint[] = [
        {path: 'query', label: 'Query', widget: ConfigWidget.templateText},
        {path: 'readOnly', label: 'Read only'},
        {path: 'resultParam', label: 'Result to', widget: ConfigWidget.path},
        {path: 'maxRows', label: 'Max. rows'},
        {path: 'failOnTruncate', label: 'Error on more rows'},
        {path: 'timeoutMs', label: 'Timeout', widget: ConfigWidget.milliseconds}
    ];
    public readonly docs = [
        'Runs one SQL statement on the database of the credential *db* (type `mysql`):',
        '`{"host": "db.example.com", "port": 3306, "user": "shop", "password": "...", "database": "shop", "ssl": true}`.',
        '',
        'Values go in as placeholders, e.g. `SELECT * FROM orders WHERE id = {{params.order.id}}`. They are always sent',
        'as bound values, never as SQL text; a list becomes `?, ?, ?` (for `IN (...)`). A placeholder inside quotes is',
        'refused: write `LIKE CONCAT(\'%\', {{params.q}}, \'%\')`.',
        '',
        'The result (*Result to*, default `sql`) holds `rows`, `count`, `truncated`, `affectedRows` and `insertId`.',
        'At most *Max. rows* rows are kept. *Read only* runs the statement in a read only transaction.',
        '',
        '**Ports:** `action`; a failed query is an error (*On error* and *Retry* apply).'
    ].join('\n');
    public readonly credentials = [{name: 'db', type: 'mysql', required: true}];

    /**
     * Parsed queries.
     * @protected
     */
    protected _parsed: Map<string, ReturnType<typeof SqlStatement.parse>> = new Map();

    public outputs(): readonly PortDefinition[] {
        return [{name: Ports.ACTION}];
    }

    public params(config: SqlConfig, input: readonly ParamSpec[], port: string): ParamSpec[] {
        if (port !== Ports.ACTION) {
            return [...input];
        }

        const key = config.resultParam ?? 'sql';

        return ParamSpecs.set(input,
            {path: key, type: ParamType.object, description: 'Query result'},
            {path: `${key}.rows`, type: ParamType.array, description: 'Rows (objects by column name)'},
            {path: `${key}.count`, type: ParamType.number, description: 'Rows kept'},
            {path: `${key}.truncated`, type: ParamType.boolean, description: 'More rows than maxRows'},
            {path: `${key}.affectedRows`, type: ParamType.number, description: 'Changed rows (INSERT, UPDATE, DELETE)'},
            {path: `${key}.insertId`, type: ParamType.number, description: 'Id of the inserted row'});
    }

    public compile(config: SqlConfig): SqlConfig {
        const issues: string[] = [];

        try {
            this._parsed.set(config.query, SqlStatement.parse(config.query));
        } catch (e) {
            issues.push(`query: ${e instanceof Error ? e.message : String(e)}`);
        }

        if (config.maxRows !== undefined && (!Number.isInteger(config.maxRows) || config.maxRows < 1 || config.maxRows > SqlHandler.MAX_ROWS_LIMIT)) {
            issues.push(`maxRows: 1 - ${SqlHandler.MAX_ROWS_LIMIT}`);
        }

        try {
            ParamPath.parse(config.resultParam ?? 'sql');
        } catch (e) {
            issues.push(`resultParam: ${e instanceof Error ? e.message : String(e)}`);
        }

        if (issues.length > 0) {
            throw new Error(issues.join('; '));
        }

        return config;
    }

    public async run(ctx: RunContext, params: Params, config: SqlConfig): Promise<StepResult> {
        const scope: TemplateScope = {
            params: params,
            meta: ctx.process.meta,
            process: {id: ctx.process.id, workflow: ctx.process.workflow, version: ctx.process.version, tenant: ctx.process.tenant}
        };
        const parts = this._parsed.get(config.query) ?? SqlStatement.parse(config.query);
        const prepared = SqlStatement.prepare(parts, scope);
        const db = (await ctx.credentials.get('db')).reveal<MysqlCredential>();

        if (typeof db.host !== 'string' || db.host === '' || typeof db.user !== 'string') {
            throw new Error('Sql: the credential db needs host and user');
        }

        const maxRows = config.maxRows ?? SqlHandler.MAX_ROWS;
        const result = await SqlHandler.query(db, prepared, {
            readOnly: config.readOnly === true,
            maxRows: maxRows,
            timeoutMs: config.timeoutMs ?? 30_000,
            signal: ctx.signal
        });

        if (result.truncated && config.failOnTruncate === true) {
            throw new Error(`Sql: more than ${maxRows} rows`);
        }

        return Step.next(Ports.ACTION, ParamPath.set(params, config.resultParam ?? 'sql', result));
    }

    /**
     * Run one prepared statement on a new connection.
     * @param {MysqlCredential} db
     * @param {PreparedSql} prepared
     * @param {{readOnly: boolean; maxRows: number; timeoutMs: number; signal: AbortSignal}} options
     * @returns {Promise<SqlResult>}
     */
    public static async query(db: MysqlCredential, prepared: PreparedSql, options: {readOnly: boolean; maxRows: number; timeoutMs: number; signal: AbortSignal;}): Promise<SqlResult> {
        options.signal.throwIfAborted();

        const connection = mysql.createConnection({
            host: db.host,
            port: db.port ?? 3306,
            user: db.user,
            password: db.password,
            database: db.database,
            ssl: db.ssl === true ? {rejectUnauthorized: db.rejectUnauthorized !== false} : undefined,
            connectTimeout: 10000,
            dateStrings: true,
            decimalNumbers: true,
            supportBigNumbers: true,
            multipleStatements: false
        });
        const abort = (): void => {
            connection.destroy();
        };

        options.signal.addEventListener('abort', abort, {once: true});

        try {
            if (options.readOnly) {
                await SqlHandler._run(connection, {sql: 'START TRANSACTION READ ONLY', values: []}, 0, options.timeoutMs);
            }

            const result = await SqlHandler._run(connection, prepared, options.maxRows, options.timeoutMs);

            if (options.readOnly && !result.truncated) {
                await SqlHandler._run(connection, {sql: 'COMMIT', values: []}, 0, options.timeoutMs);
            }

            return result;
        } catch (e) {
            if (options.signal.aborted) {
                throw new Error('Sql: cancelled', {cause: e});
            }

            throw SqlHandler._error(e);
        } finally {
            options.signal.removeEventListener('abort', abort);
            connection.destroy();
        }
    }

    /**
     * Run a statement, stream the rows (the connection is destroyed when more than maxRows arrive).
     * @param {Connection} connection
     * @param {PreparedSql} prepared
     * @param {number} maxRows
     * @param {number} timeoutMs
     * @returns {Promise<SqlResult>}
     * @protected
     */
    protected static async _run(connection: Connection, prepared: PreparedSql, maxRows: number, timeoutMs: number): Promise<SqlResult> {
        return new Promise<SqlResult>((resolve, reject): void => {
            const result: SqlResult = {rows: [], count: 0, truncated: false, affectedRows: 0, insertId: 0};
            let done = false;
            const query = connection.execute({sql: prepared.sql, timeout: timeoutMs}, prepared.values as ExecuteValues[]);

            query.on('result', (row: unknown): void => {
                if (done) {
                    return;
                }

                const record = row as Record<string, unknown>;

                if ('affectedRows' in record && 'fieldCount' in record && !Array.isArray(row)) {
                    result.affectedRows = Number(record.affectedRows) || 0;
                    result.insertId = Number(record.insertId) || 0;
                    return;
                }

                if (result.rows.length >= maxRows) {
                    done = true;
                    result.truncated = true;
                    connection.destroy();
                    resolve(result);
                    return;
                }

                result.rows.push(SqlHandler._row(record));
                result.count = result.rows.length;
            });
            query.on('error', (e: Error): void => {
                if (!done) {
                    done = true;
                    reject(e);
                }
            });
            query.on('end', (): void => {
                if (!done) {
                    done = true;
                    resolve(result);
                }
            });
        });
    }

    /**
     * A row as params: buffers as base64.
     * @param {Record<string, unknown>} row
     * @returns {Record<string, unknown>}
     * @protected
     */
    protected static _row(row: Record<string, unknown>): Record<string, unknown> {
        const out: Record<string, unknown> = {};

        for (const [key, value] of Object.entries(row)) {
            out[key] = Buffer.isBuffer(value) ? value.toString('base64') : value;
        }

        return out;
    }

    /**
     * Error with the SQL code (no values, no password).
     * @param {unknown} e
     * @returns {Error}
     * @protected
     */
    protected static _error(e: unknown): Error {
        const err = e as {message?: unknown; code?: unknown; sqlMessage?: unknown;};
        const message = typeof err.sqlMessage === 'string' ? err.sqlMessage : String(err.message ?? e);

        return Object.assign(new Error(`Sql: ${message}`), typeof err.code === 'string' ? {code: err.code} : {});
    }

}