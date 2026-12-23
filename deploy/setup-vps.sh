#!/usr/bin/env bash
# First time (idempotent) VPS setup for Ruta Nacional. Runs as the deploy user, without sudo.
# It does not touch the shared infrastructure (Caddy + Postgres): gastronómico owns it.
# Generates secrets without printing them.
set -euo pipefail
umask 077

PORTFOLIO_DIR="${PORTFOLIO_DIR:-$HOME/portfolio}"
API_ENV="$PORTFOLIO_DIR/boleteria/api.env"
PUBLIC_URL="${PUBLIC_URL:-https://rutanacional.alexis-cruz.website}"

test -d "$PORTFOLIO_DIR/infra/sites" || {
  echo "Missing $PORTFOLIO_DIR/infra/sites: set up the shared infrastructure first (gastronómico repo)."
  exit 1
}
mkdir -p "$PORTFOLIO_DIR/boleteria" "$HOME/logs"

if [[ ! -f "$API_ENV" ]]; then
  {
    echo "NODE_ENV=production"
    echo "PORT=4000"
    echo "CORS_ORIGIN=$PUBLIC_URL"
    echo "PUBLIC_WEB_URL=$PUBLIC_URL"
    echo "SWAGGER_ENABLED=true"
    echo "R2_PREFIX=boleteria/"
    echo "# Fill in to enable file storage (see deploy/README.md):"
    echo "R2_ACCOUNT_ID="
    echo "R2_ACCESS_KEY_ID="
    echo "R2_SECRET_ACCESS_KEY="
    echo "R2_BUCKET="
    echo "R2_PUBLIC_URL="
    echo "# Email (Resend). Without a key the API only logs the emails:"
    echo "RESEND_API_KEY="
    echo "MAIL_FROM=Ruta Nacional <no-reply@alexis-cruz.website>"
    echo "# Mercado Pago (production credentials of a test seller user; see deploy/README.md)."
    echo "# Without a token online payment answers 503:"
    echo "MP_ACCESS_TOKEN="
    echo "MP_WEBHOOK_SECRET="
  } > "$API_ENV"
  echo "✓ Created $API_ENV (DATABASE_URL, JWT_ACCESS_SECRET and SIGNING_SECRET are added on the first deploy)"
fi

echo "Done. Next step: bash deploy/deploy.sh"
