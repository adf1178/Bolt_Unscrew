# Unscrew Bolts Godot Gameplay Specs

## 1. 文档定位

这份文档用于把 `/Users/macbook/Desktop/projects/UnscrewBolts` 里的 Unity 原型，拆解成一份适合用 Godot 重做的详细玩法规格。

目标不是逐文件翻译 Unity 实现，而是把其中已经被验证过的核心玩法、关卡结构、交互规则、数值节奏和系统边界，整理成一套可以直接指导 Godot 开发的设计说明。

## 2. 逆向分析依据

本规格主要基于以下源码与配置推导：

- `Assets/Main/Scripts/GameLogic/Levels/Anchors/AnchorPoint.cs`
- `Assets/Main/Scripts/GameLogic/Levels/Bolts/Bolt.cs`
- `Assets/Main/Scripts/GameLogic/Levels/GameElements/GameElement.cs`
- `Assets/Main/Scripts/GameLogic/Levels/GameElements/GameElementHole.cs`
- `Assets/Main/Scripts/GameLogic/GameFlow/GameFlowController.cs`
- `Assets/Main/Scripts/Infrastructure/StateMachines/States/GameScene/*.cs`
- `Assets/Main/Resources/Configs/Levels/*.asset`
- `Assets/Main/Resources/Configs/Boosters/*.asset`
- `Assets/Main/Resources/Configs/Global/GlobalConfig.asset`

限制说明：

- 当前开源项目里没有完整关卡预制体和大部分美术资源的可用元数据。
- 因此本文对“具体关卡摆放”和“UI 文案/表现细节”做了工程化推断。
- 玩法规则、状态流、计时、道具、关卡步进、奖励结构，基本可以从现有代码稳定还原。

## 3. 一句话玩法定义

这是一个“换孔位式”的螺丝解谜游戏：玩家通过选择螺丝、把它转移到其他空锚点，改变木板之间的受力和连接关系，让木板逐步脱离支撑并掉出关卡区域，最终清空场景。

## 4. 核心体验目标

### 4.1 玩家感受到的乐趣

- 空间推演：先看清哪些木板共享同一颗螺丝，哪一块被压住，哪一块有释放空间。
- 顺序解谜：不是“把所有螺丝点掉”，而是“按正确顺序挪动有限螺丝”。
- 物理反馈：木板松脱、旋转、跌落、碰撞，提供直观反馈。
- 低门槛高读秒：操作只需点击，难点来自结构关系、锁孔和时间压力。
- 渐进式爽感：前半局拆结构，后半局连续掉落收尾。

### 4.2 设计支柱

1. 螺丝本质上是“可搬运的连接资源”。
2. 锚点本质上是“连接槽位”，不是纯装饰孔位。
3. 木板不是静态消除块，而是受物理和关节影响的结构件。
4. 难度主要来自结构拓扑，而不是手速。
5. 失败压力主要来自计时和错误顺序，而不是操作复杂度。

## 5. 核心对象定义

| 对象 | 作用 | 源码对应 |
| --- | --- | --- |
| Anchor / 锚点 | 可放置螺丝的位置；可能为空、已有螺丝、或锁定 | `AnchorPoint` |
| Bolt / 螺丝 | 可被选中、转移、或被道具移除的连接件 | `Bolt` |
| GameElement / 木板元素 | 关卡中的木块/木板/结构件，包含若干孔位和碰撞体 | `GameElement` |
| Hole / 孔位 | 木板上的可连接孔；与螺丝重合时建立连接 | `GameElementHole` |
| Level Stage / 阶段 | 一个完整关卡中的一步；原型固定每关 2 步 | `StepConfig` |
| Booster / 道具 | 改变标准解法的付费/激励式辅助能力 | `BoosterConfig` |
| Game Zone / 游戏区域 | 判断木板是否掉出有效区域；掉出即视为已清除 | `GameZone` |

## 6. 核心玩法循环

### 6.1 单次操作循环

1. 玩家观察结构和空锚点。
2. 点击某个有螺丝的锚点，进入“选中螺丝”状态。
3. 再点击另一个锚点：
   - 如果是合法空锚点，螺丝被转移过去。
   - 如果点击的是原锚点，取消选择。
   - 如果点击的是另一个已有螺丝的锚点，切换选中目标。
   - 如果目标锚点被木板实体挡住，放置失败。
4. 螺丝转移后，原来被支撑的木板失去连接，可能旋转、坠落、碰撞。
5. 木板掉出游戏区域后销毁，并给出金币反馈。
6. 清空全部木板则当前阶段胜利；时间归零则阶段失败。

