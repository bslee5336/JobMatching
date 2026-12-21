#!/usr/bin/env bash
# 영상 자막용 whisper.cpp를 사용자 영역에 빌드하고 모델을 받는다 (devsrv-2, 1회).
# 필요: cmake, ffmpeg, g++  → 없으면: sudo apt install -y ffmpeg cmake
# 결과: ~/apps/chaohan/whisper/{whisper.cpp/build/bin/whisper-cli, models/ggml-small.bin}
# 끝나면 .env에 WHISPER_BIN·WHISPER_MODEL을 추가한다 (이미 있으면 그대로 둔다).
set -euo pipefail
APP_DIR=${APP_DIR:-$HOME/apps/chaohan}
W=$APP_DIR/whisper
TAG=${WHISPER_TAG:-v1.9.6}
MODEL=${WHISPER_MODEL_NAME:-small}

for c in cmake ffmpeg g++ git; do command -v "$c" >/dev/null || { echo "필요: $c — sudo apt install -y ffmpeg cmake" >&2; exit 1; }; done
mkdir -p "$W/models"
if [ ! -d "$W/whisper.cpp" ]; then
  git clone --depth 1 --branch "$TAG" https://github.com/ggml-org/whisper.cpp.git "$W/whisper.cpp"
fi
cmake -S "$W/whisper.cpp" -B "$W/whisper.cpp/build" -DCMAKE_BUILD_TYPE=Release -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON >/dev/null
cmake --build "$W/whisper.cpp/build" -j"$(nproc)" --config Release --target whisper-cli
BIN=$W/whisper.cpp/build/bin/whisper-cli
M=$W/models/ggml-$MODEL.bin
if [ ! -s "$M" ]; then
  curl -fL --retry 3 -o "$M.part" "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-$MODEL.bin"
  mv "$M.part" "$M"
fi
"$BIN" --help >/dev/null 2>&1 || { echo "whisper-cli 실행 실패" >&2; exit 1; }
grep -q '^WHISPER_BIN=' "$APP_DIR/.env" || printf 'WHISPER_BIN="%s"\n' "$BIN" >> "$APP_DIR/.env"
grep -q '^WHISPER_MODEL=' "$APP_DIR/.env" || printf 'WHISPER_MODEL="%s"\n' "$M" >> "$APP_DIR/.env"
echo "✓ whisper 준비: $BIN · $M"
