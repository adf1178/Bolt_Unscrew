#!/usr/bin/env node

const DEFAULT_PORT = 8011;

const args = new Map();
for (const rawArg of process.argv.slice(2)) {
  const [key, value = 'true'] = rawArg.replace(/^--/, '').split('=', 2);
  args.set(key, value);
}

const port = Number(args.get('port') || process.env.BOLT_STATE_PORT || DEFAULT_PORT);

if (args.has('help')) {
  printHelp();
  process.exit(0);
}

let latest = null;
const recent = [];

const server = (await import('node:http')).createServer(async (req, res) => {
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    writeJson(res, { ok: true, latest_received_at: latest?.received_at || null });
    return;
  }

  if (req.method === 'GET' && req.url === '/state') {
    writeJson(res, latest || { ok: false, reason: 'no_state_yet' });
    return;
  }

  if (req.method === 'GET' && req.url === '/events') {
    writeJson(res, { ok: true, events: recent });
    return;
  }

  if (req.method === 'POST' && req.url === '/state') {
    try {
      const payload = await readJson(req);
      latest = {
        ok: true,
        received_at: new Date().toISOString(),
        reason: payload.reason || '',
        href: payload.href || '',
        title: payload.title || '',
        timestamp: payload.timestamp || null,
        state: payload.state || null,
      };
      recent.push(latest);
      while (recent.length > 50) {
        recent.shift();
      }
      res.writeHead(204);
      res.end();
    } catch (error) {
      writeJson(res, { ok: false, reason: error.message }, 400);
    }
    return;
  }

  writeJson(res, { ok: false, reason: 'not_found' }, 404);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Bolt state bridge listening on http://127.0.0.1:${port}`);
  console.log('Keep this running while you play. Inspect with: node tools/inspect_web_state.mjs --json');
});

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function writeJson(res, body, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body, null, 2));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        reject(new Error('request_too_large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch {
        reject(new Error('invalid_json'));
      }
    });
    req.on('error', reject);
  });
}

function printHelp() {
  console.log(`
Usage:
  node tools/state_bridge.mjs
  node tools/state_bridge.mjs --port=8011

The Web game page posts window.BoltGame state here once per second.
Then run:
  node tools/inspect_web_state.mjs
  node tools/inspect_web_state.mjs --json
`);
}
