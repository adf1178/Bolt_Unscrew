#!/usr/bin/env node
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { NUTS_BOLTS_LEVELS } from '../assets/scripts/nuts_bolts/NutsBoltsLevelData.ts';
import { NutsBoltsModel } from '../assets/scripts/nuts_bolts/NutsBoltsModel.ts';

const url = process.argv[2] || 'http://127.0.0.1:8798';
const X_SCALE = 540 / 430;
const Y_SCALE = 960 / 932;
const difficultyClickY = { easy: 260, medium: 385, hard: 510, extreme: 635, nightmare: 760 };
const undoPoint = { x: 54.5 * X_SCALE, y: 852 * Y_SCALE };
const restartPoint = { x: 390 * X_SCALE, y: 82 * Y_SCALE };

function findSolution(level, maxVisited = 200_000) {
    const capacity = level.capacity;
    const stacks = level.bolts.map(item => item.nuts.slice());
    const visited = new Set();
    const path = [];
    let visits = 0;

    const complete = () => stacks.every(stack => stack.length === 0
        || (stack.length === capacity && stack.every(color => color === stack[0])));
    const key = () => stacks.map(stack => stack.join('.')).sort().join('|');
    const visit = (lastSource = -1, lastTarget = -1) => {
        if (complete()) return true;
        const stateKey = key();
        if (visited.has(stateKey)) return false;
        visited.add(stateKey);
        if (++visits > maxVisited) return false;

        const firstEmpty = stacks.findIndex(stack => stack.length === 0);
        const moves = [];
        for (let source = 0; source < stacks.length; source++) {
            const from = stacks[source];
            if (from.length === 0) continue;
            const color = from[from.length - 1];
            let run = 1;
            while (run < from.length && from[from.length - run - 1] === color) run++;
            if (from.length === capacity && run === capacity) continue;

            for (let target = 0; target < stacks.length; target++) {
                if (source === target) continue;
                const to = stacks[target];
                if (to.length >= capacity || (to.length > 0 && to[to.length - 1] !== color)) continue;
                if (to.length === 0 && (target !== firstEmpty || run === from.length)) continue;
                const count = Math.min(run, capacity - to.length);
                let score = to.length > 0 ? 100 : -20;
                if (to.length + count === capacity) score += 60;
                if (count === run) score += 15;
                if (from.length > count && from[from.length - count - 1] !== color) score += 20;
                if (source === lastTarget && target === lastSource) score -= 1000;
                moves.push({ source, target, count, score });
            }
        }
        moves.sort((a, b) => b.score - a.score);
        for (const move of moves) {
            const moved = stacks[move.source].splice(-move.count, move.count);
            stacks[move.target].push(...moved);
            path.push(move);
            if (visit(move.source, move.target)) return true;
            path.pop();
            stacks[move.source].push(...stacks[move.target].splice(-move.count, move.count));
        }
        return false;
    };
    assert.equal(visit(), true, `${level.id} needs an E2E solution`);
    return path.slice();
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
page.setDefaultTimeout(8000);
const browserErrors = [];
page.on('pageerror', error => browserErrors.push(error.message));
page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(message.text());
});

const state = () => page.evaluate(() => globalThis.__game.getState());
const game = () => page.evaluate(() => globalThis.__game.getState().nutsBolts);

async function clickBolt(level, index) {
    const bolt = level.bolts[index];
    const x = bolt.screenX * X_SCALE;
    const y = (bolt.baseBottomY - 12) * Y_SCALE;
    await page.mouse.click(x, y);
}

async function openGameDifficulty() {
    await page.mouse.click(270, 701);
    await page.waitForFunction(() => globalThis.__game.getState().view === 'nuts-bolts-difficulty');
}

async function startDifficulty(difficulty) {
    await page.mouse.click(270, difficultyClickY[difficulty]);
    await page.waitForFunction(mode => {
        const snapshot = globalThis.__game.getState();
        return snapshot.view === 'nuts-bolts'
            && snapshot.nutsBolts?.difficulty === mode
            && snapshot.nutsBolts?.level === 1;
    }, difficulty);
}

async function assertInitialLevel(level) {
    // Let the board-arrival tween settle so captured screenshot geometry is
    // the exact authored layout rather than an intermediate scale frame.
    await page.waitForTimeout(280);
    const snapshot = await game();
    assert.equal(snapshot.difficulty, level.difficulty);
    assert.equal(snapshot.level, level.levelNumber);
    assert.equal(snapshot.capacity, level.capacity);
    assert.equal(snapshot.historyLength, 0);
    assert.equal(snapshot.complete, false);
    assert.deepEqual(snapshot.controls, { exit: true, restart: true, undo: false });
    assert.equal(snapshot.undoAvailable, false);
    assert.equal(snapshot.animation, null);
    assert.deepEqual(snapshot.bolts.map(item => item.nuts), level.bolts.map(item => item.nuts));
    assert.deepEqual(
        snapshot.bolts.map(item => [item.screenX, item.baseBottomY]),
        level.bolts.map(item => [item.screenX, item.baseBottomY]),
    );
}

function findUndoProbe(level) {
    const empty = level.bolts.findIndex(item => item.nuts.length === 0);
    let best = null;
    for (let source = 0; source < level.bolts.length; source++) {
        const stack = level.bolts[source].nuts;
        if (stack.length === 0) continue;
        const color = stack[stack.length - 1];
        let count = 1;
        while (count < stack.length && stack[stack.length - count - 1] === color) count++;
        if (!best || count > best.count) best = { source, target: empty, count };
    }
    return best;
}

