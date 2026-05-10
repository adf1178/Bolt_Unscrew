# Unscrew Bolts (Godot)

这是一个基于 Godot 4 开发的 2D 物理解谜原型。玩家通过在锚点之间搬运螺丝，改变木条之间的连接关系，让木条逐步松脱、摇晃、坠落，直到全部掉出关卡区域。

当前仓库已经不是最初的 `V0.1` 单关卡演示，而是一个包含 8 个渐进式关卡的可玩版本，重点验证了动态遮挡、共享螺丝、多层结构和关卡切换。

## 当前玩法规则

1. 点击一个有螺丝的锚点，选中这颗螺丝。
2. 再点击一个空锚点，把螺丝转移过去。
3. 选中螺丝时不会立刻断开支撑，只有真正移动后才会更新连接关系。
4. 空锚点不一定可用；如果它正被木条实体部分挡住，就不能放置螺丝。
5. 一颗螺丝可以同时固定多块木条，共享螺丝被挪走时会一起影响多块结构。
6. 木条掉出关卡区域后会被计数并移除。
7. 当前关卡内所有木条离场后通关，可以重玩或进入下一关。

## 当前版本内容

### 8 个已实现关卡

| 关卡 | 机制重点 |
| --- | --- |
| 第1关：入门 | 单木条、单螺丝、基础转移 |
| 第2关：停车位 | 双螺丝木条、先腾挪再拆除 |
| 第3关：先开路 | 上层挡板遮住停车位，先拆挡板 |
| 第4关：纵横交错 | 横板压竖板，多层顺序拆解 |
| 第5关：共享螺丝 | 一颗螺丝同时固定两块木条 |
| 第6关：梯田 | 三层错位水平木条，逐层释放 |
| 第7关：门型结构 | 顶板压住两侧竖板与中层结构 |
| 第8关：终极挑战 | 多层门型 + 共享螺丝组合题 |

### 当前已实现功能

- 8 个数据化定义的关卡
- 螺丝选中、切换、取消、转移
- 动态遮挡判定
- 共享螺丝与多木条联动
- 木条物理掉落与出界统计
- 当前关卡提示文案
- 通关覆盖层、重玩本关、下一关
- 运行时关卡校验

### 当前未做内容

- 倒计时失败
- 道具、锁孔、金币、商店
- 存档与关卡进度持久化
- 编辑器内独立关卡资源文件导入流程

## 如何运行

1. 安装 [Godot Engine 4.x](https://godotengine.org/)。
2. 在 Godot 项目管理器中导入本项目的 [`project.godot`](/Users/macbook/Desktop/projects/bolt/project.godot)。
3. 打开项目后按 `F5` 运行，即可进入主场景 [`scenes/main.tscn`](/Users/macbook/Desktop/projects/bolt/scenes/main.tscn)。

## Web 导出

运行 [`tools/export_web.sh`](/Users/macbook/Desktop/projects/bolt/tools/export_web.sh) 会生成 Web 版本到 [`exports/web/index.html`](/Users/macbook/Desktop/projects/bolt/exports/web/index.html)。导出目录需要通过 HTTP server 访问，例如：

```bash
python3 -m http.server 8010 --directory exports/web
```

Web 运行时会暴露 `window.BoltGame`，用于训练/测试脚本读取关卡、进度、锚点、木板状态并触发动作。完整流程见 [`docs/web-build-play-inspect.md`](/Users/macbook/Desktop/projects/bolt/docs/web-build-play-inspect.md)。

## 关键脚本

- [`scripts/level_controller.gd`](/Users/macbook/Desktop/projects/bolt/scripts/level_controller.gd)：关卡加载、锚点交互、支撑连接、出界统计、HUD 与关卡切换。
- [`scripts/anchor_point.gd`](/Users/macbook/Desktop/projects/bolt/scripts/anchor_point.gd)：锚点点击、螺丝显示、选中态、被木条遮挡时的输入控制。
- [`scripts/board_piece.gd`](/Users/macbook/Desktop/projects/bolt/scripts/board_piece.gd)：木条刚体、孔位判定、动态遮挡检测、掉落反馈。
- [`scripts/level_data.gd`](/Users/macbook/Desktop/projects/bolt/scripts/level_data.gd)：关卡数据结构。
- [`scripts/anchor_data.gd`](/Users/macbook/Desktop/projects/bolt/scripts/anchor_data.gd)：锚点数据结构。
- [`scripts/board_data.gd`](/Users/macbook/Desktop/projects/bolt/scripts/board_data.gd)：木条数据结构。

## 文档索引

- [`docs/unscrew-bolts-godot-specs.md`](/Users/macbook/Desktop/projects/bolt/docs/unscrew-bolts-godot-specs.md)：当前 Godot 版本的完整玩法与关卡规格。
- [`docs/unscrew-bolts-godot-mvp-specs.md`](/Users/macbook/Desktop/projects/bolt/docs/unscrew-bolts-godot-mvp-specs.md)：当前可玩版本的 MVP 范围、回归检查和更新约束。
- [`docs/unscrew-bolts-godot-v0.1-todo.md`](/Users/macbook/Desktop/projects/bolt/docs/unscrew-bolts-godot-v0.1-todo.md)：最初单关卡原型的里程碑记录，以及后续文档维护建议。
- [`docs/web-build-play-inspect.md`](/Users/macbook/Desktop/projects/bolt/docs/web-build-play-inspect.md)：Web 导出、启动、游玩和状态桥接检查流程。
- [`docs/web-runtime-hooks.md`](/Users/macbook/Desktop/projects/bolt/docs/web-runtime-hooks.md)：Web 导出后的 `window.BoltGame` runtime API。
