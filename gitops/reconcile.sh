#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if (( $# > 1 )); then exit 2; fi
case ${1:-} in
  --ci)
    if [[ ${GITHUB_ACTIONS:-} != true ]]; then
      echo 'Local image mode is limited to the GitHub Actions runner' >&2
      exit 2
    fi
    IPANEMA_IMAGE=ipanema-local ;;
  --check|'')
    IPANEMA_IMAGE=$(cat gitops/image)
    if [[ $IPANEMA_IMAGE == disabled ]]; then
      if [[ ${1:-} != --check ]]; then
        echo 'No release selected. Existing services are unchanged.'
        exit 0
      fi
      printf -v IPANEMA_IMAGE 'ghcr.io/example/ipanema:v0.0.0@sha256:%064d' 0
    fi
    if [[ ! $IPANEMA_IMAGE =~ ^ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+:v[0-9]+\.[0-9]+\.[0-9]+@sha256:[0-9a-f]{64}$ ]]; then
      echo 'Expected a versioned GHCR reference pinned by SHA-256' >&2
      exit 1
    fi ;;
  *) echo 'Usage: bash gitops/reconcile.sh [--check]' >&2; exit 2 ;;
esac
export IPANEMA_IMAGE
compose=(docker compose -f compose.yaml -f gitops/compose.yaml)
replicas=$("${compose[@]}" config --format json | jq -er --arg image "${IPANEMA_IMAGE:?}" '
  .services
  | select(all(.api,.worker,.mock,.migrate; .image == $image and .build == null))
  | [.api.deploy.replicas, .worker.deploy.replicas]
  | select(all(.[]; type == "number" and . > 0 and . == floor))
  | @tsv')
read -r expected_api expected_workers <<< "$replicas"
if [[ ${1:-} == --check ]]; then exit 0; fi

# Resolve the exact image before making changes to running services.
if [[ ${1:-} != --ci ]] && ! docker image inspect "$IPANEMA_IMAGE" >/dev/null 2>&1; then
  docker pull "$IPANEMA_IMAGE"
fi
image_id=$(docker image inspect --format '{{.Id}}' "$IPANEMA_IMAGE")
"${compose[@]}" up -d --no-build cache broker
"${compose[@]}" run --rm --no-deps -T worker node --input-type=module < gitops/wait-for-services.mjs
"${compose[@]}" up -d --no-build --remove-orphans --wait --wait-timeout 120

# Keep only non-secret fields. Include stopped containers so failed migrations
# and surplus replicas cannot disappear from the check.
snapshot() {
  local ids
  ids=$("${compose[@]}" ps --all -q api worker mock migrate cache db pool broker proxy prometheus grafana) || return 1
  [[ -n $ids ]] || return 1
  printf '%s\n' "$ids" | xargs docker inspect | jq -ce -s '
    flatten | map({
      id: .Id, image: .Image, host: .Config.Hostname,
      service: .Config.Labels["com.docker.compose.service"],
      state: .State.Status, health: .State.Health.Status,
      started: .State.StartedAt, exit: .State.ExitCode,
      ip: (.NetworkSettings.Networks // {} | to_entries | first | .value.IPAddress)
    }) | sort_by(.id)'
}
before=$(snapshot)
jq -e --arg image "$image_id" --argjson api "$expected_api" --argjson worker "$expected_workers" '
  def replicas($name): map(select(.service == $name));
  . as $all |
  all(["api","worker","mock","migrate","cache","db","pool","broker","proxy","prometheus","grafana"][];
    . as $name | ($all | replicas($name) | length) ==
      (if $name == "api" then $api elif $name == "worker" then $worker else 1 end)) and
  all(.[] | select(.service | IN("api","worker","mock","migrate")); .image == $image) and
  all(.[]; if .service == "migrate" then .state == "exited" and .exit == 0
    else .state == "running" and
      (if .service | IN("proxy","prometheus","grafana") then true else .health == "healthy" end)
    end) and
  (replicas("api") | map(.host) | unique | length == $api)
' <<< "$before" >/dev/null || {
  echo 'Unexpected replica count, image, migration result or health status' >&2
  jq -r '.[] | [.service,.host,.state,.health,.exit,.image] | @tsv' <<< "$before" >&2
  exit 1
}

while read -r host; do
  for attempt in {1..30}; do
    if curl -fsS --max-time 2 http://127.0.0.1:8086/health |
      jq -se --arg host "$host" 'length == 1 and .[0].instance == $host' >/dev/null; then
      break
    fi
    if (( attempt == 30 )); then
      echo "Proxy never returned a healthy response from API replica $host" >&2
      exit 1
    fi
    sleep 1
  done
done <<< "$(jq -r '.[] | select(.service == "api") | .host' <<< "$before")"

curl -fsS --max-time 5 --retry 5 --retry-all-errors --retry-delay 2 http://127.0.0.1:3086/api/health |
  jq -se 'length == 1 and .[0].database == "ok"' >/dev/null
targets=$(jq -c '[.[] | select(.service | IN("api","worker")) | .ip + ":3000"] | sort' <<< "$before")
for attempt in {1..30}; do
  if curl -fsS --max-time 3 http://127.0.0.1:9086/api/v1/targets |
    jq -se --argjson targets "$targets" '
      length == 1 and (.[0] | .status == "success" and
      ([.data.activeTargets[] | select(.health == "up") | .labels.instance] | sort) == $targets)
    ' >/dev/null; then
    break
  fi
  if (( attempt == 30 )); then
    echo 'Prometheus did not discover all healthy replicas' >&2
    exit 1
  fi
  sleep 2
done

for attempt in {1..10}; do
  if consumers=$("${compose[@]}" exec -T broker rabbitmqctl -q --timeout 5 list_queues name consumers |
    awk '$1 == "webhook.v1" { print $2 }') && [[ $consumers == "$expected_workers" ]]; then
    break
  fi
  echo "Attempt $attempt: expected $expected_workers consumers on webhook.v1, got ${consumers:-unknown}" >&2
  if (( attempt == 10 )); then exit 1; fi
  sleep 2
done
after=$(snapshot)
if [[ $before != "$after" ]]; then
  echo 'Containers changed or restarted during verification' >&2
  exit 1
fi
echo "Verified $expected_api API replicas and $expected_workers workers for $IPANEMA_IMAGE"
