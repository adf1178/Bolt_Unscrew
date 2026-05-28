#!/usr/bin/env node
// Playwright probe for GameInspector.
//
// Usage:
//   node tools/inspect.mjs                          # http://localhost:7456 (Cocos Preview)
//   node tools/inspect.mjs http://host:port         # custom URL (e.g. served build)
//
// Env vars:
//   HEADLESS=1     run browser headless
//   WATCH=0        print once and exit; default is keep tab open and print on state change
//   POLL_MS=250    poll interval in ms (only used when WATCH=1)
//
// Prereqs (one time):
//   npm i -D playwright
//   npx playwright install chromium

import { argv, env, exit } from 'node:process';

let chromium;
try {
    ({ chromium } = await import('playwright'));
} catch (_) {
    console.error('Missing dependency: playwright. Install with:');
    console.error('  npm i -D playwright && npx playwright install chromium');
    exit(1);
}

const URL_ = argv[2] || 'http://localhost:7456';
const HEADLESS = env.HEADLESS === '1';
const WATCH = env.WATCH !== '0';
const POLL_MS = Math.max(50, parseInt(env.POLL_MS || '250', 10));

const browser = await chromium.launch({ headless: HEADLESS });
const ctx = await browser.newContext({ viewport: { width: 540, height: 960 } });
const page = await ctx.newPage();

page.on('console', m => {
    const t = m.type();
    if (t === 'error' || t === 'warning') console.error(`[browser:${t}] ${m.text()}`);
});
page.on('pageerror', e => console.error('[browser:pageerror]', e.message));

console.error(`→ navigating to ${URL_}`);
await page.goto(URL_, { waitUntil: 'domcontentloaded' });

try {
    await page.waitForFunction(() => typeof globalThis.__game !== 'undefined', null, { timeout: 15000 });
} catch (_) {
    console.error('Timed out waiting for window.__game.');
    console.error('Check:');
    console.error('  • Cocos build is from this branch (GameInspector.ts present in assets/scripts/game/)');
    console.error('  • The page actually loaded the game (not a 404 / blank index)');
    console.error('  • Try opening DevTools in the launched browser and inspecting');
    await browser.close();
    exit(2);
}

const snap = () => page.evaluate(() => globalThis.__game.getState());

console.log('--- initial state ---');
console.log(JSON.stringify(await snap(), null, 2));

if (!WATCH) {
    await browser.close();
    exit(0);
}

console.error('\nWatching for state changes (Ctrl-C to exit). Click around the game window.\n');

// Lightweight change-detect signature: outcome hash equivalent, but spanning views.
const signature = (s) => JSON.stringify({
    step: s.step,
    view: s.view,
    stable: s.outcome_stable,
    quiet: s.physics_quiet,
    moving: s.moving_bodies,
    bolt: s.bolt && { l: s.bolt.level, exited: s.bolt.boardsExited, total: s.bolt.boardsTotal,
                      sel: s.bolt.selectedAnchorId, complete: s.bolt.complete },
    truck: s.truck && { l: s.truck.level, removed: s.truck.trucksRemoved, total: s.truck.trucksTotal,
                        complete: s.truck.complete },
});

let lastSig = '';
while (true) {
    const s = await snap();
    const sig = signature(s);
    if (sig !== lastSig) {
        lastSig = sig;
        const stamp = new Date().toISOString().slice(11, 23);
        console.log(`\n[${stamp}] step=${s.step} view=${s.view} stable=${s.outcome_stable} quiet=${s.physics_quiet} moving=${s.moving_bodies}`);
        if (s.bolt)  console.log(`  bolt:  L${s.bolt.level} exited ${s.bolt.boardsExited}/${s.bolt.boardsTotal} sel=${s.bolt.selectedAnchorId ?? '-'} complete=${s.bolt.complete}`);
        if (s.truck) console.log(`  truck: L${s.truck.level} removed ${s.truck.trucksRemoved}/${s.truck.trucksTotal} complete=${s.truck.complete}`);
    }
    await new Promise(r => setTimeout(r, POLL_MS));
}
