# Unscrew Bolts Godot V0.1 TODO

## 1. 文档状态

这份文档保留为“最初单关卡原型阶段”的里程碑记录。

`V0.1` 里的目标已经完成，但项目当前状态已经明显超过这份 TODO 所描述的范围：

- 已从 1 个关卡扩展到 8 个关卡
- 已从单木条演示扩展到多层、多木条、共享螺丝结构
- 已补齐通关覆盖层、下一关切换和更完整的提示文案

因此这份文档不再作为当前开发计划，只作为历史参考。

## 2. V0.1 已完成的原始目标

- [x] Godot 主场景搭建完成
- [x] 支持“第一次点击 = 选中，不立刻断支撑”
- [x] 支持把螺丝转移到另一个空锚点
- [x] 木条失去支撑后掉落
- [x] 木条出界后计数
- [x] 支持基础 HUD 与重开
- [x] 打通“选中 -> 转移 -> 掉落 -> 出界 -> 通关”的最小闭环

## 3. 它已经被哪些内容取代

当前版本额外具备：

- 动态遮挡判定
- 多锚点、多木条、多层结构
- 共享螺丝
- 8 个渐进式关卡
- 通关后进入下一关

更准确的当前说明，请优先看：

- [`README.md`](/Users/macbook/Desktop/projects/bolt/README.md)
- [`docs/unscrew-bolts-godot-specs.md`](/Users/macbook/Desktop/projects/bolt/docs/unscrew-bolts-godot-specs.md)
- [`docs/unscrew-bolts-godot-mvp-specs.md`](/Users/macbook/Desktop/projects/bolt/docs/unscrew-bolts-godot-mvp-specs.md)

## 4. 后续维护建议

以后如果继续更新关卡，请不要再只改这份历史 TODO，而是同步更新：

1. `README` 里的版本说明和关卡数量
2. `Gameplay Specs` 里的关卡清单和设计约束
3. `MVP Specs` 里的回归检查清单
