#!/bin/bash
set -euo pipefail

ENV_DIR="/etc/smart-browser"
ENV_FILE="${ENV_DIR}/smart-browser.env"

mkdir -p "$ENV_DIR"
printf 'FIRECRAWL_API_BASE_URL=%s\nFIRECRAWL_API_KEY=%s\n' \
    "${FIRECRAWL_API_BASE_URL:-}" \
    "${FIRECRAWL_API_KEY:-}" > "$ENV_FILE"
chmod 0644 "$ENV_FILE"

exec /app/entrypoint.sh "$@"