### 6.2 一局关卡循环

1. 进入关卡第 1 步。
2. 完成第 1 步后，显示过场，切换到第 2 步。
3. 完成第 2 步后，返回主菜单结算奖励。
4. 失败时可以：
   - 重新开始整关。
   - 看广告加时继续当前阶段。
   - 使用重开道具直接重置当前阶段。

## 7. 一个非常关键的原型结论

Unity 原型里的“选中螺丝”并不等于“立刻把螺丝从原孔位拔出来”。

真实逻辑是：

- 第一次点击螺丝，只是把它标记为当前选中对象，并播放拧开动画。
- 这时木板连接关系并没有立即断开。
- 只有当螺丝真正被移动到另一个空锚点，或者被道具直接销毁时，旧孔位的连接才会移除。

这意味着原型更像：

- “先拿起一个待移动的连接资源，再决定把它装去哪”

而不是：

- “现场把螺丝拧掉，让木板立刻失去支撑”

这个设计让解谜更稳定，也降低了玩家误触后造成结构瞬间坍塌的挫败感。

Godot 版本建议保留这一点，因为它是当前原型可玩性的核心之一。

## 8. 交互规则详细说明

### 8.1 锚点状态

每个锚点在运行时至少有以下状态：

- `locked`：锁定，不能直接交互，只能触发“解锁孔位”道具。
- `occupied`：已有螺丝。
- `empty`：无螺丝，可作为目标孔位。
- `highlighted`：道具模式下高亮。
- `blocked`：虽然为空，但被木板实体遮挡，不允许直接落螺丝。

### 8.2 无选中螺丝时点击锚点

| 条件 | 结果 |
| --- | --- |
| 锚点锁定 | 打开“解锁孔位”道具窗口 |
| 锚点为空 | 无事发生 |
| 锚点有螺丝 | 该螺丝进入选中状态，播放拧开反馈 |

### 8.3 已选中螺丝时点击锚点

| 条件 | 结果 |
| --- | --- |
| 点击原锚点 | 取消选择，螺丝回到拧紧状态 |
| 点击另一颗已有螺丝的锚点 | 原选中螺丝回到拧紧状态，新锚点螺丝改为选中 |
| 点击空锚点且可放置 | 螺丝从旧锚点转移到新锚点 |
| 点击空锚点但被挡住 | 播放失败音效和阻挡粒子，并结束本次选择 |
| 点击锁定锚点 | 触发解锁逻辑，而不是直接转移 |

### 8.4 空锚点可放置判定

原型的判定思路：

1. 以目标锚点为中心做一个小范围重叠检测。
2. 找到所有覆盖这个锚点的木板碰撞体。
3. 对每块木板判断：它在这个位置是否存在合法孔位。
4. 只要存在任何一块木板“实体覆盖到了锚点，但这里没有孔”，就禁止放置。

因此“空锚点可放置”并不只取决于锚点是否为空，还取决于木板图形结构是否给这个位置留了孔。

这也是这个玩法成立的关键：

- 锚点是全局槽位。
- 木板上的孔位是局部开口。
- 二者对齐时，螺丝才能建立连接。

### 8.5 建议的 Godot 版交互体验优化

基于原型代码，Godot 版本可以保留玩法内核，但优化两个体验点：

1. 非法目标时不要自动取消选择，而是维持当前选中状态。
2. 当前选中螺丝应有更明显的视觉语言：
   - 轮廓发光
   - 轻微抬起
   - 锚点辅助高亮

这两个改动不会改变谜题结构，只会降低误触成本。

## 9. 木板、孔位与物理关系

### 9.1 木板不是“格子块”

每个木板元素包含：

- 一个刚体
- 一组碰撞体
- 一组孔位
- 与孔位相关的关节
- 排序层和遮罩信息

### 9.2 孔位的作用

孔位负责两件事：

1. 判断某个世界坐标是否落在木板的有效孔位上。
2. 当螺丝在这个孔位拧紧时，为木板建立连接。

在 Unity 原型里，孔位使用 `HingeJoint2D` 和螺丝刚体建立连接关系。

Godot 版本可映射为：

- `RigidBody2D` + `PinJoint2D`
- 或者 `RigidBody2D` + 自定义约束管理

### 9.3 木板何时会动

木板初始化后是受物理模拟影响的。

但只要关键孔位仍由螺丝连接，它就会被结构约束住。

