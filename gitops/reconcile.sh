#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

IPANEMA_IMAGE=$(cat gitops/image)
if [[ $IPANEMA_IMAGE == disabled ]]; then
  if [[ ${1:-} != --check ]]; then
    echo 'No release selected. Existing services are unchanged.'
    exit 0
  fi
  # Exercise the override in CI before the first release.
  printf -v IPANEMA_IMAGE 'ghcr.io/example/ipanema:v0.0.0@sha256:%064d' 0
fi
if [[ ! $IPANEMA_IMAGE =~ ^ghcr\.io/[a-z0-9._-]+/[a-z0-9._-]+:v[0-9]+\.[0-9]+\.[0-9]+@sha256:[0-9a-f]{64}$ ]]; then
  echo 'Expected a versioned GHCR reference pinned by SHA-256' >&2
  exit 1
fi
export IPANEMA_IMAGE
compose=(docker compose -f compose.yaml -f gitops/compose.yaml)
"${compose[@]}" config -q
if [[ ${1:-} == --check ]]; then exit 0; fi
replicas=$("${compose[@]}" config --format json | jq -er '
  [.services.api.deploy.replicas, .services.worker.deploy.replicas]
  | select(all(.[]; type == "number" and . > 0 and . == floor))
  | @tsv')
read -r expected_api expected_workers <<< "$replicas"
"${compose[@]}" up -d --no-build cache broker
# Feed the probe over stdin so it also works with images predating this script.
"${compose[@]}" run --rm --no-deps -T worker node --input-type=module < gitops/wait-for-services.mjs
"${compose[@]}" up -d --no-build --remove-orphans --wait --wait-timeout 120

# A single successful response can hide a missing upstream behind nginx retries.
ids=$("${compose[@]}" ps -q api)
api=()
while read -r id; do
  [[ -n $id ]] && api+=("$id")
done <<< "$ids"
if (( ${#api[@]} != expected_api )); then
  echo "Expected $expected_api running API replicas, found ${#api[@]}" >&2
  exit 1
fi
for id in "${api[@]}"; do
  host=$(docker inspect --format '{{.Config.Hostname}}' "$id")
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
done

# Check the desired count independently of the broker's consumer count.
workers=$("${compose[@]}" ps --format json worker | jq -s '
  flatten | map(select(.State == "running" and .Health == "healthy")) | length')
if (( workers != expected_workers )); then
  echo "Expected $expected_workers healthy worker replicas, found $workers" >&2
  exit 1
fi

# checkQueue can succeed just before consume registers the subscription.
for attempt in {1..10}; do
  if consumers=$("${compose[@]}" exec -T broker rabbitmqctl -q --timeout 5 list_queues name consumers |
    awk '$1 == "webhook.v1" { print $2 }') && [[ $consumers == "$expected_workers" ]]; then
    echo "$expected_workers workers subscribed to webhook.v1"
    break
  fi
  echo "Attempt $attempt: expected $expected_workers consumers on webhook.v1, got ${consumers:-unknown}" >&2
  if (( attempt == 10 )); then exit 1; fi
  sleep 2
done
