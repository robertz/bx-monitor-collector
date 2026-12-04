#!/usr/bin/env bash
# Runs the specs in the production image (the Dockerfile's test stage), so they
# see only what production has: its BoxLang and modules. deploy.sh runs it
# before swapping the collector over; by hand, from a checkout:
#
#   production/test-image.sh
#
# The specs use SQLite files of their own inside the container, so they need
# nothing from the host and never touch the collector's data.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
src=$(cd "$here/.." && pwd)

previous=$(docker image inspect -f '{{.Id}}' bx-monitor-collector:test 2> /dev/null || true)
echo "Building the test image"
docker build --quiet --target test -t bx-monitor-collector:test "$src" > /dev/null
current=$(docker image inspect -f '{{.Id}}' bx-monitor-collector:test)
if [[ -n $previous && $previous != "$current" ]]; then
	docker image rm "$previous" > /dev/null 2>&1 || true
fi

echo "Running the specs in it"
docker run --rm bx-monitor-collector:test
