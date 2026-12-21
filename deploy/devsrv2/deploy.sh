#!/usr/bin/env bash
# devsrv-2 운영 배포 (chaohan.bzcom.vn)
# 커밋된 코드(기본 HEAD)를 새 릴리스 폴더에 빌드 → 마이그레이션 → current 전환 → 재시작 → 상태 확인.
# 상태 확인에 실패하면 이전 릴리스로 되돌린다. 작업 트리의 커밋 안 된 변경은 배포되지 않는다.
#
# 사용: deploy/devsrv2/deploy.sh [git-ref]
set -euo pipefail

APP_DIR=${APP_DIR:-$HOME/apps/chaohan}
NODE_BIN=${NODE_BIN:-$HOME/.nvm/versions/node/v22.24.0/bin}
KEEP=${KEEP:-3}
REF=${1:-HEAD}
export PATH=$NODE_BIN:$PATH

REPO=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
SHA=$(git -C "$REPO" rev-parse --short "$REF")
REL=$APP_DIR/releases/$(date +%Y%m%d-%H%M%S)-$SHA
PREV=$(readlink "$APP_DIR/current" 2>/dev/null || true)

[ -f "$APP_DIR/.env" ] || { echo "없음: $APP_DIR/.env (deploy/README.md 참고)" >&2; exit 1; }
PORT=$(sed -nE 's/^PORT=([0-9]+).*/\1/p' "$APP_DIR/.env"); PORT=${PORT:-3100}

echo "▶ $SHA → $REL"
mkdir -p "$REL"
git -C "$REPO" archive "$REF" | tar -x -C "$REL"
cd "$REL"

# devDependencies(prisma, tsx 등)가 필요하므로 .env(NODE_ENV=production)를 읽기 전에 설치한다
npm ci --no-audit --no-fund --loglevel=error

set -a; . "$APP_DIR/.env"; set +a
NEXT_OUTPUT=standalone npx next build
cp -r .next/static .next/standalone/.next/static
[ -d public ] && cp -r public .next/standalone/public

npx prisma migrate deploy
npm run -s db:seed:knowledge

ln -sfn "$REL" "$APP_DIR/current"

# 백그라운드 작업 타이머 (백업·상태 점검·로컬 AI). 바뀐 유닛 파일만 복사하고 켠다
UNITS=$HOME/.config/systemd/user
mkdir -p "$UNITS"
for u in chaohan-backup chaohan-health chaohan-ai; do
  for ext in service timer; do
    cmp -s "deploy/devsrv2/$u.$ext" "$UNITS/$u.$ext" || cp "deploy/devsrv2/$u.$ext" "$UNITS/$u.$ext"
  done
done
systemctl --user daemon-reload
systemctl --user enable --now chaohan-backup.timer chaohan-health.timer chaohan-ai.timer >/dev/null

systemctl --user restart chaohan-app

for _ in $(seq 1 30); do
  if curl -fs -o /dev/null "http://127.0.0.1:$PORT/vi"; then
    echo "✓ 배포 완료: $SHA (포트 $PORT)"
    ls -1dt "$APP_DIR"/releases/*/ | tail -n +$((KEEP + 1)) | xargs -r rm -rf
    exit 0
  fi
  sleep 1
done

echo "✗ 상태 확인 실패 — 이전 릴리스로 되돌립니다" >&2
journalctl --user -u chaohan-app -n 20 --no-pager >&2 || true
if [ -n "$PREV" ]; then
  ln -sfn "$PREV" "$APP_DIR/current"
  systemctl --user restart chaohan-app
  echo "↩ 복구: $PREV (DB 마이그레이션은 되돌리지 않음)" >&2
fi
exit 1
