# Web Runtime Hooks

Web export exposes a small JavaScript API at `window.BoltGame`. It is designed for model-training and test-harness code that injects or evaluates JavaScript while the Godot Web build is running.

## Build Target

- Godot preset: `Web`
- Default output: `exports/web/index.html`
- Serve the exported folder through an HTTP server before opening it in a browser.

## JavaScript API

Wait until `window.BoltGame?.ready === true`, then call:

```js
const state = window.BoltGame.getState();
console.log(state.level_number, state.progress);
```

Available methods:

- `getState()` returns a plain JavaScript object.
- `getStateJSON()` returns the same state as a JSON string.
- `getProgress()` returns the current level progress from `0` to `1`.
- `getLevelNumber()` returns the 1-based current level number.
- `restart()` restarts the current level and returns an action result object.
- `goToLevel(levelNumber)` loads a 1-based level number and returns an action result object.
- `moveBolt(sourceAnchorId, targetAnchorId)` performs a legal bolt move if possible and returns an action result object.
- `onEvent(listener)` subscribes to runtime events.
- `postStateToBridge(reason)` posts the current state to `http://127.0.0.1:8011/state`.

The periodic bridge snapshot interval can be set with a URL parameter:

```text
http://127.0.0.1:8010/index.html?bridgeInterval=100
```

The value is in milliseconds. The default is `1000`, and it is clamped to `50` through `60000`.

Action result objects have this shape:

```js
{
  action: "moveBolt",
  ok: true,
  reason: "",
  state: window.BoltGame.getState()
}
```

The state object currently includes:

- `level_index`, `level_number`, `level_count`, `level_title`
- `level_complete`, `progress`
- `boards_exited`, `boards_total`, `boards_remaining`
- `instruction`, `selected_anchor_id`
- `anchors[]`: `id`, position, `has_bolt`, `blocked`
- `boards[]`: `id`, position, rotation, support count, attached anchors, exit state

Example event subscription:

```js
window.BoltGame.onEvent((event) => {
  console.log(event.type, event.state.progress, event.extra);
});
```

Current event types:

- `ready`
- `level_loaded`
- `bolt_moved`
- `board_exited`
- `level_complete`

For the complete export/play/inspection workflow, see [`docs/web-build-play-inspect.md`](/Users/macbook/Desktop/projects/bolt/docs/web-build-play-inspect.md).