一旦连接减少到足以失稳：

- 木板会开始摆动
- 与其他木板碰撞
- 被重力拉动下落

### 9.4 木板何时算“消除”

原型不是在木板松脱时直接算消除，而是：

- 木板离开游戏有效区域时
- 触发 `GameZone` 的 `OnTriggerExit2D`
- 再执行销毁、金币表现和计数递减

所以胜利条件不是“所有螺丝被移走”，而是“所有木板已掉出区域并从场景中清空”。

## 10. 胜负规则

### 10.1 胜利

满足以下条件即当前阶段胜利：

- `ElementsController` 管理的木板元素全部被移除。

### 10.2 失败

满足以下条件即当前阶段失败：

- 阶段计时器归零。

### 10.3 失败后选项

原型包含两种恢复方式：

- 重新开始
- 看广告获得额外时间继续

其中全局配置里写死了：

- 失败补时：`60` 秒

## 11. 关卡结构

### 11.1 关卡由两步组成

当前原型的 `LevelConfig` 固定只有：

- `firstStepConfig`
- `secondStepConfig`

也就是每一关固定两步，没有第三步或可变步数。

建议 Godot 版本把这里改为数组结构，以免后续被两步限制死。

### 11.2 当前原型的流程

1. 从主菜单进入关卡时，强制从第 1 步开始。
2. 完成第 1 步：
   - 播放通关面板
   - 进度切到第 2 步
   - 弹一次“Hard Level”过场
   - 加载第 2 步
3. 完成第 2 步：
   - 标记关卡奖励待领取
   - 返回主菜单结算

### 11.3 重开行为

| 触发方式 | 效果 |
| --- | --- |
| 暂停菜单重新开始 | 重置到第 1 步 |
| 失败面板重新开始 | 重置到第 1 步 |
| 重开道具 | 只重开当前步 |

### 11.4 时间配置

从现有配置可见：

- 第 1 关第 1 步：`60` 秒
- 其余已配置阶段大多是：`180` 秒

说明原型采用的是：

- 教学步短时长
- 正常步统一较宽时长

## 12. 进度、奖励与主循环

### 12.1 奖励结构

当前配置中可见的关卡基础奖励：

- Level 1: `75`
- Level 2: `125`
- Level 3: `150`
- Level 4: `200`
- Level 5: `225`
- Level 6: `250`
- Level 7: `250`

### 12.2 木板掉落金币

全局配置：

- 每个被清除的木板奖励 `2` 金币

表现方式是：

- 木板离场
- 出现飞币动画
- 金币累加到 UI 计数器

### 12.3 大奖励箱

`PrizeConfig` 显示关卡还可以附带额外奖励箱。

当前可见配置里：

- 第 5 关启用了额外奖励
- 奖励金额为 `600`

### 12.4 关卡解锁

原型采用线性关卡推进：

- 通关当前关后，解锁下一关
- 主菜单支持切换已解锁关卡

### 12.5 当前开源配置的内容状态

`LevelsConfig.asset` 里一共挂了 15 个关卡入口，但后半部分明显复用了前面的配置资源。

这说明当前仓库更像一个玩法原型或作品集工程，而不是完整商业内容包。

Godot 版本应把“玩法规则”与“实际内容量”拆开考虑。

### 12.6 可直接继承的关键原型参数

以下常量来自现有源码或配置，适合在 Godot MVP 中直接沿用，再按手感调优：

| 参数 | 原型值 | 来源 | 说明 |
| --- | --- | --- | --- |
| 螺丝连接判定距离 | `0.125` | `GameLogicConstants.MAX_DISTANCE_TO_CONNECTION` | 判断一个孔位是否命中锚点 |
| 锚点阻挡检测半径系数 | `0.85` | `AnchorPoint.SCREW_BOUNDS` | 目标锚点附近重叠检测范围 |
| 木板碰撞音触发阈值 | `5.0` | `GameLogicConstants.ELEMENT_HIT_SOUND_FORCE` | 碰撞力度小于此值不播撞击音 |
| 元素淡入淡出时间 | `0.125s` | `GameLogicConstants.ELEMENT_FADE_TIME` | 单个螺丝/木板显隐 |
| 关卡整体淡出时间 | `0.3s` | `GameLogicConstants.LEVEL_FADE_TIME` | 切步和胜利时使用 |
| 飞币生成间隔 | `0.2s` | `GameLogicConstants.COINS_SPAWN_DELAY` | 多块木板连续掉落时的奖励节奏 |
| 失败补时 | `60s` | `GlobalConfig._additionalTime` | 看激励广告后的继续时间 |
| 每块木板金币奖励 | `2` | `GlobalConfig._coinsPerGameElement` | 木板离场时发放 |

