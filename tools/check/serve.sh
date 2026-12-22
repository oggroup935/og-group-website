#!/bin/sh
# Serve the repo root for local checks:  tools/check/serve.sh [port]   (stop it with: kill $(cat /tmp/og-tour-serve.pid))
cd "$(dirname "$0")/../.." && (python3 -m http.server "${1:-4477}" >/tmp/og-tour-serve.log 2>&1 & echo $! > /tmp/og-tour-serve.pid) && echo "http://localhost:${1:-4477}/os/tour_admin.html  pid $(cat /tmp/og-tour-serve.pid)"
