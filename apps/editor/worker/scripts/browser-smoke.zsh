#!/usr/bin/env zsh
# Signed-in flows in a real browser: vite dev + wrangler dev + Playwright.
#
# Prerequisite: `gh auth login` as a user who can write to SMOKE_REPO
#   (default nakamura196/tei-iiif-editor-squash-test, a throwaway test repo).
# Usage (from apps/editor): pnpm smoke:browser   (pnpm smoke:books runs e2e/books.signed-in.spec.ts)
# What it does: starts `wrangler dev` on :8787 with a throwaway SESSION_KEY and
#   APP_ORIGIN = the Playwright dev server (:3100), runs e2e/signed-in.spec.ts
#   (Playwright starts vite itself), stops wrangler. The gh token goes only to
#   the local Worker, the test process and api.github.com.
set -euo pipefail
cd "${0:A:h}/../.."

port="${E2E_PORT:-3100}"
export SESSION_KEY="$(openssl rand -base64 32)"
export GITHUB_CLIENT_ID=local GITHUB_CLIENT_SECRET=local CLOUDFLARE_INCLUDE_PROCESS_ENV=true
log="$(mktemp -t browser-smoke-wrangler)"
mkdir -p dist; npx wrangler dev --port 8787 --var "APP_ORIGIN:http://localhost:$port" --show-interactive-dev-session=false >"$log" 2>&1 &
wpid=$!
trap 'kill $wpid 2>/dev/null || true; rm -f "$log"' EXIT

i=0
until curl -s -o /dev/null http://localhost:8787/api/auth/session; do
  sleep 1; i=$((i+1))
  if [ $i -ge 60 ]; then cat "$log"; echo "wrangler dev did not start"; exit 1; fi
done

rc=0
GH_TOKEN="$(gh auth token)" GH_LOGIN="$(gh api user --jq .login)" E2E_PORT="$port" npx playwright test "${SMOKE_SPEC:-e2e/signed-in.spec.ts}" --reporter list "$@" || rc=$?
echo "--- wrangler: /api/gh requests (last 40) ---"
grep -E '/api/gh' "$log" | tail -40 || true
exit $rc