## 13. 道具系统拆解

当前原型包含 4 类道具，其中 3 个是常驻按钮，1 个是情境触发道具。

### 13.1 道具一览

| 道具 | 成本 | 解锁等级 | 作用 |
| --- | --- | --- | --- |
| Restart | `100` | 1 | 重置当前阶段 |
| Unlock Anchor | `100` | 1 | 解锁锁定锚点 |
| Unscrew Bolt | `150` | 2 | 直接移除一颗未锁定螺丝 |
| Bomb | `350` | 4 | 在范围内炸掉多颗未锁定螺丝 |

### 13.2 Restart

- 从玩法上相当于“悔棋”或“重新洗牌当前局”
- 原型里是直接重载当前步骤
- 适合在玩家明显走错结构时使用

### 13.3 Unlock Anchor

- 不是常规面板上的一个独立操作流
- 玩家点击锁定锚点时，系统弹出对应道具窗口
- 使用后，该锚点解除锁定，可以参与正常放置/选择

这意味着它是“情境式道具”，不是自由施放技能。

### 13.4 Unscrew Bolt

效果：

- 进入专用道具状态
- 暂停正常玩法
- 隐藏顶部 UI 和道具栏
- 高亮可操作螺丝
- 选择一颗螺丝后，直接把它从场景中移除

玩法价值：

- 强行打断一个本来需要多步转移的结构
- 提前释放关键木板

### 13.5 Bomb

效果：

- 进入炸弹摆放模式
- 炸弹跟随指针移动
- 玩家点击目标位置后爆炸
- 爆炸半径内的未锁定锚点会移除螺丝

玩法价值：

- 同时破坏多个结构连接
- 更适合“密集螺丝区”和“被遮挡的复杂结构”

### 13.6 Godot 版建议的道具层设计

建议把道具统一做成：

- `BoosterDefinition` 资源
- `BoosterRuntimeState` 运行态
- `BoosterModeController` 输入接管层

这样可以避免把每个道具都散落在 UI 和关卡代码里。

## 14. 教程系统

### 14.1 触发条件

教程只在以下条件触发：

- 当前是第 1 关
- 玩家还没有完成过教程

### 14.2 现有实现方式

原型教程不是自由提示，而是“脚本化步骤”：

- 每一步指定一个目标螺丝位置
- 指定行为类型：
  - `UnscrewBolt`
  - `ScrewBolt`
- 玩家必须在指定位置完成指定动作

UI 形式包括：

- 手势引导
- 文字提示

### 14.3 教程设计意义

它明确教玩家两件事：

1. 第一次点击是“选中/拧松”
2. 第二次点击目标孔位才是“安装/转移”

这和很多同类题材里“点一下就移除”的理解不同，所以教程是必要的。

## 15. 难度设计拆解

### 15.1 关卡真正的难点来源

不是螺丝数量本身，而是以下变量的组合：

- 空锚点数量
- 一个螺丝是否同时约束多块木板
- 木板之间的遮挡关系
- 哪些空锚点被木板实体挡住
- 锁定锚点数量和位置
- 掉落后是否会压住其他结构
- 当前阶段时间压力

### 15.2 可重复使用的关卡原语

Godot 版本设计关卡时，建议优先围绕这些原语搭组合：

- `单板单螺丝`：教学用，理解“移走后掉落”
- `双板共享螺丝`：建立先后顺序
- `覆盖板`：上层板挡住下层可用锚点
- `桥接板`：需要先腾出中间空位
- `锁孔板`：必须消费道具或绕路
- `假空位`：看起来有位置，实际上被木板遮挡
- `连锁掉落`：一块松脱会带动另一块掉落
- `停车位谜题`：必须先把螺丝临时放到中转孔，再完成最终解法

### 15.3 推荐难度曲线

#### 前期

- 1 到 3 块木板
- 1 到 2 个空锚点
- 无锁孔
- 鼓励一眼可见的因果关系

#### 中期

- 4 到 6 块木板
- 引入共享支点
- 引入“假空位”
- 要求至少一次中转停车

#### 后期

- 多层覆盖
- 局部锁孔
- 可选高价值道具解
- 多个结构子问题并行存在

## 16. 表现与反馈要求

### 16.1 螺丝反馈

