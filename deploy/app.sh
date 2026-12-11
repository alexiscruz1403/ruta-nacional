#!/usr/bin/env bash
# docker compose for the project with PORTFOLIO_DIR set. E.g.: bash deploy/app.sh logs -f api
set -euo pipefail
export PORTFOLIO_DIR="${PORTFOLIO_DIR:-$HOME/portfolio}"
# The web needs the assets domain at build time: it comes from R2_PUBLIC_URL in the API env.
API_ENV="$PORTFOLIO_DIR/boleteria/api.env"
if [[ -z "${NEXT_PUBLIC_ASSETS_URL:-}" && -f "$API_ENV" ]]; then
  NEXT_PUBLIC_ASSETS_URL="$(sed -n 's/^R2_PUBLIC_URL=//p' "$API_ENV" | tail -n 1)"
  export NEXT_PUBLIC_ASSETS_URL
fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec docker compose -f deploy/docker-compose.yml "$@"
