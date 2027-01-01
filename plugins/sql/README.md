# flowtree-plugin-sql

Entry plugin for FlowTree: `Sql` runs one SQL statement on MariaDB / MySQL (driver `mysql2`). The plugin asks to be
isolated by default (`"flowtree-node": {"isolated": true}` in `package.json`): its steps run in worker threads of
the node until an admin decides otherwise on the "Plugins" page.

Credential slot `db` (type `mysql`, required):

```json
{"host": "db.example.com", "port": 3306, "user": "shop", "password": "...", "database": "shop", "ssl": true}
```

(`rejectUnauthorized: false` accepts self-signed certificates, test servers only.)

- Values only as placeholders: `SELECT * FROM orders WHERE id = {{params.order.id}}`. Each one is sent as a bound
  value of a prepared statement, never as SQL text. A list becomes `?, ?, ?` (`IN ({{params.ids}})`, an empty list
  `NULL`), objects are sent as JSON, a missing value as `NULL`.
- Refused when saving: placeholders inside quotes or comments (they would not be bound: write
  `LIKE CONCAT('%', {{params.q}}, '%')`), own `?`, more than one statement.
- Result (`resultParam`, default `sql`): `{rows, count, truncated, affectedRows, insertId}`. At most `maxRows` rows
  (default 1000): the connection is closed when more arrive (`truncated: true`, an error with `failOnTruncate`).
  Dates come as text, DECIMAL as numbers, big integers as text, binary as base64.
- `readOnly: true` runs the statement in `START TRANSACTION READ ONLY`.
- One connection per run, `timeoutMs` (default 30 s); errors carry the SQL error code.

Tests: `tests/Sql.test.ts` uses the MariaDB of the integration tests (port 3392, `FT_SQL_TEST_PORT` /
`FT_SQL_TEST_PASSWORD`) and skips the database part when it is not running.
