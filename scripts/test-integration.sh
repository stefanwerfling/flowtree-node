#!/usr/bin/env bash
# Run the backend integration tests against throw-away MariaDB + Redis containers (own ports, so a local
# development database is never touched). Reuses running containers with the same names and leaves them running
# in that case.
#
#   npm run test:integration
#   FLOWTREE_TEST_MARIADB_PORT=3393 FLOWTREE_TEST_REDIS_PORT=6393 npm run test:integration
set -u
cd "$(dirname "$0")/../backend" || exit 1

DB_NAME="flowtree-node-test-mariadb"
REDIS_NAME="flowtree-node-test-redis"
DB_PORT="${FLOWTREE_TEST_MARIADB_PORT:-3392}"
REDIS_PORT="${FLOWTREE_TEST_REDIS_PORT:-6392}"
STARTED_DB=0
STARTED_REDIS=0

if [ -z "$(docker ps -q -f "name=^${DB_NAME}$")" ]; then
    docker run -d --rm --name "$DB_NAME" -e MARIADB_ROOT_PASSWORD=flowtree -e MARIADB_DATABASE=flowtree_test \
        -p "127.0.0.1:${DB_PORT}:3306" mariadb:11.8 >/dev/null || exit 1
    STARTED_DB=1
fi

if [ -z "$(docker ps -q -f "name=^${REDIS_NAME}$")" ]; then
    docker run -d --rm --name "$REDIS_NAME" -p "127.0.0.1:${REDIS_PORT}:6379" redis:7-alpine >/dev/null || exit 1
    STARTED_REDIS=1
fi

for _ in $(seq 1 120); do
    if docker exec "$DB_NAME" mariadb -uroot -pflowtree -e "SELECT 1" >/dev/null 2>&1; then
        break
    fi
    sleep 0.5
done

FLOWTREE_TEST_MARIADB_URL="mysql://root:flowtree@127.0.0.1:${DB_PORT}/flowtree_test" \
FLOWTREE_TEST_REDIS_URL="redis://127.0.0.1:${REDIS_PORT}/15" \
    npx vitest run tests/integration --no-file-parallelism "$@"
STATUS=$?

[ "$STARTED_DB" -eq 1 ] && docker stop "$DB_NAME" >/dev/null
[ "$STARTED_REDIS" -eq 1 ] && docker stop "$REDIS_NAME" >/dev/null

exit $STATUS
