#!/usr/bin/env bash
# devsrv-2 일일 백업: DB(논리 백업) + DATA_DIR(영상·서류) 스냅샷. 14일 보관.
# 실행: chaohan-backup.timer (매일 03:30) 또는 직접 deploy/devsrv2/backup.sh
# 결과: ~/apps/chaohan/backups/{db-<시각>.jsonl.gz, data-<시각>/, last.json}
set -euo pipefail

APP_DIR=${APP_DIR:-$HOME/apps/chaohan}
NODE_BIN=${NODE_BIN:-$HOME/.nvm/versions/node/v22.24.0/bin}
KEEP_DAYS=${KEEP_DAYS:-14}
BK=${BACKUP_DIR:-$APP_DIR/backups}
export PATH=$NODE_BIN:$PATH
TS=$(date +%Y%m%d-%H%M%S)
mkdir -p "$BK" && chmod 700 "$BK"

status() { # status ok|fail 메시지
  printf '{"ok":%s,"at":"%s","message":"%s","db":"%s","dbBytes":%s}\n' "$1" "$(date -Iseconds)" "$2" "${DB_FILE:-}" "${DB_BYTES:-0}" > "$BK/last.json.tmp"
  mv "$BK/last.json.tmp" "$BK/last.json"
}
trap 'status false "backup failed (line $LINENO)"' ERR

set -a; . "$APP_DIR/.env"; set +a
cd "$APP_DIR/current"

# 1) DB
DB_FILE="db-$TS.jsonl.gz"
npx tsx scripts/db-backup.ts "$BK/$DB_FILE.part" >/dev/null
mv "$BK/$DB_FILE.part" "$BK/$DB_FILE"
DB_BYTES=$(stat -c %s "$BK/$DB_FILE")

# 2) 파일: 바뀌지 않은 파일은 이전 스냅샷과 하드링크로 공유 (공간 절약)
DATA=${DATA_DIR:-$APP_DIR/data}
if [ -d "$DATA" ]; then
  PREV=$(ls -1dt "$BK"/data-*/ 2>/dev/null | head -1 || true)
  rsync -a --delete --exclude 'videos/tmp/' --exclude 'models/' ${PREV:+--link-dest="$PREV"} "$DATA/" "$BK/data-$TS/"
fi

# 3) 보관 기간 지난 것 정리
find "$BK" -maxdepth 1 -name 'db-*.jsonl.gz' -mtime +"$KEEP_DAYS" -delete
find "$BK" -maxdepth 1 -type d -name 'data-*' -mtime +"$KEEP_DAYS" -exec rm -rf {} +

status true "ok"
echo "✓ backup $TS ($DB_BYTES bytes)"
