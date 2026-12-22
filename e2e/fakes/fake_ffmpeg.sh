#!/usr/bin/env bash
# 테스트용 ffmpeg: -version 응답, 마지막 인자(출력 wav)를 만든다
[ "$1" = "-version" ] && { echo "ffmpeg fake"; exit 0; }
for a; do last=$a; done; printf 'RIFF' > "$last"