- 选中时有旋转/拧松动画
- 放置时有拧紧动画
- 高亮状态要明显
- 无法放置时要有音效和粒子反馈

### 16.2 木板反馈

- 松脱后允许自然旋转和碰撞
- 碰撞力度大时播放木板撞击音
- 离场时给出清除反馈和金币反馈

### 16.3 流程反馈

- 关卡出现和消失有短淡入淡出
- 第 1 步到第 2 步之间要有“难度提升”的情绪过场
- 失败、胜利、奖励领取都要明显区分

## 17. Godot 版推荐架构

### 17.1 推荐场景拆分

- `MainMenu.tscn`
- `GameRoot.tscn`
- `LevelStage.tscn`
- `AnchorPoint.tscn`
- `Bolt.tscn`
- `BoardPiece.tscn`
- `BoardHole.tscn`
- `BoosterBomb.tscn`
- `UI/*.tscn`

### 17.2 推荐运行时节点结构

```text
GameRoot
├── Camera2D
├── BackgroundLayer
├── LevelContainer
│   └── CurrentStage
│       ├── Anchors
│       ├── Bolts
│       ├── Boards
│       ├── BoosterLayer
│       └── KillZone
├── GameplayController
├── BoosterModeController
├── TutorialController
└── UI
    ├── TopHUD
    ├── BoosterBar
    ├── PauseDialog
    ├── FailDialog
    ├── WinDialog
    └── TutorialOverlay
```

### 17.3 推荐职责分层

| 模块 | 职责 |
| --- | --- |
| `GameplayController` | 关卡初始化、胜负判定、阶段切换、计时 |
| `AnchorSystem` | 锚点点击、锁定状态、合法放置检测 |
| `BoltSystem` | 当前选中螺丝、转移、销毁、视觉状态 |
| `BoardSystem` | 板件注册、关节创建/移除、离场计数 |
| `BoosterModeController` | 接管输入，切换炸弹/拆螺丝等特殊模式 |
| `MetaProgressService` | 关卡步进、金币、奖励、关卡解锁、教程状态 |

### 17.4 Unity 到 Godot 的概念映射

| Unity 原型 | Godot 建议落点 | 备注 |
| --- | --- | --- |
| `LevelController` | `LevelStage` 场景根节点 | 聚合一个阶段内的全部运行对象 |
| `AnchorsController` | `AnchorSystem` 或 `Anchors` 节点 | 负责注册和批量初始化锚点 |
| `AnchorPoint` | `AnchorPoint.gd` + `Area2D`/`CollisionShape2D` | 负责点击和状态切换 |
| `BoltsController` | `BoltSystem` 或 `Bolts` 容器 | 统一管理螺丝注册与层级 |
| `Bolt` | `Bolt.tscn` | 保存当前所属锚点和视觉状态 |
| `ElementsController` | `BoardSystem` | 统一追踪存活板件数量 |
| `GameElement` | `BoardPiece.tscn` | 木板主体 |
| `GameElementHole` | `BoardHole` 节点 | 处理孔位命中和关节连接 |
| `GameZone` | `KillZone` | 检测板件离场 |
| `GameFlowController` | `GameplayController` | 局内主流程 |
| `StepConfig` | `StageDefinition` | 建议改为数组化 |
| `BoosterController` | `BoosterModeController` | 统一托管特殊输入模式 |

## 18. 推荐数据结构

### 18.1 关卡资源

建议把 Unity 的固定双步骤配置升级为 Godot 资源结构：

```gdscript
class_name LevelDefinition
extends Resource

@export var level_id: int
@export var display_name: String
@export var base_reward: int
@export var prize_reward: int
@export var has_prize: bool
@export var stages: Array[StageDefinition]
```

### 18.2 阶段资源

```gdscript
class_name StageDefinition
extends Resource

@export var time_limit_sec: int = 180
@export var anchors: Array[AnchorDefinition]
@export var bolts: Array[BoltSpawnDefinition]
@export var boards: Array[BoardDefinition]
@export var tutorial_script: TutorialScriptDefinition
```

### 18.3 锚点资源

```gdscript
class_name AnchorDefinition
extends Resource

@export var id: StringName
@export var position: Vector2
@export var locked: bool
```

### 18.4 木板资源

```gdscript
class_name BoardDefinition
extends Resource

@export var id: StringName
@export var scene: PackedScene
@export var position: Vector2
@export var rotation_deg: float
@export var holes: Array[BoardHoleDefinition]
@export var z_index: int
```

### 18.5 道具资源

