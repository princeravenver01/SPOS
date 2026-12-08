#!/usr/bin/env bash
set -Eeuo pipefail

HOME_DIR="${SPOS_HOME_DIR:-/home/u721094550}"
BACKEND_DIR="${SPOS_BACKEND_DIR:-$HOME_DIR/domains/silingan.online/backend}"
SOCKET_PATH="${SPOS_SOCKET_PATH:-$BACKEND_DIR/app.sock}"
KEEPALIVE_LOG="${SPOS_KEEPALIVE_LOG:-$HOME_DIR/keepalive.log}"
NODE_BIN_DIR="${SPOS_NODE_BIN_DIR:-$HOME_DIR/.nvm/versions/node/v20.20.2/bin}"

export PATH="$NODE_BIN_DIR:$PATH"
mkdir -p "$(dirname "$KEEPALIVE_LOG")"

health_response="$(
  curl --fail --silent --show-error --max-time 3 \
    --unix-socket "$SOCKET_PATH" \
    http://localhost/api/health 2>/dev/null || true
)"

if [[ "$health_response" == *'"ok":true'* ]]; then
  printf '[%s] POS backend is healthy.\n' "$(date)" >> "$KEEPALIVE_LOG"
  exit 0
fi

printf '[%s] POS backend is unresponsive; restarting the saved PM2 process.\n' "$(date)" >> "$KEEPALIVE_LOG"
rm -f -- "$SOCKET_PATH"

if ! pm2 restart spos-backend --update-env >/dev/null 2>&1; then
  cd "$BACKEND_DIR"
  pm2 start server.js --name spos-backend --time >/dev/null
fi
pm2 save >/dev/null
