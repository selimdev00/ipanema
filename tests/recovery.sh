#!/bin/sh
# Local demo only. Stop the host autoscaler before running.
set -eu
node tests/discovery.mjs 2 2
id=$(docker compose ps -q api | head -1)
restore(){
  docker compose start broker cache >/dev/null
  docker start "$id" >/dev/null
}
trap restore EXIT
docker stop -t 3 "$id" >/dev/null
docker compose stop -t 4 cache broker
sleep 3
EXPECTED_API=1 node tests/scale.mjs &
race=$!
sleep 6
docker compose exec -T db psql -U ipa -Atc "select count(*) from events where published is null and not exhausted and created>now()-interval '30 seconds'" | grep -Ex '[1-9][0-9]*'
restore
trap - EXIT
wait "$race"
node tests/discovery.mjs 2 2
