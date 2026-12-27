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
"${compose[@]}" up -d --no-build cache broker
# Feed the probe over stdin so it also works with images predating this script.
"${compose[@]}" run --rm --no-deps -T worker node --input-type=module < gitops/wait-for-services.mjs
"${compose[@]}" up -d --no-build --remove-orphans
curl -fsS --retry 30 --retry-all-errors --retry-delay 2 http://127.0.0.1:8086/health
