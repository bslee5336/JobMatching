#!/usr/bin/env bash
# 테스트용 whisper-cli: -of <base> 를 받아 base.json 을 쓴다
while [ $# -gt 0 ]; do [ "$1" = "-of" ] && base=$2; shift; done
cat > "$base.json" <<'J'
{"result":{"language":"ko"},"transcription":[{"offsets":{"from":0,"to":2500},"text":" 안녕하십니까."},{"offsets":{"from":2500,"to":6000},"text":" CNC 3년 경력이 있습니다."},{"offsets":{"from":6000,"to":7000},"text":" [음악]"}]}
J
