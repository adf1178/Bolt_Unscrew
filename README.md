# 工地我最牛 (Cocos Creator)

工地题材的休闲小游戏合集，基于 Cocos Creator 3.8.8 + TypeScript。当前包含两个子游戏：

| 入口 | 玩法 | 实现 |
| --- | --- | --- |
| 螺丝专家 | 移螺丝、拆木条的 Box2D 物理解谜（原 Godot 移植版） | `assets/scripts/game/LevelController.ts` |
| 卡车出库 | 棋盘式对角通行消除小游戏 | `assets/scripts/game/TruckGameController.ts` |

启动后先看到主菜单（`HomePage`），点击对应游戏卡片进入；游戏内右下/顶部都有「主菜单」按钮可返回。

## 关键脚本

| 文件 | 作用 |
| --- | --- |
| [`assets/scripts/game/GameMain.ts`](assets/scripts/game/GameMain.ts) | 启动 bootstrap，路由主菜单与各子游戏 |
| [`assets/scripts/game/HomePage.ts`](assets/scripts/game/HomePage.ts) | 《工地我最牛》主菜单，配置游戏入口列表 |
| [`assets/scripts/game/LevelController.ts`](assets/scripts/game/LevelController.ts) | 螺丝专家关卡控制（原游戏） |
| [`assets/scripts/game/TruckGameController.ts`](assets/scripts/game/TruckGameController.ts) | 卡车出库关卡控制 |
| [`assets/scripts/data/LevelData.ts`](assets/scripts/data/LevelData.ts) | 螺丝专家关卡元数据结构 |
| [`assets/scripts/data/LevelDefinitions.ts`](assets/scripts/data/LevelDefinitions.ts) | 螺丝专家 8 关数据 |
| [`assets/scripts/data/TruckLevelData.ts`](assets/scripts/data/TruckLevelData.ts) | 卡车出库统一元数据结构 |
| [`assets/scripts/data/TruckLevelDefinitions.ts`](assets/scripts/data/TruckLevelDefinitions.ts) | 卡车出库关卡数据 |

## 卡车出库玩法说明

1. 卡车在 `cols × rows` 的网格上摆放，每辆卡车占 **2 个相邻单元**（沿其朝向）：
   - **UP / DOWN** 朝向 → 竖直 1×2 占位（车长在 Y 轴）
   - **LEFT / RIGHT** 朝向 → 水平 2×1 占位（车长在 X 轴）
2. 点击卡车 ⇒ 沿朝向方向扫描到边界，若途中仍有未消除的卡车则被阻挡（卡车会左右抖动以示反馈），否则播放飞出 + 缩小动画并消除。
3. 顶部进度条显示已消除 / 总数比例（圆角条 + 礼物盒尾标），与参考 UI 一致；全部消除即通关。
4. 闲置 5 秒后系统会自动找一辆当前可消除的卡车做高亮（黄色描边圆 + 呼吸缩放）作为提示。
5. 底部三个道具按钮（Remove / Shuffle / Flip）使用对应素材作为视觉占位，点击会显示「暂未开放」提示。

### 关卡元数据结构

底层数据：`TruckLevelData`（连续坐标）。

```ts
interface TruckLevelData {
    title: string;
    instruction?: string;
    fieldWidth: number;
    fieldHeight: number;
    truckLength?: number;   // 车长（沿朝向） = 2 * cellSize
    truckWidth?: number;    // 车宽 ≈ 0.85 * cellSize
    trucks: { id; x; y; color; direction }[];
}
```

写关卡时直接用 `gridLevel(...)` 工具按网格描述（每辆车给 `(col, row, color, direction)`），它会自动编译成 `TruckLevelData`。

### 关卡自动生成（保证可解）

`generateSolvableLevel(title, instruction, cols, rows, cellSize, count, seed)` 用**反向构造法**生成可解关卡：

- 倒着放车：每次放进去的车都是「未来最先消除的」那辆
- 放置约束：新车朝向方向到边界的整条路径上不能有任何已放置车（保证它一开始就能畅通开走）
- 由于已放置车都将「在新车之后」才消除，新车占用的 2 单元落在它们路径上没问题（新车先离场）
- 候选采样按「路径长度越短权重越大」加权，让早放置车（最后消除）尽量靠边界，留更多空间给后续放置

