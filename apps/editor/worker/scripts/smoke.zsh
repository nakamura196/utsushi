#!/usr/bin/env zsh
# Save + squash-save against real GitHub through a local API Worker.
#
# Prerequisite: `gh auth login` as a user who can write to SMOKE_REPO
#   (default nakamura196/tei-iiif-editor-squash-test, a throwaway test repo).
# Usage (from apps/editor): pnpm smoke:api
# What it does: starts `wrangler dev` on :8787 with a throwaway SESSION_KEY,
#   runs worker/test/real-github.smoke.ts, stops wrangler. The gh token goes
#   only to the local Worker and api.github.com.
set -euo pipefail
cd "${0:A:h}/../.."

export SESSION_KEY="$(openssl rand -base64 32)"
export GITHUB_CLIENT_ID=local GITHUB_CLIENT_SECRET=local CLOUDFLARE_INCLUDE_PROCESS_ENV=true
log="$(mktemp -t smoke-wrangler)"
npx wrangler dev -c worker/wrangler.jsonc --port 8787 --var APP_ORIGIN:http://localhost:3000 --show-interactive-dev-session=false >"$log" 2>&1 &
wpid=$!
trap 'kill $wpid 2>/dev/null || true; rm -f "$log"' EXIT

i=0
until curl -s -o /dev/null http://localhost:8787/api/auth/session; do
  sleep 1; i=$((i+1))
  if [ $i -ge 60 ]; then cat "$log"; echo "wrangler dev did not start"; exit 1; fi
done

GH_TOKEN="$(gh auth token)" npx jest -c worker/jest.config.js --testMatch '<rootDir>/test/**/*.smoke.ts' --verbose
grep -E '"(GET|PUT|POST|PATCH)|/api/gh' "$log" | tail -20 || true
