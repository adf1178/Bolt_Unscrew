# Web Build, Play, and State Inspection

This document is the full workflow for exporting the Godot game to Web, playing it in a browser, and inspecting runtime game state while the game is being played.

## What Runs Where

The Web game has two pieces:

- The Godot Web build, served from `exports/web`.
- An optional local state bridge on `127.0.0.1:8011`.

The game itself already exposes `window.BoltGame` inside the browser. It also posts snapshots of that state to the local bridge at a configurable interval when the bridge is running.

The bridge remains a separate local process because a normal browser page cannot open a listening TCP/HTTP port or start a local server. That is a browser sandbox rule. The client-side reporting code is integrated into the game; the server-side receiver has to live outside the Web page, either as this Node script, a training harness process, or a future desktop/native wrapper.

## Prerequisites

- Godot installed at `/Applications/Godot.app/Contents/MacOS/Godot`, or set `GODOT_BIN`.
- Godot Web export templates installed for the same Godot version.
- Node.js for the inspection tools.
- Python 3 for the static Web server.

If export templates are missing, install them from Godot's export template manager or set `GODOT_TEMPLATE_DIR` to a directory containing `web_nothreads_release.zip`.

## 1. Export Web Build

From the repo root:

```bash
tools/export_web.sh
```

Default output:

```text
exports/web/index.html
exports/web/index.js
exports/web/index.wasm
exports/web/index.pck
```

The export script is the canonical project command. It uses Godot to pack project resources, then combines the pack with the official Godot Web template. Re-run it after changing GDScript, scenes, assets, fonts, or runtime hooks.

Optional custom output path:

```bash
tools/export_web.sh /tmp/bolt-web
```

## 2. Start the Game Web Server

In one terminal:

```bash
tools/serve_web.sh
```

This serves:

```text
http://127.0.0.1:8010/index.html
```

Equivalent manual command:

```bash
python3 -m http.server 8010 --directory exports/web
```

Keep this terminal running while playing. If you change and re-export the Web build, refresh the browser page.

## 3. Start the State Bridge

In a second terminal:

```bash
node tools/state_bridge.mjs
```

The bridge listens at:

```text
http://127.0.0.1:8011/state
```

Keep this terminal running if you want browser-independent state inspection. The game page sends snapshots to it at the configured interval and also after major game events.

If the bridge starts after the game page is already open, it should begin receiving snapshots on the next interval. If it does not, refresh the game page.

## 4. Open and Play

Open the game in any browser:

```text
http://127.0.0.1:8010/index.html
```

Chrome, Safari, and Edge are all fine for normal play. Remote debugging is not required when using the local state bridge.

The state bridge snapshot interval is configurable from the URL:

```text
http://127.0.0.1:8010/index.html?bridgeInterval=100
```

`bridgeInterval` is in milliseconds. The default is `1000`. Values are clamped to `50` through `60000` milliseconds. Major game events such as level load, bolt move, board exit, and level complete are posted immediately regardless of the snapshot interval.

## 5. Inspect Current State

In any terminal, run:

```bash
node tools/inspect_web_state.mjs
```

This prints a human-readable summary with tables for anchors and boards.

Raw JSON:

```bash
node tools/inspect_web_state.mjs --json
```

Auto-refresh:

```bash
node tools/inspect_web_state.mjs --watch=1000
```

Direct HTTP read:

```bash
curl http://127.0.0.1:8011/state
```

## State Shape

The important top-level fields are:

- `level_number`: current level, 1-based.
- `level_index`: current level, 0-based.
- `level_count`: total level count.
- `level_title`: current level title.
- `progress`: current level progress from `0` to `1`.
- `boards_exited`, `boards_total`, `boards_remaining`.
- `level_complete`.
- `selected_anchor_id`.
- `instruction`.
- `anchors`: anchor ids, positions, bolt occupancy, and blocked state.
- `boards`: board ids, positions, rotation, support count, attached anchors, and exit state.

Example:

```json
{
  "level_number": 1,
  "level_title": "第1关：入门",
  "progress": 0,
  "boards_exited": 0,
  "boards_total": 1
}
```

Current `progress` is defined as:

```text
boards_exited / boards_total
```

## Browser Console Inspection

If you are already in DevTools Console on the game page:

```js
window.BoltGame.getState()
```

Or paste:

```js
// tools/browser_state_snippet.js
```

The snippet prints a compact summary plus `anchors` and `boards` tables.

## Actions from JavaScript

The Web runtime can also trigger game actions:

```js
window.BoltGame.goToLevel(2)
window.BoltGame.restart()
window.BoltGame.moveBolt("a1", "a2")
```

Each action returns:

```js
{
  action: "moveBolt",
  ok: true,
  reason: "",
  state: window.BoltGame.getState()
}
```

For automated training and testing, prefer reading state through `inspect_web_state.mjs` or `GET /state`, and call actions through injected JavaScript in the browser runtime.

## Why the Bridge Is Separate

It is tempting to put everything into the game, but only half of this can live inside a Web game:

- Integrated into the game: `window.BoltGame`, state serialization, action hooks, event hooks, periodic `fetch()` to the bridge.
- Separate process: the local HTTP server that receives and stores the latest state.

A WebAssembly/Web browser game cannot bind `127.0.0.1:8011` and wait for outside scripts to connect. It can only make outgoing requests. Keeping the bridge separate also mirrors the future training setup: the harness owns observation collection, logging, policy calls, and test orchestration; the game only exposes state and accepts actions.

If we later package the game inside Electron, Tauri, a native shell, or a training runner, the bridge can be embedded into that host process. For a plain Web export opened in a browser, a separate bridge process is the clean and portable option.

## Troubleshooting

If `inspect_web_state.mjs` says `no_state_yet`:

- Make sure `node tools/state_bridge.mjs` is running.
- Make sure the browser opened `http://127.0.0.1:8010/index.html`.
- Refresh the game page after re-exporting.
- Confirm the page is the latest export that includes the state bridge posting logic.

If the game does not load:

- Serve through HTTP, not by double-clicking `index.html`.
- Re-run `tools/export_web.sh`.
- Check that `exports/web/index.wasm` and `exports/web/index.pck` exist.

If fonts render as boxes:

- Re-run `tools/export_web.sh`.
- Refresh the browser page.
- Confirm `fonts/NotoSansCJKsc-Regular.otf` is present in the repo.
