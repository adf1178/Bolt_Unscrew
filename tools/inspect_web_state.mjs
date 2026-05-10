#!/usr/bin/env node

const DEFAULT_PORT = 9222;
const DEFAULT_BRIDGE_PORT = 8011;
const DEFAULT_URL_FILTER = '127.0.0.1:8010';

const args = new Map();
for (const rawArg of process.argv.slice(2)) {
  const [key, value = 'true'] = rawArg.replace(/^--/, '').split('=', 2);
  args.set(key, value);
}

const port = Number(args.get('port') || process.env.BOLT_DEBUG_PORT || DEFAULT_PORT);
const bridgePort = Number(args.get('bridge-port') || process.env.BOLT_STATE_PORT || DEFAULT_BRIDGE_PORT);
const urlFilter = args.get('url') || process.env.BOLT_GAME_URL || DEFAULT_URL_FILTER;
const outputJson = args.has('json');
const watchMs = args.has('watch') ? Number(args.get('watch')) : 0;
const devtoolsOnly = args.has('devtools-only');

if (args.has('help')) {
  printHelp();
  process.exit(0);
}

async function main() {
  if (watchMs > 0) {
    for (;;) {
      console.clear();
      await inspectOnce();
      await sleep(watchMs);
    }
  }

  await inspectOnce();
}

async function inspectOnce() {
  if (!devtoolsOnly) {
    const bridgeState = await getBridgeState();
    if (bridgeState?.ok && bridgeState.state) {
      const result = {
        ok: true,
        apiReady: true,
        href: bridgeState.href || `http://127.0.0.1:${bridgePort}/state`,
        title: bridgeState.title || 'Bolt state bridge',
        state: bridgeState.state,
        receivedAt: bridgeState.received_at,
        reason: bridgeState.reason,
      };
      if (outputJson) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        printState(result);
      }
      return;
    }
  }

  const page = await findGamePage();
  const result = await evaluateInPage(page.webSocketDebuggerUrl, `
    (() => {
      const api = window.BoltGame;
      if (!api) {
        return {
          ok: false,
          reason: 'window.BoltGame not found',
          href: location.href,
          title: document.title,
          bodyText: document.body.innerText.slice(0, 500),
        };
      }

      const state = api.getState?.();
      return {
        ok: Boolean(state),
        apiReady: Boolean(api.ready),
        href: location.href,
        title: document.title,
        state,
      };
    })()
  `);

  if (outputJson) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  printState(result);
}

async function findGamePage() {
  let pages;
  try {
    pages = await fetchJson(`http://127.0.0.1:${port}/json/list`);
  } catch (error) {
    throw new Error([
      `Cannot connect to Chrome DevTools on port ${port}.`,
      '',
      'Start Chrome with remote debugging, then play the game in that window:',
      `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --remote-debugging-port=${port} http://127.0.0.1:8010/index.html`,
      '',
      `Original error: ${error.message}`,
    ].join('\n'));
  }

  const page = pages.find((target) => (
    target.type === 'page'
    && target.webSocketDebuggerUrl
    && target.url.includes(urlFilter)
  ));

  if (!page) {
    const visiblePages = pages
      .filter((target) => target.type === 'page')
      .map((target) => `- ${target.title || '(untitled)'} ${target.url}`)
      .join('\n');
    throw new Error([
      `No game page matched url filter "${urlFilter}".`,
      '',
      'Open pages:',
      visiblePages || '(none)',
    ].join('\n'));
  }

  return page;
}

function evaluateInPage(webSocketUrl, expression) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(webSocketUrl);
    let nextId = 0;
    const pending = new Map();
    const timeout = setTimeout(() => {
      ws.close();
      reject(new Error('Timed out while waiting for Chrome DevTools.'));
    }, 10000);

    ws.onopen = () => {
      send('Runtime.enable')
        .then(() => send('Runtime.evaluate', {
          expression,
          awaitPromise: true,
          returnByValue: true,
        }))
        .then((message) => {
          clearTimeout(timeout);
          ws.close();
          if (message.result?.exceptionDetails) {
            reject(new Error(message.result.exceptionDetails.text || 'Runtime evaluation failed.'));
            return;
          }
          resolve(message.result.result.value);
        })
        .catch((error) => {
          clearTimeout(timeout);
          ws.close();
          reject(error);
        });
    };

    ws.onerror = () => {
      clearTimeout(timeout);
      reject(new Error('Chrome DevTools WebSocket failed.'));
    };

    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (!message.id || !pending.has(message.id)) {
        return;
      }
      pending.get(message.id)(message);
      pending.delete(message.id);
    };

    function send(method, params = {}) {
      const id = ++nextId;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((done) => pending.set(id, done));
    }
  });
}

function printState(result) {
  if (!result.ok || !result.state) {
    console.log('BoltGame state is not ready.');
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const s = result.state;
  if (result.receivedAt) {
    console.log(`Received: ${result.receivedAt} (${result.reason || 'snapshot'})`);
  }
  console.log(`Page: ${result.title} (${result.href})`);
  console.log(`Level: ${s.level_number}/${s.level_count} ${s.level_title}`);
  console.log(`Progress: ${formatNumber(s.progress)} (${s.boards_exited}/${s.boards_total} boards exited)`);
  console.log(`Complete: ${s.level_complete}`);
  console.log(`Selected anchor: ${s.selected_anchor_id || '(none)'}`);
  console.log(`Instruction: ${s.instruction}`);

  console.log('\nAnchors');
  console.table(s.anchors.map((anchor) => ({
    id: anchor.id,
    bolt: anchor.has_bolt,
    blocked: anchor.blocked,
    x: formatNumber(anchor.x),
    y: formatNumber(anchor.y),
  })));

  console.log('Boards');
  console.table(s.boards.map((board) => ({
    id: board.id,
    supports: board.support_count,
    anchors: board.attached_anchor_ids.join(','),
    exited: board.has_exited,
    x: formatNumber(board.x),
    y: formatNumber(board.y),
    rotation: formatNumber(board.rotation),
  })));
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }
  return response.json();
}

async function getBridgeState() {
  try {
    return await fetchJson(`http://127.0.0.1:${bridgePort}/state`);
  } catch {
    return null;
  }
}

function formatNumber(value) {
  if (typeof value !== 'number') {
    return value;
  }
  return Number.isInteger(value) ? value : Number(value.toFixed(3));
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function printHelp() {
  console.log(`
Usage:
  node tools/inspect_web_state.mjs
  node tools/inspect_web_state.mjs --json
  node tools/inspect_web_state.mjs --watch=1000

Options:
  --port=9222              Chrome DevTools remote debugging port.
  --url=127.0.0.1:8010    Page URL substring used to find the game tab.
  --json                   Print raw JSON instead of tables.
  --watch=1000             Refresh every N milliseconds until Ctrl-C.
  --bridge-port=8011       Local state bridge port.
  --devtools-only          Skip the local state bridge and use Chrome DevTools.
`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
