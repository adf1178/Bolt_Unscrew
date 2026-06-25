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
//   EVAL_GUARD=1   enable eval-only no-op/stall termination; does not feed hints to the agent
//   NOOP_REPEAT_LIMIT=3  terminate after N no-op actions in the same outcome state
//   TOTAL_NOOP_LIMIT=10  terminate after N total no-op actions in the episode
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
const EVAL_GUARD = env.EVAL_GUARD === '1';
const NOOP_REPEAT_LIMIT = Math.max(1, parseInt(env.NOOP_REPEAT_LIMIT || '3', 10));
const TOTAL_NOOP_LIMIT = Math.max(1, parseInt(env.TOTAL_NOOP_LIMIT || '10', 10));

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
const initialState = await snap();
console.log(JSON.stringify(initialState, null, 2));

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

// Eval-only outcome signature: intentionally excludes step, stability and
// physics drift. This is used only by the harness to classify no-op/repeated
// no-op actions after the game reports a stable outcome. It is not sent back
// to the agent and it does not mask, replace or block actions.
const outcomeSignature = (s) => JSON.stringify({
    view: s.view,
    bolt: s.bolt && {
        level: s.bolt.level,
        complete: s.bolt.complete,
        boardsTotal: s.bolt.boardsTotal,
        boardsExited: s.bolt.boardsExited,
        selectedAnchorId: s.bolt.selectedAnchorId ?? null,
        anchors: (s.bolt.anchors || []).map(a => [a.id, !!a.hasBolt]),
        boards: (s.bolt.boards || []).map(b => [b.id, !!b.exited]),
    },
    truck: s.truck && {
        level: s.truck.level,
        complete: s.truck.complete,
        trucksTotal: s.truck.trucksTotal,
        trucksRemoved: s.truck.trucksRemoved,
        trucks: (s.truck.trucks || []).map(t => [t.id, !!t.removed]),
    },
});

const metrics = {
    steps_observed: 0,
    outcome_changes: 0,
    noop_steps: 0,
    same_state_noop_streak: 0,
    max_same_state_noop_streak: 0,
    termination_reason: null,
};

const printMetrics = () => {
    console.log('\n--- eval harness metrics ---');
    console.log(JSON.stringify(metrics, null, 2));
};

let lastClassifiedStep = initialState.step ?? 0;
let lastClassifiedOutcomeSig = outcomeSignature(initialState);
let lastNoopOutcomeSig = '';
let metricsPrinted = false;

const classifyStableActionDelta = (s) => {
    const step = s.step ?? 0;
    if (!s.outcome_stable || step <= lastClassifiedStep) return false;

    const stepDelta = step - lastClassifiedStep;
    const outSig = outcomeSignature(s);
    metrics.steps_observed += stepDelta;

    if (outSig === lastClassifiedOutcomeSig) {
        metrics.noop_steps += stepDelta;
        if (outSig === lastNoopOutcomeSig) {
            metrics.same_state_noop_streak += stepDelta;
        } else {
            lastNoopOutcomeSig = outSig;
            metrics.same_state_noop_streak = stepDelta;
        }
        metrics.max_same_state_noop_streak = Math.max(
            metrics.max_same_state_noop_streak,
            metrics.same_state_noop_streak,
        );
    } else {
        metrics.outcome_changes += 1;
        metrics.same_state_noop_streak = 0;
        lastNoopOutcomeSig = '';
        lastClassifiedOutcomeSig = outSig;
    }

    lastClassifiedStep = step;

    if (EVAL_GUARD && metrics.same_state_noop_streak >= NOOP_REPEAT_LIMIT) {
        metrics.termination_reason = 'repeated_noop';
    } else if (EVAL_GUARD && metrics.noop_steps >= TOTAL_NOOP_LIMIT) {
        metrics.termination_reason = 'stalled_noop_budget';
    }

    return true;
};

const closeWithMetrics = async (code = 0) => {
    if (!metricsPrinted) {
        metricsPrinted = true;
        printMetrics();
    }
    await browser.close();
    exit(code);
};

process.on('SIGINT', () => {
    closeWithMetrics(130).catch(() => exit(130));
});

let lastSig = '';
while (true) {
    const s = await snap();
    classifyStableActionDelta(s);
    const sig = signature(s);
    if (sig !== lastSig) {
        lastSig = sig;
        const stamp = new Date().toISOString().slice(11, 23);
        console.log(`\n[${stamp}] step=${s.step} view=${s.view} stable=${s.outcome_stable} quiet=${s.physics_quiet} moving=${s.moving_bodies}`);
        if (s.bolt)  console.log(`  bolt:  L${s.bolt.level} exited ${s.bolt.boardsExited}/${s.bolt.boardsTotal} sel=${s.bolt.selectedAnchorId ?? '-'} complete=${s.bolt.complete}`);
        if (s.truck) console.log(`  truck: L${s.truck.level} removed ${s.truck.trucksRemoved}/${s.truck.trucksTotal} complete=${s.truck.complete}`);
        if (metrics.steps_observed > 0) {
            console.log(`  eval: steps=${metrics.steps_observed} noop=${metrics.noop_steps} streak=${metrics.same_state_noop_streak}`);
        }
    }
    if (metrics.termination_reason) {
        console.error(`[eval-guard] terminating: ${metrics.termination_reason}`);
        await closeWithMetrics(3);
    }
    await new Promise(r => setTimeout(r, POLL_MS));
}
