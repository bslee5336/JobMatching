#!/usr/bin/env bash
# 5분마다 앱 상태 확인 (chaohan-health.timer). 두 번 연속 실패하면 앱을 다시 시작하고 운영자에게 알린다.
# 백업이 36시간 넘게 성공하지 않았으면 경고만 남긴다.
set -uo pipefail
APP_DIR=${APP_DIR:-$HOME/apps/chaohan}
NODE_BIN=${NODE_BIN:-$HOME/.nvm/versions/node/v22.24.0/bin}
export PATH=$NODE_BIN:$PATH
PORT=$(sed -nE 's/^PORT=([0-9]+).*/\1/p' "$APP_DIR/.env"); PORT=${PORT:-3100}
STATE=$APP_DIR/.health-fails
alert() { (set -a; . "$APP_DIR/.env"; set +a; cd "$APP_DIR/current" && npx tsx scripts/ops-alert.ts "$1") || echo "alert failed: $1" >&2; }

BODY=$(curl -fsS -m 15 "http://127.0.0.1:$PORT/api/health" 2>/dev/null)
if [ $? -eq 0 ]; then
  echo 0 > "$STATE"
  if echo "$BODY" | grep -q '"backupOk":false'; then alert "backup is missing or older than 36h"; fi
  exit 0
fi

FAILS=$(( $(cat "$STATE" 2>/dev/null || echo 0) + 1 ))
echo "$FAILS" > "$STATE"
echo "health check failed ($FAILS)" >&2
if [ "$FAILS" -ge 2 ]; then
  systemctl --user restart chaohan-app
  echo 0 > "$STATE"
  sleep 20
  if curl -fsS -m 15 "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
    alert "app was unhealthy and has been restarted"
  else
    alert "app is down after restart — check journalctl --user -u chaohan-app"
  fi
fi
