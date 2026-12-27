#!/bin/sh
# Always isolate the fixture. The mock receiver gets an artificial 150 ms delay.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
project=ipa-cycle-$(openssl rand -hex 6)
export COMPOSE_PROJECT_NAME="$project" COMPOSE_FILE="$PWD/compose.yaml:$tmp/override.yaml"
export IPANEMA_PORT=18746 PROMETHEUS_PORT=18747
export API_MIN=1 WORKER_MIN=1 API_MAX=2 WORKER_MAX=2 API_MODE=auto WORKER_MODE=auto DRY_RUN=0
export API_RPS=30 WORKER_READY=10 POLL_SECONDS=5 UP_SECONDS=10
export DOWN_SECONDS=120 COOLDOWN_SECONDS=45
case "${1:-}" in
  '') ;;
  --quick) export DOWN_SECONDS=40 COOLDOWN_SECONDS=20 ;;
  --full) export API_MAX=6 WORKER_MAX=8 ;;
  *) echo "Usage: sh tests/autoscale-cycle.sh [--quick|--full]" >&2; exit 2 ;;
esac
cat >"$tmp/override.yaml" <<YAML
services:
  migrate: {image: $project:local}
  api: {image: $project:local}
  worker: {image: $project:local}
  mock: {image: $project:local}
  proxy:
    ports: !override ["127.0.0.1:$IPANEMA_PORT:80"]
  prometheus:
    ports: !override ["127.0.0.1:$PROMETHEUS_PORT:9090"]
  grafana:
    ports: !override ["127.0.0.1:18748:3000"]
YAML
cleanup(){
  result=$?
  trap - EXIT INT TERM
  if [ -n "${pid:-}" ]; then
    if [ "$result" -ne 0 ]; then
      docker compose logs --tail=20 proxy api worker || true
    fi
    kill -TERM "$pid" 2>/dev/null || true
    wait "$pid" || true
    tail -60 "$tmp/controller.log"
  fi
  docker compose down -v
  docker image rm "$project:local" || true
  rm -f "$tmp/override.yaml" "$tmp/controller.log"
  rmdir "$tmp"
}
trap cleanup EXIT
trap 'exit 1' INT TERM
echo "Starting $project. Build and controller log in $tmp/controller.log"
sh ops/start.sh >"$tmp/controller.log" 2>&1 &
pid=$!
until grep -qs "^Monitoring $project " "$tmp/controller.log"; do
  kill -0 "$pid"
  sleep 1
done
node tests/discovery.mjs 1 1
docker compose run --rm --no-deps -T --entrypoint sh proxy -s < tests/proxy-failover.sh
docker compose exec -T mock node --input-type=module -e "
  const r = await fetch('http://127.0.0.1:3000/probe', {
    method: 'POST', headers: {'content-type': 'application/json'}, body: '{}'
  })
  if (r.status !== 401) throw Error('Mock deployment probe failed: ' + r.status)
"
sql(){ docker compose exec -T db psql -U ipa -v ON_ERROR_STOP=1 -At "$@"; }
sql <<'SQL'
create function test_delay() returns trigger language plpgsql as $$
begin perform pg_sleep(0.15); return new; end $$;
create trigger slow_test_receiver before insert on receipts for each row execute function test_delay();
SQL
node tests/autoscale-load.mjs
node tests/discovery.mjs "$API_MAX" "$WORKER_MAX"
echo 'Waiting for automatic scale-in under light traffic...'
# Scale-in removes only one replica per cooldown + stabilization interval.
deadline=$(($(date +%s) + (WORKER_MAX - 1) * (DOWN_SECONDS + COOLDOWN_SECONDS + 30) + 150))
previous=""
probes=0
while :; do
  kill -0 "$pid"
  test "$(date +%s)" -lt "$deadline"
  api=$(docker compose ps --status running -q api | wc -l | tr -d ' ')
  worker=$(docker compose ps --status running -q worker | wc -l | tr -d ' ')
  if [ "$previous" != "$api/$worker" ]; then
    echo "$(date -u +%T) API=$api worker=$worker probes=$probes"
    previous="$api/$worker"
  fi
  if [ "$previous" = 1/1 ]; then break; fi
  for _ in 1 2 3 4 5; do
    curl -fsS --max-time 5 -o /dev/null -H 'Content-Type: application/json' \
      -d '{}' "http://127.0.0.1:$IPANEMA_PORT/api/v1/me"
    curl -fsS --max-time 5 -o /dev/null -H 'Content-Type: application/json' \
      -d '{"biz":"11111111-1111-4111-8111-111111111111","date":"2029-03-15","public":true}' \
      "http://127.0.0.1:$IPANEMA_PORT/api/v1/calendar"
    probes=$((probes+2))
    sleep 1
  done
done
node tests/discovery.mjs 1 1
expected=832
if [ "$WORKER_MAX" = 8 ]; then expected=1560; fi
test "$(sql -c 'select count(*) from events')" = "$expected"
test "$(sql -c 'select count(*) from events join receipts using(id) where delivered is not null and not exhausted')" = "$expected"
echo "Scaled 1/1 -> $API_MAX/$WORKER_MAX -> 1/1. All $expected deliveries have receipts."
