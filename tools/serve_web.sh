#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${1:-8010}"
OUT_DIR="$ROOT_DIR/exports/web"

if [[ ! -f "$OUT_DIR/index.html" ]]; then
  echo "Web export not found at $OUT_DIR/index.html" >&2
  echo "Run tools/export_web.sh first." >&2
  exit 1
fi

echo "Serving Web build at http://127.0.0.1:$PORT/index.html"
python3 -m http.server "$PORT" --directory "$OUT_DIR"