5 个关卡分别生成 10 / 20 / 30 / 40 / 50 辆车（第 x 关 = 10x 辆），网格大小递增，使用确定性随机种子。

## 螺丝专家原说明（保留）

玩法和 Godot 版本一致：



1. 点击有螺丝的锚点选中它
2. 再点一个空位把螺丝转移过去
3. 木条失去支撑后掉出底板下界 → 计入出界
4. 当前关卡所有木条出界即通关，可重玩或进入下一关
5. 共享螺丝（同一颗螺丝固定两块木条）和动态遮挡判定都已实现

## 第一次打开项目

```
# 用 Cocos Dashboard 添加项目，路径选 /Users/macbook/Desktop/projects/bolt_cocos
```

第一次打开 Cocos Creator 会为 `assets/resources/textures/*.png` 自动生成 `.meta`（约 12 张），并对脚本文件建立 UUID。完成后双击 `assets/scenes/main.scene` 即可运行。

> 启动场景是空的：所有 Canvas / Camera / GameRoot 节点都由 [`assets/scripts/game/GameMain.ts`](assets/scripts/game/GameMain.ts) 在 `EVENT_AFTER_SCENE_LAUNCH` 时程序化创建，省去手动拖拽组件。

## 关键脚本

| 文件 | 作用 |
| --- | --- |
| [`assets/scripts/game/GameMain.ts`](assets/scripts/game/GameMain.ts) | 启动 bootstrap，挂载 Canvas / Camera / GameRoot + LevelController |
| [`assets/scripts/game/LevelController.ts`](assets/scripts/game/LevelController.ts) | 关卡加载、点击逻辑、Hinge 关节挂载、出界统计、HUD |
| [`assets/scripts/game/AnchorPoint.ts`](assets/scripts/game/AnchorPoint.ts) | 锚点点击、螺丝显隐、选中高亮、静态支撑刚体 |
| [`assets/scripts/game/BoardPiece.ts`](assets/scripts/game/BoardPiece.ts) | 木条对齐/遮挡判定（世界坐标 ↔ 局部坐标） |
| [`assets/scripts/data/LevelData.ts`](assets/scripts/data/LevelData.ts) | 数据接口 + 通用常量（视口、孔距等） |
| [`assets/scripts/data/LevelDefinitions.ts`](assets/scripts/data/LevelDefinitions.ts) | 8 个关卡的数据 |
| [`assets/scripts/game/CoordHelper.ts`](assets/scripts/game/CoordHelper.ts) | Godot 像素坐标 ↔ Cocos 中心坐标转换 |

## 关卡数据格式

`LevelDefinitions.buildLevels()` 返回 `LevelData[]`，每个关卡包含：

- `anchors: AnchorData[]` — 每个锚点有 `id, x, y, occupied`
- `boards: BoardData[]` — 每个木条有位置、旋转、纹理编号、碰撞尺寸、孔洞偏移、attachedAnchors

坐标系沿用 Godot：原点左上、Y 向下、像素单位（视口 540×960）。`CoordHelper.g2c` 把它转换为 Cocos 中心坐标。

## 物理实现

- 木条：`RigidBody2D(Dynamic) + BoxCollider2D`
- 锚点支撑：`RigidBody2D(Static) + CircleCollider2D(sensor=true)`（作为关节挂点，不参与物理碰撞）
- 支撑连接：`HingeJoint2D` 把木条孔位连到锚点支撑体；移走螺丝时销毁对应关节
- 出界判定：每帧检查木条局部坐标越出 PLAY_ZONE 边界

## 与 Godot 版本的差异

- 渲染：Godot 用着色器在木条上挖洞；Cocos 这版用 Graphics 在木条上绘深色环模拟孔
- 输入：Godot 的 `Area2D + body_exited` 用 Cocos `Node.EventType.TOUCH_END + 每帧轮询出界`
- Web 状态查询：Godot 版用游戏内置 HTTP server；Cocos 版纯 JS，通过 `window.__game.getState()` 暴露（见下）

## GUI Agent 状态查询 API

为支持 GUI agent 的训练 / 评测，游戏在浏览器全局上暴露一个只读 inspector：`window.__game`。

