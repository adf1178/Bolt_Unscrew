#!/usr/bin/env node
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { getTruckEscape2Levels } from '../assets/scripts/data/TruckEscape2Data.ts';
import { TruckEscape2BoardModel } from '../assets/scripts/game/TruckEscape2BoardModel.ts';

const url = process.argv[2] || 'http://127.0.0.1:8795';
const easyLevels = getTruckEscape2Levels('easy');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 540, height: 960 } });
page.setDefaultTimeout(12000);
const browserErrors = [];

page.on('pageerror', (error) => browserErrors.push(error.message));
page.on('console', (message) => {
    if (message.type() === 'error') browserErrors.push(message.text());
});

const state = () => page.evaluate(() => globalThis.__game.getState());
const truck2 = () => page.evaluate(() => globalThis.__game.getState().truck2);
const vehicle = async (id) => (await truck2()).vehicles.find((item) => item.id === id);

async function drag(x1, y1, x2, y2) {
    await page.mouse.move(x1, y1);
    await page.mouse.down();
    await page.mouse.move(x2, y2, { steps: 14 });
    await page.mouse.up();
    await page.waitForTimeout(240);
}

async function openDifficulty() {
    await page.waitForTimeout(120);
    await page.mouse.click(270, 570);
    await page.waitForFunction(() => globalThis.__game.getState().view === 'truck2-difficulty');
}

async function startMode(y, difficulty) {
    await page.mouse.click(270, y);
    await page.waitForFunction(
        (mode) => globalThis.__game.getState().view === 'truck2'
            && globalThis.__game.getState().truck2?.difficulty === mode
            && globalThis.__game.getState().truck2?.level === 1,
        difficulty,
    );
}

function vehicleScreenPosition(level, spec, stateValue) {
    const cell = 450 / level.cols;
    const boardHeight = cell * level.rows;
    const centerCol = stateValue.col + (spec.orientation === 'horizontal' ? (spec.length - 1) / 2 : 0);
    const centerRow = stateValue.row + (spec.orientation === 'vertical' ? (spec.length - 1) / 2 : 0);
    const localX = -225 + (centerCol + 0.5) * cell;
    const localY = boardHeight / 2 - (centerRow + 0.5) * cell;
    return { x: 270 + localX, y: 462 - localY, cell };
}

async function solveThroughUi(level) {
    const model = new TruckEscape2BoardModel(level);
    let moveCount = 0;
    while (!model.isComplete() && moveCount < 40) {
        const hint = model.findHintMove();
        assert.ok(hint, `${level.id} should have a UI solution`);
        const spec = model.getSpec(hint.vehicleId);
        const before = { ...model.getState(hint.vehicleId) };
        const from = vehicleScreenPosition(level, spec, before);
        const to = {
            x: from.x + (spec.orientation === 'horizontal' ? hint.delta * from.cell : 0),
            y: from.y + (spec.orientation === 'vertical' ? hint.delta * from.cell : 0),
        };
        await drag(from.x, from.y, to.x, to.y);
        assert.equal(model.move(hint.vehicleId, hint.delta), true);
        const expected = model.getState(hint.vehicleId);
        const actual = await vehicle(hint.vehicleId);
        assert.equal(actual.row, expected.row, `${level.id} ${hint.vehicleId} row after drag`);
        assert.equal(actual.col, expected.col, `${level.id} ${hint.vehicleId} col after drag`);
        moveCount++;
    }
    assert.equal(model.isComplete(), true, `${level.id} model solution completes`);
    await page.waitForFunction(() => globalThis.__game.getState().truck2?.complete === true);
    await page.waitForTimeout(650);
    return moveCount;
}

try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.__game, null, { timeout: 15000 });
    await openDifficulty();
    await startMode(315, 'easy');

    let snapshot = await truck2();
    assert.equal(snapshot.level, 1, '点击简单模式必须直接从第 1 关开始');
    assert.equal(snapshot.levelCount, 10);

    // 初始界面没有可跳关按钮；点击旧按钮位置不能直接进入第 2 关。
    await page.mouse.click(382, 110);
    await page.waitForTimeout(120);
    assert.equal((await truck2()).level, 1);

    assert.deepEqual(snapshot.controls, { exit: true, restart: true, bottom: false });

    // 基础碰撞、边界夹紧，以及「底部控件已移除 / 顶部重来可用」回归。
    await drag(360, 462, 360, 282);
    assert.equal((await vehicle('blue_sedan')).row, 2);
    await drag(270, 237, 40, 237);
    assert.equal((await vehicle('sand_semi')).col, 0);
    await page.mouse.click(65, 863);
    await page.waitForTimeout(120);
    assert.equal((await vehicle('sand_semi')).col, 0, '旧撤销区域必须不再响应');
    await page.mouse.click(475, 863);
    await page.waitForTimeout(120);
    assert.equal((await truck2()).hintTokens, 1, '旧提示区域必须不再响应');

    await page.mouse.click(488, 89);
    await page.waitForTimeout(250);
    assert.equal((await vehicle('sand_semi')).col, 1);
    assert.equal((await vehicle('blue_sedan')).row, 2);
    assert.equal((await truck2()).historyLength, 0);

    const solvedMoves = [];
    for (const level of easyLevels) {
        snapshot = await truck2();
        assert.equal(snapshot.level, level.levelNumber, `${level.id} must be reached sequentially`);
        assert.equal(snapshot.cols, level.cols);
        assert.equal(snapshot.rows, level.rows);
        assert.equal(snapshot.vehicles.length, level.vehicles.length);
        assert.equal(snapshot.blockers.length, level.blockers?.length ?? 0);
        await page.screenshot({ path: `.omx/truck2-level-${level.levelNumber}.png` });
        solvedMoves.push(await solveThroughUi(level));

        if (level.levelNumber < easyLevels.length) {
            // 只有通关层出现后，点击“下一关”才进入下一关。
            await page.mouse.click(182, 552);
            await page.waitForFunction(
                (next) => globalThis.__game.getState().truck2?.level === next
                    && globalThis.__game.getState().truck2?.complete === false,
                level.levelNumber + 1,
            );
        }
    }

    // 最后一关通关后“再玩一次”仍停留在第 10 关，不会越界。
    await page.mouse.click(182, 552);
    await page.waitForFunction(() => globalThis.__game.getState().truck2?.level === 10
        && globalThis.__game.getState().truck2?.complete === false);

    // 返回难度页，再进入困难模式也必须从其第 1 关开始。
    await page.mouse.click(52, 89);
    await page.waitForFunction(() => globalThis.__game.getState().view === 'truck2-difficulty');
    await startMode(595, 'hard');
    assert.equal((await truck2()).level, 1);
    await page.mouse.click(475, 863);
    await page.waitForTimeout(100);
    assert.equal((await truck2()).hintTokens, 1);

    assert.deepEqual(browserErrors, []);
    console.log(`Truck Escape 2 linear-flow e2e passed. Solved moves: ${solvedMoves.join(', ')}`);
    console.log(JSON.stringify(await state(), null, 2));
} finally {
    await browser.close();
}