async function assertAnimatedUndo(level, alsoRestart = false) {
    const initialStacks = level.bolts.map(item => item.nuts);
    const probe = findUndoProbe(level);
    assert.ok(probe, `${level.id} needs an undo probe`);
    const expected = new NutsBoltsModel(level);
    const expectedMove = expected.move(probe.source, probe.target);
    assert.equal(expectedMove.ok, true);

    await clickBolt(level, probe.source);
    await clickBolt(level, probe.target);
    await page.waitForFunction(() => {
        const snapshot = globalThis.__game.getState().nutsBolts;
        return snapshot?.animation === 'move' && snapshot?.busy === true && snapshot?.historyLength === 1;
    });
    let snapshot = await game();
    assert.equal(snapshot.undoAvailable, true, 'a valid move lights undo immediately');
    assert.equal(snapshot.controls.undo, false, 'undo stays non-interactive during movement');

    await page.waitForFunction(() => {
        const snapshot = globalThis.__game.getState().nutsBolts;
        return snapshot?.animation === null && snapshot?.busy === false && snapshot?.controls.undo === true;
    });
    assert.deepEqual((await game()).bolts.map(item => item.nuts), expected.getStacks());

    await page.mouse.click(undoPoint.x, undoPoint.y);
    await page.waitForFunction(() => globalThis.__game.getState().nutsBolts?.animation === 'undo');
    snapshot = await game();
    assert.equal(snapshot.busy, true);
    assert.equal(snapshot.historyLength, 1, 'history is consumed only after reverse animation');
    assert.equal(snapshot.controls.undo, false);
    assert.deepEqual(snapshot.bolts.map(item => item.nuts), expected.getStacks());

    await page.waitForFunction(() => {
        const snapshot = globalThis.__game.getState().nutsBolts;
        return snapshot?.animation === null && snapshot?.busy === false && snapshot?.historyLength === 0;
    });
    snapshot = await game();
    assert.deepEqual(snapshot.bolts.map(item => item.nuts), initialStacks);
    assert.equal(snapshot.undoAvailable, false);
    assert.equal(snapshot.controls.undo, false);

    if (alsoRestart) {
        await clickBolt(level, probe.source);
        await clickBolt(level, probe.target);
        await page.waitForFunction(() => globalThis.__game.getState().nutsBolts?.busy === false);
        assert.equal((await game()).controls.restart, true);
        await page.mouse.click(restartPoint.x, restartPoint.y);
        await page.waitForFunction(() => {
            const state = globalThis.__game.getState().nutsBolts;
            return state?.historyLength === 0 && state?.busy === false && state?.controls.undo === false;
        });
        assert.deepEqual((await game()).bolts.map(item => item.nuts), initialStacks);
    }
}

async function solveThroughUi(level) {
    const path = findSolution(level);
    const model = new NutsBoltsModel(level);
    for (let index = 0; index < path.length; index++) {
        const move = path[index];
        const before = await game();
        await clickBolt(level, move.source);
        await page.waitForFunction(source => globalThis.__game.getState().nutsBolts?.selectedBolt === source, move.source);
        await clickBolt(level, move.target);

        const modelResult = model.move(move.source, move.target);
        assert.equal(modelResult.ok, true);
        if (model.isComplete()) {
            await page.waitForFunction(levelNumber => {
                const snapshot = globalThis.__game.getState().nutsBolts;
                return snapshot?.level === levelNumber && snapshot?.complete === true;
            }, level.levelNumber);
        } else {
            await page.waitForFunction(({ levelNumber, historyLength }) => {
                const snapshot = globalThis.__game.getState().nutsBolts;
                return snapshot?.level === levelNumber
                    && snapshot?.historyLength === historyLength
                    && snapshot?.busy === false;
            }, { levelNumber: level.levelNumber, historyLength: before.historyLength + 1 });
            assert.deepEqual((await game()).bolts.map(item => item.nuts), model.getStacks());
        }
    }
    assert.equal(model.isComplete(), true);
    return path.length;
}

try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.__game, null, { timeout: 15000 });
    await openGameDifficulty();

    const summaries = [];
    for (const difficulty of ['easy', 'medium', 'hard', 'extreme', 'nightmare']) {
        await startDifficulty(difficulty);
        const levels = NUTS_BOLTS_LEVELS[difficulty];
        for (const level of levels) {
            await assertInitialLevel(level);
            await page.screenshot({ path: `.omx/nuts-bolts-${difficulty}-${level.levelNumber}.png` });
            if (level.levelNumber === 1) await assertAnimatedUndo(level, difficulty === 'easy');
            const moves = await solveThroughUi(level);
            await page.screenshot({ path: `.omx/nuts-bolts-${difficulty}-${level.levelNumber}-complete.png` });
            summaries.push(`${level.id}:${moves}`);
            if (level.levelNumber < levels.length) {
                await page.waitForFunction(nextLevel => {
                    const snapshot = globalThis.__game.getState().nutsBolts;
                    return snapshot?.level === nextLevel && snapshot?.complete === false;
                }, level.levelNumber + 1, { timeout: 5000 });
            }
        }

        await page.mouse.click(48, 84);
        await page.waitForFunction(() => globalThis.__game.getState().view === 'nuts-bolts-difficulty');
        await page.waitForTimeout(80);
    }

    assert.deepEqual(browserErrors, []);
    console.log(`Nuts & Bolts 13-level UI E2E passed: ${summaries.join(', ')}`);
    console.log(JSON.stringify(await state(), null, 2));
} finally {
    await browser.close();
}
