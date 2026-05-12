# Unscrew Bolts (Cocos Creator)

这是把原 Godot 版本（`../bolt`）移植到 Cocos Creator 3.8.8 的实现，使用 TypeScript + 内建 Box2D 2D 物理系统。当前仓库已经完整实现了原项目的 8 个关卡和核心玩法。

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
- Web runtime API（`window.BoltGame`）尚未移植

## 当前未做

- Web runtime API（自动化测试桥接）
- 道具、倒计时、商店等扩展功能
- 编辑器 UI 字体替换（仍用系统字体）
