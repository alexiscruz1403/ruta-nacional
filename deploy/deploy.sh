#!/usr/bin/env bash
# Deploy on the VPS (GitHub Actions runs it over SSH after updating the checkout).
# Checks the shared infrastructure, builds the images, migrates and restarts.
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PORTFOLIO_DIR="${PORTFOLIO_DIR:-$HOME/portfolio}"
cd "$REPO_DIR"

app() { bash deploy/app.sh "$@"; }

echo "→ Shared infrastructure (owned by the gastronómico repo)"
docker network inspect portfolio >/dev/null 2>&1 || {
  echo "✗ Docker network 'portfolio' not found. Deploy the shared infrastructure first."
  exit 1
}
for c in portfolio-postgres portfolio-caddy; do
  [[ "$(docker inspect -f '{{.State.Running}}' "$c" 2>/dev/null)" == "true" ]] || {
    echo "✗ Container $c is not running. Deploy the shared infrastructure first."
    exit 1
  }
done

echo "→ Project database"
bash deploy/bootstrap-project-db.sh boleteria_db boleteria_app \
  "$PORTFOLIO_DIR/boleteria/api.env" DATABASE_URL

echo "→ Build images"
app --profile tools build

echo "→ Migrations"
app run --rm migrate

echo "→ API and web"
app up -d --wait --remove-orphans api web

echo "→ Caddy"
install -m 644 deploy/caddy/boleteria.caddy "$PORTFOLIO_DIR/infra/sites/boleteria.caddy"
docker exec portfolio-caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile

docker image prune -f >/dev/null
echo "✓ Deploy finished: $(git rev-parse --short HEAD)"
