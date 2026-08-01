#!/usr/bin/env node
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { getTruckEscape2Levels } from '../assets/scripts/data/TruckEscape2Data.ts';
import { TruckEscape2BoardModel } from '../assets/scripts/game/TruckEscape2BoardModel.ts';

const url = process.argv[2] || 'http://127.0.0.1:8795';
const levels = getTruckEscape2Levels('medium');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
page.setDefaultTimeout(15000);
const browserErrors = [];

page.on('pageerror', (error) => browserErrors.push(error.message));
page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(message.text());
});

const truck2 = () => page.evaluate(() => globalThis.__game.getState().truck2);

async function drag(x1, y1, x2, y2) {
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x2, y2, { steps: 14 });
    await page.mouse.up();
    await page.waitForTimeout(240);
}

function vehicleScreenPosition(level, spec, stateValue) {
    const cell = 450 / level.cols;
    const boardHeight = cell * level.rows;
    const centerCol = stateValue.col + (spec.orientation === 'horizontal' ? (spec.length - 1) / 2 : 0);
    const centerRow = stateValue.row + (spec.orientation === 'vertical' ? (spec.length - 1) / 2 : 0);
    return {
        x: 270 - 225 + (centerCol + 0.5) * cell,
        y: 462 - (boardHeight / 2 - (centerRow + 0.5) * cell),
        cell,
    };
}

async function solveThroughUi(level) {
    const model = new TruckEscape2BoardModel(level);
    let moves = 0;
    while (!model.isComplete() && moves < 40) {
        const hint = model.findHintMove();
        assert.ok(hint, `${level.id} should remain solvable`);
        const spec = model.getSpec(hint.vehicleId);
        const from = vehicleScreenPosition(level, spec, model.getState(hint.vehicleId));
        await drag(
            from.x,
            from.y,
            from.x + (spec.orientation === 'horizontal' ? hint.delta * from.cell : 0),
            from.y + (spec.orientation === 'vertical' ? hint.delta * from.cell : 0),
        );
        assert.equal(model.move(hint.vehicleId, hint.delta), true);
        const actual = (await truck2()).vehicles.find((item) => item.id === hint.vehicleId);
        const expected = model.getState(hint.vehicleId);
        assert.equal(actual.row, expected.row, `${level.id} ${hint.vehicleId} row`);
        assert.equal(actual.col, expected.col, `${level.id} ${hint.vehicleId} col`);
        moves++;
    }
    assert.equal(model.isComplete(), true, `${level.id} model completes`);
    await page.waitForFunction(() => globalThis.__game.getState().truck2?.complete === true);
    await page.waitForTimeout(650);
    return moves;
}

try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.__game, null, { timeout: 15000 });
    await page.waitForTimeout(120);
    await page.mouse.click(270, 570);
    await page.waitForFunction(() => globalThis.__game.getState().view === 'truck2-difficulty');
    await page.mouse.click(270, 455);
    await page.waitForFunction(() => globalThis.__game.getState().truck2?.difficulty === 'medium'
        && globalThis.__game.getState().truck2?.level === 1);

    // 无选关入口，必须从中等模式第 1 关开始并逐关通关。
    assert.equal((await truck2()).levelCount, 10);
    const moveCounts = [];
    for (const level of levels) {
        const snapshot = await truck2();
        assert.equal(snapshot.level, level.levelNumber);
        assert.equal(snapshot.cols, level.cols);
        assert.equal(snapshot.rows, level.rows);
        assert.equal(snapshot.vehicles.length, level.vehicles.length);
        assert.equal(snapshot.blockers.length, level.blockers?.length ?? 0);
        await page.screenshot({ path: `.omx/truck2-medium-level-${level.levelNumber}.png` });
        moveCounts.push(await solveThroughUi(level));
        if (level.levelNumber < levels.length) {
            await page.mouse.click(182, 552);
            await page.waitForFunction(
                (next) => globalThis.__game.getState().truck2?.level === next
                    && globalThis.__game.getState().truck2?.complete === false,
                level.levelNumber + 1,
            );
        }
    }

    assert.deepEqual(browserErrors, []);
    console.log(`Truck Escape 2 medium e2e passed. Solved moves: ${moveCounts.join(', ')}`);
} finally {
    await browser.close();
}
