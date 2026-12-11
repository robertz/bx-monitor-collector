#!/usr/bin/env bash
# BoxLang (1.18+) picks up .env and .boxlang.json from the directory it's run
# in, and modules resolve from there too, so start from server/ wherever this
# was called from.
cd "$(dirname "$0")"

# The collector reports to itself with the bx-monitor module, as any other
# server would, unless MONITOR_SELF is false. .boxlang.json reads these; left
# unset, the module does nothing. Only variables already in the environment
# count here (a container's), not ones BoxLang will read from .env.
self=$(printf '%s' "${MONITOR_SELF:-true}" | tr '[:upper:]' '[:lower:]')
key=${MONITOR_API_KEYS%%,*}
key=${key//[[:space:]]/}
if [[ $self != false && $self != 0 && -n $key && -z ${BX_MONITOR_URL:-} ]]; then
	export BX_MONITOR_URL="http://127.0.0.1:${PORT:-8080}"
	export BX_MONITOR_KEY="$key"
	export BX_MONITOR_NAME="${MONITOR_SELF_NAME:-bx-monitor-collector}"
	export BX_MONITOR_ENVIRONMENT="${MONITOR_ENV:-production}"
	# The module keeps its agent id in BoxLang's home, which a new container
	# doesn't have: without this each deploy would be a new server on the
	# dashboard. The same name always gets the same id.
	id_file="${HOME:-/tmp}/.boxlang/bx-monitor/agent-id"
	if [[ ! -s $id_file ]] && command -v sha256sum > /dev/null; then
		hex=$(printf '%s' "bx-monitor-collector|$BX_MONITOR_NAME" | sha256sum | cut -c1-32)
		mkdir -p "$(dirname "$id_file")" \
			&& printf '%s-%s-%s-%s-%s' "${hex:0:8}" "${hex:8:4}" "${hex:12:4}" "${hex:16:4}" "${hex:20:12}" > "$id_file" || true
	fi
fi
# What the charts' restart markers are labelled with: MONITOR_SELF_VERSION if
# set (a container has no checkout to ask), else the commit this is running from.
# Always exported, empty if neither is known, so .boxlang.json has something to read.
export BX_MONITOR_APP_VERSION="${MONITOR_SELF_VERSION:-$(git rev-parse --short HEAD 2> /dev/null || true)}"
exec boxlang server.bxs
