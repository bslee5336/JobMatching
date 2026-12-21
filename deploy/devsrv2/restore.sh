#!/usr/bin/env bash
# 백업에서 운영 DB·파일 복구 (되돌릴 수 없음 — 현재 DB는 이름을 바꿔 보관한다)
# 사용: deploy/devsrv2/restore.sh <db-…jsonl.gz> [data-… 폴더]
# 순서: 앱 중지 → 현재 DB를 kbridge_before_<시각>으로 이름 변경 → 새 kbridge 생성 → 마이그레이션 → 데이터 넣기 → (파일 복구) → 앱 시작
set -euo pipefail
APP_DIR=${APP_DIR:-$HOME/apps/chaohan}
NODE_BIN=${NODE_BIN:-$HOME/.nvm/versions/node/v22.24.0/bin}
export PATH=$NODE_BIN:$PATH
DB_BK=${1:?사용: restore.sh <db 백업 파일> [data 백업 폴더]}
DATA_BK=${2:-}
[ -f "$DB_BK" ] || { echo "없음: $DB_BK" >&2; exit 1; }
read -r -p "운영 DB를 $DB_BK 로 바꿉니다. 현재 DB는 보관됩니다. 계속하려면 RESTORE 입력: " ok
[ "$ok" = "RESTORE" ] || { echo "취소"; exit 1; }

set -a; . "$APP_DIR/.env"; set +a
cd "$APP_DIR/current"
TS=$(date +%Y%m%d%H%M%S)
DBNAME=$(node -e 'console.log(new URL(process.env.DATABASE_URL).pathname.slice(1))')
ADMIN_URL=$(node -e 'const u=new URL(process.env.DATABASE_URL);u.pathname="/postgres";console.log(u.toString())')

systemctl --user stop chaohan-app
DATABASE_URL="$ADMIN_URL" node -e '
const { Client } = require("pg");
(async () => { const c = new Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
  const [db, ts] = process.argv.slice(1);
  await c.query(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`, [db]);
  await c.query(`ALTER DATABASE "${db}" RENAME TO "${db}_before_${ts}"`);
  await c.query(`CREATE DATABASE "${db}"`); await c.end(); })().catch(e => { console.error(e.message); process.exit(1); });
' "$DBNAME" "$TS"
npx prisma migrate deploy
npx tsx scripts/db-restore.ts "$DB_BK" --yes
if [ -n "$DATA_BK" ]; then
  DATA=${DATA_DIR:-$APP_DIR/data}
  mv "$DATA" "${DATA}_before_$TS"
  rsync -a "$DATA_BK/" "$DATA/"
fi
systemctl --user start chaohan-app
echo "✓ 복구 완료. 이전 DB: ${DBNAME}_before_$TS (확인 후 직접 삭제)"
