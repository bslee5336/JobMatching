#!/usr/bin/env bash
# 10분마다 (chaohan-ai.timer): 로컬 임베딩 계산 → 영상 자막(Whisper) + 번역·요약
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
exit $rc
