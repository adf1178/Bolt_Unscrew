#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GODOT_BIN="${GODOT_BIN:-/Applications/Godot.app/Contents/MacOS/Godot}"
GODOT_VERSION="$("$GODOT_BIN" --version | head -n 1 | cut -d. -f1-3).stable"
TEMPLATE_DIR="${GODOT_TEMPLATE_DIR:-$HOME/Library/Application Support/Godot/export_templates/$GODOT_VERSION}"
WEB_TEMPLATE_ZIP="$TEMPLATE_DIR/web_nothreads_release.zip"
OUT_DIR="${1:-$ROOT_DIR/exports/web}"
PROJECT_NAME="bolt"
EXECUTABLE_NAME="index"

if [[ ! -x "$GODOT_BIN" ]]; then
  echo "Godot binary not found: $GODOT_BIN" >&2
  exit 1
fi

if [[ ! -f "$WEB_TEMPLATE_ZIP" ]]; then
  echo "Missing Web export template: $WEB_TEMPLATE_ZIP" >&2
  echo "Install Godot export templates for $GODOT_VERSION first." >&2
  exit 1
fi

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"

"$GODOT_BIN" --headless --path "$ROOT_DIR" --export-pack Web "$OUT_DIR/$EXECUTABLE_NAME.pck"

TMP_TEMPLATE_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_TEMPLATE_DIR"' EXIT
unzip -q "$WEB_TEMPLATE_ZIP" -d "$TMP_TEMPLATE_DIR"

cp "$TMP_TEMPLATE_DIR/godot.js" "$OUT_DIR/$EXECUTABLE_NAME.js"
cp "$TMP_TEMPLATE_DIR/godot.wasm" "$OUT_DIR/$EXECUTABLE_NAME.wasm"
cp "$TMP_TEMPLATE_DIR/godot.audio.worklet.js" "$OUT_DIR/$EXECUTABLE_NAME.audio.worklet.js"
cp "$TMP_TEMPLATE_DIR/godot.audio.position.worklet.js" "$OUT_DIR/$EXECUTABLE_NAME.audio.position.worklet.js"

export OUT_DIR PROJECT_NAME EXECUTABLE_NAME TMP_TEMPLATE_DIR
node <<'NODE'
const fs = require('node:fs');
const path = require('node:path');

const outDir = process.env.OUT_DIR;
const executableName = process.env.EXECUTABLE_NAME;
const projectName = process.env.PROJECT_NAME;

const templatePath = path.join(process.env.TMP_TEMPLATE_DIR || '', 'godot.html');
let html = fs.readFileSync(templatePath, 'utf8');

const fileSizes = {};
for (const file of fs.readdirSync(outDir)) {
  fileSizes[file] = fs.statSync(path.join(outDir, file)).size;
}

const config = {
  args: [],
  canvasResizePolicy: 2,
  executable: executableName,
  experimentalVK: false,
  fileSizes,
  focusCanvas: true,
  gdextensionLibs: [],
  mainPack: `${executableName}.pck`,
  persistentDrops: false,
  serviceWorker: '',
};

html = html
  .replaceAll('$GODOT_PROJECT_NAME', projectName)
  .replaceAll('$GODOT_SPLASH_COLOR', '#000000')
  .replaceAll('$GODOT_SPLASH_CLASSES', 'show-image--false fullsize--false use-filter--false')
  .replaceAll('$GODOT_SPLASH', '')
  .replaceAll('$GODOT_HEAD_INCLUDE', '')
  .replaceAll('$GODOT_URL', `${executableName}.js`)
  .replaceAll('$GODOT_CONFIG', JSON.stringify(config))
  .replaceAll('$GODOT_THREADS_ENABLED', 'false');

fs.writeFileSync(path.join(outDir, 'index.html'), html);
NODE

echo "Web export written to $OUT_DIR/index.html"
