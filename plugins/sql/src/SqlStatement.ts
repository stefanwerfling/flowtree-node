// New: turns the query of the Sql entry into a prepared statement
import {type TemplateScope, TextTemplate} from '@stefanwerfling/flowtree';

/**
 * A prepared statement: SQL with `?` and the values.
 */
export type PreparedSql = {
    sql: string;
    values: unknown[];
};

/**
 * Part of a query: SQL text or a placeholder.
 */
type Part = {text: string;} | {path: string;};

/**
 * SqlStatement - the query of a Sql entry with placeholders `{{params.order.id}}`: every placeholder becomes a bound
 * value `?` (never text in the SQL, so no injection), a list becomes `?, ?, ?` (for IN), an empty list NULL, objects
 * are sent as JSON. Placeholders inside quotes or comments are refused (the value would not be bound; use
 * CONCAT('%', {{params.q}}, '%')), as are own `?` and more than one statement.
 */
export class SqlStatement {

    /**
     * Max. length of a query.
     */
    public static readonly MAX_LENGTH = 65536;

    /**
     * Max. bound values.
     */
    public static readonly MAX_VALUES = 10000;

    /**
     * Split and check a query (throws).
     * @param {string} query
     * @returns {Part[]}
     */
    public static parse(query: string): Part[] {
        if (query.length > SqlStatement.MAX_LENGTH) {
            throw new Error(`query longer than ${SqlStatement.MAX_LENGTH} characters`);
        }

        if (query.trim() === '') {
            throw new Error('enter a query');
        }

        const parts: Part[] = [];
        let text = '';
        let i = 0;
        const fail = (message: string): never => {
            throw new Error(`${message} (at ${i + 1})`);
        };

        while (i < query.length) {
            const ch = query[i];
            const rest = query.slice(i);

            if (ch === '\'' || ch === '"' || ch === '`') {
                // quoted: up to the closing quote (doubled quote or backslash escapes)
                let j = i + 1;

                while (j < query.length) {
                    if (query[j] === '\\' && ch !== '`') {
                        j += 2;
                        continue;
                    }

                    if (query[j] === ch) {
                        if (query[j + 1] === ch) {
                            j += 2;
                            continue;
                        }

                        break;
                    }

                    j++;
                }

                if (j >= query.length) {
                    fail(`${ch} is not closed`);
                }

                const quoted = query.slice(i, j + 1);

                if (TextTemplate.has(quoted)) {
                    fail('a placeholder inside quotes is not bound; write it outside, e.g. CONCAT(\'%\', {{params.q}}, \'%\')');
                }

                text += quoted;
                i = j + 1;
                continue;
            }

            const comment = /^(?:--[ \t][^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)/u.exec(rest);

            if (comment !== null) {
                if (TextTemplate.has(comment[0])) {
                    fail('a placeholder inside a comment');
                }

                text += comment[0];
                i += comment[0].length;
                continue;
            }

            const placeholder = new RegExp(`^${TextTemplate.PATTERN.source}`, 'u').exec(rest);

            if (placeholder !== null) {
                parts.push({text: text}, {path: placeholder[1]});
                text = '';
                i += placeholder[0].length;
                continue;
            }

            if (ch === '?') {
                fail('use placeholders like {{params.id}} instead of ?');
            }

            if (ch === ';' && query.slice(i + 1).replace(/(?:--[ \t][^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|\s)+/gu, '') !== '') {
                fail('only one statement per entry');
            }

            text += ch;
            i++;
        }

        parts.push({text: text});

        return parts;
    }

    /**
     * Prepare with the values of a run.
     * @param {Part[]} parts
     * @param {TemplateScope} scope
     * @returns {PreparedSql}
     */
    public static prepare(parts: readonly Part[], scope: TemplateScope): PreparedSql {
        let sql = '';
        const values: unknown[] = [];

        for (const part of parts) {
            if ('text' in part) {
                sql += part.text;
                continue;
            }

            const value = TextTemplate.lookup(part.path, scope);

            if (Array.isArray(value)) {
                if (value.length === 0) {
                    sql += 'NULL';
                } else {
                    sql += value.map((): string => '?').join(', ');
                    values.push(...value.map((v: unknown): unknown => SqlStatement.value(v)));
                }
            } else {
                sql += '?';
                values.push(SqlStatement.value(value));
            }
        }

        if (values.length > SqlStatement.MAX_VALUES) {
            throw new Error(`${values.length} values, at most ${SqlStatement.MAX_VALUES}`);
        }

        return {sql: sql.trim().replace(/;\s*$/u, ''), values: values};
    }

    /**
     * Value for the driver: undefined is NULL, objects are JSON.
     * @param {unknown} value
     * @returns {unknown}
     */
    public static value(value: unknown): unknown {
        if (value === undefined || value === null) {
            return null;
        }

        if (typeof value === 'object') {
            return JSON.stringify(value);
        }

        return value;
    }

}