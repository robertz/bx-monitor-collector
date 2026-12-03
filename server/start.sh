#!/usr/bin/env bash
# BoxLang (1.18+) picks up .env from the directory it's run in, and modules
# resolve from there too, so start from server/ wherever this was called from.
cd "$(dirname "$0")"
exec boxlang server.bxs
