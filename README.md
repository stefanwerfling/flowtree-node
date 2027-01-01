# flowtree-node

Workflow server on top of [flowtree](https://github.com/stefanwerfling/flowtree) (engine) and
[figtree](https://github.com/stefanwerfling/figtree) (backend framework): MariaDB process store, Redis execution
queue, encrypted credential vault, REST + WebSocket API and a web UI (bambooo + jsNGraph).

## Layout

| Workspace   | Content                                                                                  |
|-------------|------------------------------------------------------------------------------------------|
| `schemas/`  | API contract (vts schemas + types): routes, WebSocket events, roles/rights — shared by backend and UI |
| `backend/`  | figtree app: entities/migrations, `MariaDbProcessStore`, `RedisExecutionQueue`, vault, engine service, routes |
| `frontend/` | UI: login, dashboard, workflow editor (jsNGraph), processes (live), credentials, users   |

## Quick start (development)

```bash
docker compose -f docker-compose.dev.yml up -d   # MariaDB 11.8 (127.0.0.1:3306) + Redis 7 (6379)
cp config.example.json config.json               # set httpserver.session.secret and flowtree.vault_key!
npm install
npm run build
npm start                                        # https://localhost:3000 (temporary self-signed certificate)
```

On the first start the user `admin` is created: with `flowtree.admin_password` (or env `FLOWTREE_ADMIN_PASSWORD`) or
with a random password that is written to the log once.

## Configuration

figtree's backend config (`logging`, `db.mysql`, `db.redis`, `httpserver`, `cluster`) plus a `flowtree` block:

| Key              | Env (with `--envargs=1`)  | Default          | Meaning                                                   |
|------------------|---------------------------|------------------|-----------------------------------------------------------|
| `node_id`        | `FLOWTREE_NODE_ID`        | host name        | Owner id of the processes of this node                    |
| `vault_key`      | `FLOWTREE_VAULT_KEY`      | — (required)     | 64 hex chars / base64 of 32 bytes, or a passphrase        |
| `namespace`      | `FLOWTREE_NAMESPACE`      | `flowtree`       | Redis key namespace (queue, leases)                       |
| `queue`          |                           | `processes`      | Name of the execution queue                               |
| `concurrency`    | `FLOWTREE_CONCURRENCY`    | `4`              | Jobs per worker at the same time                          |
| `tick_cron`      |                           | `*/5 * * * * *`  | Wake-up tick (waits, retries, join timeouts)              |
| `lease_ms`       |                           | `60000`          | Process lease                                             |
| `trace_limit`    |                           | `1000`           | Max. run data records per process (newest kept)           |
| `process_days`   |                           | `0` (forever)    | Days an ended / aborted process is kept (hourly cleanup)  |
| `process_failed_days` |                      | `0` (forever)    | Days a failed process is kept                             |
| `admin_password` | `FLOWTREE_ADMIN_PASSWORD` | random           | Password of the first admin (only while no user exists)   |

Arguments use figtree's `--name=value` form: `node backend/dist/main.js --config=config.json --envargs=1`.

## Cluster

With `cluster.enabled` figtree forks workers by role (`WORKER_ROLE`): `http` serves API + UI, `worker` consumes the
execution queue, `cron` runs the tick (cluster exclusive). Every worker has an engine, so the API can start and resume
processes; execution is at-least-once over the Redis queue and guarded by a Redis process lease. Several hosts on the
same MariaDB + Redis form one node. Federation of independent nodes (API keys) comes later.

## Security notes

- Passwords: scrypt (N=16384, r=8, p=1), login brute-force protection, last active admin can not be removed.
- Vault: AES-256-GCM per value (`v1:iv:tag:ciphertext`, credential id as AAD); values are write-only in the API
  and decrypted only in the step that uses them. Changing `vault_key` makes stored values unreadable.
- Roles (`schemas/src/ACL/Rights.ts`): admin, editor (workflows), operator (processes, all tasks), viewer (read),
  user (participant: own tasks only). Groups (`group/*`, user_admin) are used as task assignees.
- User tasks (`UserTask` entry): the `task` table is an index kept in the transaction of every process save; task
  views show only the task as rendered by the entry, never process params. A submission takes the user from the
  session, is checked against the stored task (candidate / claimer, outcome, form) and again by the entry when the
  process continues. WebSocket `task` events carry no titles or names.

## Tests

```bash
npm test                  # unit tests
npm run test:integration  # against throw-away MariaDB (127.0.0.1:3392) + Redis (6392) containers
npm run lint
npm run typecheck
```

## License

MIT
