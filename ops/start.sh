#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
sh ops/init.sh
exec node ops/autoscale.mjs --start
