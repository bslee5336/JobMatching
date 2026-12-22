#!/usr/bin/env bash
# 10분마다 (chaohan-ai.timer): 로컬 임베딩 계산 → 영상 자막(Whisper) + 번역·요약
# → 앱 안의 주기 작업(일정 전날 알림, 저장 검색 새 글 알림: POST /api/jobs, .env의 JOBS_SECRET 필요)
# 둘 다 바뀐 것·대기 중인 것만 처리하므로 할 일이 없으면 1초 안에 끝난다.
set -uo pipefail
APP_DIR=${APP_DIR:-$HOME/apps/chaohan}
NODE_BIN=${NODE_BIN:-$HOME/.nvm/versions/node/v22.24.0/bin}
export PATH=$NODE_BIN:$PATH
set -a; . "$APP_DIR/.env"; set +a
cd "$APP_DIR/current"
rc=0
npx tsx scripts/embed.ts || rc=1
npx tsx scripts/transcribe.ts || rc=1
if [ -n "${JOBS_SECRET:-}" ]; then
  curl -fsS -m 120 -X POST -H "x-jobs-secret: $JOBS_SECRET" "http://127.0.0.1:${PORT:-3100}/api/jobs" >/dev/null || rc=1
fi
exit $rc
