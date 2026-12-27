#!/bin/sh
# Local static demo only. Never run alongside an autoscaler.
set -eu
node tests/discovery.mjs 1 1
scale(){
  docker compose up -d --no-deps --no-build --no-recreate --scale api="$1" --scale worker="$1" api worker
  node tests/discovery.mjs "$1" "$1"
}
restore(){
  docker compose start broker cache >/dev/null
  if [ -n "${id:-}" ]; then docker start "$id" >/dev/null; fi
}
cleanup(){
  if [ -n "$id" ]; then restore; fi
  scale 1
}
id=''
trap cleanup EXIT
scale 2
id=$(docker compose ps -q api | head -1)
docker stop -t 3 "$id" >/dev/null
docker compose stop -t 4 cache broker
sleep 3
EXPECTED_API=1 node tests/scale.mjs &
race=$!
sleep 6
docker compose exec -T db psql -U ipa -Atc "select count(*) from events where published is null and not exhausted and created>now()-interval '30 seconds'" | grep -Ex '[1-9][0-9]*'
restore
id=''
wait "$race"
node tests/discovery.mjs 2 2
