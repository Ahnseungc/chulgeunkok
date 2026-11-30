#!/usr/bin/env bash
# README 구조도·ERD PNG 를 다시 만든다. 사용: docs/readme/src/render.sh [이름 ...]
# 각 HTML 의 <body data-height> (schema 는 data-height-N) 가 캡처 높이(CSS px). 2배율로 2400px 폭 PNG 를 만든다.
set -euo pipefail

cd "$(dirname "$0")"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
PORT=8767
WIDTH=1200
SCALE=2

python3 -m http.server "$PORT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER' EXIT
sleep 1

names=("$@")
[ ${#names[@]} -eq 0 ] && names=(architecture erd schema-1 schema-2 schema-3)

for name in "${names[@]}"; do
  # schema-N → schema.html?part=N, 높이는 data-height-N
  page="$name.html"; attr="data-height"
  if [[ "$name" =~ ^(.+)-([0-9]+)$ ]]; then
    page="${BASH_REMATCH[1]}.html?part=${BASH_REMATCH[2]}"; attr="data-height-${BASH_REMATCH[2]}"
  fi
  height=$(grep -o "$attr=\"[0-9]*\"" "${page%%\?*}" | head -1 | sed -E 's/.*="([0-9]+)"/\1/')
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars \
    --force-device-scale-factor="$SCALE" --window-size="$WIDTH,$height" \
    --virtual-time-budget=6000 --default-background-color=00000000 \
    --screenshot="../$name.png" "http://localhost:$PORT/$page" >/dev/null 2>&1
  echo "docs/readme/$name.png"
done
