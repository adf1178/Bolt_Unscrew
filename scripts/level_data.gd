class_name LevelData
extends Resource
## 关卡数据资源 — 统一的关卡定义格式
##
## 使用方法:
##   1. 在 Godot 编辑器中 右键 -> New Resource -> LevelData 创建 .tres 文件
##   2. 或者在代码中直接 new() 后设置属性
##   3. 在 level_controller.gd 的 LEVELS 数组中引用


@export var title := "新关卡"
@export var instruction := "先点有螺丝的锚点，再点空位把它挪走。"
@export var complete_title := "关卡完成"
@export var complete_subtitle := "所有木板都已经离场。"
@export var anchors: Array[AnchorData] = []
@export var boards: Array[BoardData] = []


static func create(
	p_title: String,
	p_instruction: String,
	p_complete_title: String,
	p_complete_subtitle: String,
	p_anchors: Array[AnchorData],
	p_boards: Array[BoardData],
) -> LevelData:
	var data := LevelData.new()
	data.title = p_title
	data.instruction = p_instruction
	data.complete_title = p_complete_title
	data.complete_subtitle = p_complete_subtitle
	data.anchors = p_anchors
	data.boards = p_boards
	return data