> 这个通道是给训练 harness（监控、reward 计算）用的，**不是给 agent 输入用的**。Agent 仍然只看截图。

### 在浏览器里直接试

在 Cocos Creator 编辑器点 **Preview**，浏览器打开后按 F12 → Console：

```js
__game.getState()
// {
//   step: 0, view: 'home',
//   outcome_stable: true, outcome_stable_frames: 12,
//   physics_quiet: true, max_linear_velocity: 0, moving_bodies: 0,
//   viewport: { width: 540, height: 960 }
// }
```

进入螺丝专家后再敲一次，会多出 `bolt: { level, complete, boardsTotal, boardsExited, selectedAnchorId, anchors[], boards[] }`；卡车小游戏类似多出 `truck: {...}`。

### 通过 Playwright 在终端拿状态

仓库自带 `tools/inspect.mjs`，是个最小 Playwright 探针，开浏览器 → 等 `__game` 注入 → 持续打印状态变化。

一次性安装（项目根目录）：

```bash
npm i -D playwright
npx playwright install chromium
```

用法：

```bash
# 接 Cocos Preview（默认）
node tools/inspect.mjs

# 接已 build 的产物（用 python3 -m http.server 等 serve 起来）
node tools/inspect.mjs http://localhost:8000

# 跨机
node tools/inspect.mjs http://10.0.0.42:8000
```

可选环境变量：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `HEADLESS` | `0` | 设 `1` 无 UI 跑 |
| `WATCH` | `1` | 设 `0` 打一次就退出（CI 友好） |
| `POLL_MS` | `250` | 轮询间隔毫秒 |

跑起来后默认是 headed 模式：弹出真实浏览器，你在窗口里点游戏，终端会按 state 签名变化打出 `step / view / bolt.boardsExited / truck.trucksRemoved` 等关键字段。Ctrl-C 退出。

### 给 agent harness 用的 API 形态

实际的训练 driver 通常长这样：

```js
const before = await page.evaluate(() => window.__game.getState());

// agent 决策得出屏幕坐标
await page.mouse.click(sx, sy);

// 等动作的因果效应稳定（最多 3s）
await page.evaluate(() => window.__game.waitForStable(6, 3000));

const after = await page.evaluate(() => window.__game.getState());

// step reward
const dExited = (after.bolt?.boardsExited ?? 0) - (before.bolt?.boardsExited ?? 0);
const done    = after.bolt?.complete === true;
```

`waitForStable(minFrames=6, timeoutMs=3000)` 内部按 `outcome_stable_frames` 判稳——只要影响 reward 的字段（`boardsExited / hasBolt / removed` 等）连续不变就算稳，与是否还有木条在永恒摇晃**无关**。超时也会返回，调用方拿 `{ ok, snapshot }`，自己决定是否丢这步。

### 设计坐标 ↔ canvas 像素

`snapshot.bolt.anchors[].{x,y}` 等位置用的是**540×960 设计坐标**（左上原点，Y 向下，与关卡数据一致）。Playwright 截图是 canvas 元素的像素坐标，换算：

```js
const box = await page.locator('canvas').boundingBox();
const px  = box.x + (designX / 540) * box.width;
const py  = box.y + (designY / 960) * box.height;
```

`ResolutionPolicy.SHOW_ALL` 的等比缩放产生的黑边在 canvas 元素外部，所以 `boundingBox()` 本身就是带缩放但**不含 letterbox** 的实际渲染区域。

### inspector 实现

| 文件 | 作用 |
| --- | --- |
| [`assets/scripts/game/GameInspector.ts`](assets/scripts/game/GameInspector.ts) | Singleton + provider 注册表，每帧维护 `outcome_stable_frames` 与 `physics_quiet` 统计；暴露到 `globalThis.__game` |
| `assets/scripts/game/LevelController.ts` (尾部) | `bolt` provider：anchors / boards / 出界数等 |
| `assets/scripts/game/TruckGameController.ts` (尾部) | `truck` provider：trucks / removed 计数等 |
| [`tools/inspect.mjs`](tools/inspect.mjs) | Playwright 探针（运行在仓库外也行，跟 build 产物无关） |

## 当前未做

- 道具、倒计时、商店等扩展功能
- 编辑器 UI 字体替换（仍用系统字体）