```gdscript
class_name BoosterDefinition
extends Resource

@export var booster_type: BoosterType
@export var unlock_at_level: int
@export var cost: int
@export var icon: Texture2D
```

## 19. 状态机建议

### 19.1 整局状态机

- `Loading`
- `StageIntro`
- `Tutorial`
- `Playing`
- `Paused`
- `BoosterUnscrew`
- `BoosterBomb`
- `StageWin`
- `StageFail`
- `StageTransition`
- `LevelComplete`

### 19.2 螺丝状态机

- `Screwed`
- `Selected`
- `Moving`
- `Removed`

注意：

- `Selected` 不应立即断开结构连接。
- 只有 `Moving` 或 `Removed` 才真的修改连接关系。

### 19.3 锚点状态机

- `Locked`
- `Empty`
- `Occupied`
- `BlockedCandidate`
- `Highlighted`

### 19.4 木板状态机

- `Supported`
- `Loosened`
- `Falling`
- `Exited`
- `Destroyed`

## 20. Godot 版关键算法建议

### 20.1 锚点合法放置

建议沿用原型思路：

1. 查询锚点附近重叠到的板件碰撞体。
2. 将碰撞体映射回所属板件。
3. 对每个板件判断该锚点是否命中其某个孔位。
4. 若存在板件覆盖但无孔，则放置非法。

### 20.2 连接关系刷新

当螺丝转移时：

1. 从旧锚点解绑。
2. 通知旧孔位断开关节。
3. 更新螺丝世界位置到新锚点。
4. 通知新孔位建立关节。
5. 更新锚点占用关系。

### 20.3 木板清除

1. 通过 `Area2D` 检测木板是否离开有效区域。
2. 标记为 `Exited`。
3. 播放金币和音效。
4. 从计数器和场景注册表里移除。
5. 全清则触发胜利。

## 21. 源原型里值得在 Godot 修正的地方

### 21.1 非法放置会直接取消当前选择

这是原型中的现成逻辑，但从体验上偏硬。

建议 Godot 改为：

- 非法时仅播放反馈
- 继续保持当前螺丝选中

### 21.2 炸弹模式的计时器处理要明确

原型里炸弹模式与计时恢复的关系不够干净。

Godot 版本建议明确约定：

- 炸弹模式是否暂停时间
- 暂停后如何无误恢复剩余时间

不要依赖“重新启动 tween”这类隐式恢复方式。

### 21.3 两步关卡不应写死

当前原型把每关流程写死为两步。

Godot 版本建议：

- 运行时按 `stages.size()` 驱动
- 可以支持单步、双步、多步甚至特殊挑战步

## 22. MVP 实现优先级

### 22.1 第一阶段：先把玩法骨架跑通

- 锚点
- 螺丝选择和转移
- 木板孔位
- 合法放置判定
- 木板掉落和离场销毁
- 胜负判定
- 单阶段关卡

### 22.2 第二阶段：补流程

- 计时
- 暂停/失败/胜利 UI
- 双阶段关卡
- 金币与奖励
- 教程

### 22.3 第三阶段：补策略层

- 重开道具
- 解锁孔位
- 强拆单颗螺丝
- 炸弹
- 奖励箱和广告替代入口

### 22.4 第四阶段：打磨

- 音效
- 粒子
- 选中高亮
- 飞币
- 阶段过场
- 更完整的关卡编辑数据

## 23. 对当前 Godot 项目的落地建议

如果这个仓库要从零开始做，建议先不要急着追原项目的 UI 完整度，而是先验证这 4 个问题：

1. “选中但不立刻断开支撑”的机制，在 Godot 里是否好实现且手感稳定。
2. “空锚点但被木板挡住”的判定，是否能稳定处理复杂碰撞体。
3. 木板掉落后是否能可靠触发离场销毁，不出现误判。
4. 数据驱动关卡后，是否能方便地做“停车位谜题”和“共享支点谜题”。

只要这四件事跑顺，剩下的大部分内容都是外层包装。

## 24. 总结

这个项目的核心，不是“点掉螺丝”，而是“把有限螺丝当作连接资源，在全局锚点网络里重新布置，从而拆解木板结构”。

它之所以有解谜价值，是因为同时满足了三层关系：

- 全局有锚点槽位
- 局部有木板孔位
- 物理上有松脱和坠落反馈

Godot 版本只要守住这三层关系，再把关卡数据做成可编辑资源，已经足够支撑一个可持续扩展的拧螺丝小游戏。
