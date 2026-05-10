extends Node2D

## ── 统一尺寸体系 ──
## 螺丝直径 = 孔洞直径 = 44px (半径 22)
## 木条宽度 = 56px
## 孔洞最小间距 = 70px (远大于直径44px避免重叠)
## 木条上的孔洞 y 偏移 = 0 (宽度正中间)

const BOLT_DIAMETER := 44.0
const BOLT_RADIUS := 22.0
const BOARD_WIDTH := 56.0
const HOLE_SPACING := 80.0   ## 木条上相邻孔洞的标准间距
const ANCHOR_MIN_DIST := 70.0  ## 锚点之间的最小距离（避免底板孔洞重叠）

const VIEWPORT_SIZE := Vector2(540.0, 960.0)
const PLAY_ZONE_RECT := Rect2(20.0, 120.0, 500.0, 700.0)
const DEFAULT_INSTRUCTION := "先点有螺丝的锚点，再点空位把它挪走。"
const ANCHOR_SCENE := preload("res://scenes/anchor_point.tscn")
const BOARD_SCENE := preload("res://scenes/board_piece.tscn")
const UI_FONT: FontFile = preload("res://fonts/NotoSansCJKsc-Regular.otf")

const WOOD_TEXTURES := {
	1: preload("res://full_asset/wood_len_1.png"),
	2: preload("res://full_asset/wood_len_2.png"),
	3: preload("res://full_asset/wood_len_3.png"),
	4: preload("res://full_asset/wood_len_4.png"),
	5: preload("res://full_asset/wood_len_5.png"),
	6: preload("res://full_asset/wood_len_6.png"),
	7: preload("res://full_asset/wood_len_7.png"),
	8: preload("res://full_asset/wood_len_8.png"),
	9: preload("res://full_asset/wood_len_9.png"),
	10: preload("res://full_asset/wood_len_10.png"),
}


static func _make_anchors(arr: Array) -> Array[AnchorData]:
	var result: Array[AnchorData] = []
	for item in arr:
		result.append(AnchorData.create(item[0], item[1], item[2]))
	return result


static func _make_boards(arr: Array) -> Array[BoardData]:
	var result: Array[BoardData] = []
	for item in arr:
		var holes: Array[Vector2] = []
		for h in item[5]:
			holes.append(h)
		var anch: Array[String] = []
		for a in item[9]:
			anch.append(a)
		result.append(BoardData.create(
			item[0], item[1], item[2], item[3], item[4],
			holes, item[6], item[7], item[8], anch
		))
	return result


## 生成居中排列的孔洞偏移 (y=0, 沿x轴)
static func _centered_holes(n_holes: int, spacing: float = HOLE_SPACING) -> Array:
	var offsets := []
	if n_holes <= 0:
		return offsets
	var total_span := (n_holes - 1) * spacing
	var start_x := -total_span * 0.5
	for i in range(n_holes):
		offsets.append(Vector2(start_x + i * spacing, 0.0))
	return offsets


## 计算木条长度 = 孔洞跨度 + 两端余量
static func _board_len(n_holes: int, spacing: float = HOLE_SPACING) -> float:
	return (n_holes - 1) * spacing + BOLT_DIAMETER + 28.0


## 水平木条：传入 anchor 中心 x 坐标数组，返回 (center, length, holes) 列表
## 孔洞间距必须与 HOLE_SPACING 一致
static func _hboard(anchor_xs: Array, y: float) -> Array:
	var n := anchor_xs.size()
	assert(n >= 1)
	var min_x: float = anchor_xs[0]
	var max_x: float = anchor_xs[0]
	for x in anchor_xs:
		min_x = min(min_x, float(x))
		max_x = max(max_x, float(x))
	var center := Vector2((min_x + max_x) * 0.5, y)
	var length := (max_x - min_x) + BOLT_DIAMETER + 28.0
	var holes := []
	for x in anchor_xs:
		holes.append(Vector2(float(x) - center.x, 0.0))
	return [center, length, holes]


## 垂直木条：传入 anchor 中心 y 坐标数组（竖直方向的孔位置），生成竖直木条参数
## 返回 (center, length_along_vertical, holes_along_y) 
static func _vboard(anchor_ys: Array, x: float) -> Array:
	var n := anchor_ys.size()
	assert(n >= 1)
	var min_y: float = anchor_ys[0]
	var max_y: float = anchor_ys[0]
	for yv in anchor_ys:
		min_y = min(min_y, float(yv))
		max_y = max(max_y, float(yv))
	var center := Vector2(x, (min_y + max_y) * 0.5)
	# 木条是水平矩形后旋转 90 度，所以 x 方向仍然是 length
	var length := (max_y - min_y) + BOLT_DIAMETER + 28.0
	var holes := []
	for yv in anchor_ys:
		# 旋转后，局部x就是世界y方向的距离
		holes.append(Vector2(float(yv) - center.y, 0.0))
	return [center, length, holes]


static func _build_levels() -> Array[LevelData]:
	var levels: Array[LevelData] = []
	var W := BOARD_WIDTH  # 56

	# ────────────────────────────────────────────
	# 第1关：入门 — 1木条1螺丝1空位
	# ────────────────────────────────────────────
	levels.append(LevelData.create(
		"第1关：入门",
		"点击螺丝选中它，再点空孔洞把螺丝移走，让木条掉落。",
		"第1关通关", "接下来会有更多螺丝和木条！",
		_make_anchors([
			["a1", Vector2(270, 420), true],
			["a2", Vector2(400, 230), false],
		]),
		_make_boards([
			["b1", Vector2(270, 420), 0.0, 1, Vector2(_board_len(1), W),
			 [Vector2(0, 0)], 1, 0.25, 0.9, ["a1"]],
		])
	))

	# ────────────────────────────────────────────
	# 第2关：双螺丝停车位
	# ────────────────────────────────────────────
	# 锚点间距 80px，两螺丝在水平木条上，一个空位在远处
	levels.append(LevelData.create(
		"第2关：停车位",
		"木条有两颗螺丝，先移一颗到空位，再移另一颗。",
		"第2关通关", "下一关有遮挡关系。",
		_make_anchors([
			["a1", Vector2(190, 420), true],
			["a2", Vector2(350, 420), true],  # 160px间距，避免挤
			["p1", Vector2(420, 230), false],
		]),
		_make_boards([
			# 水平木条: 两孔间距160px
			["b1", Vector2(270, 420), 0.0, 2, Vector2(160.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-80, 0), Vector2(80, 0)], 1, 0.2, 0.4, ["a1", "a2"]],
		])
	))

	# ────────────────────────────────────────────
	# 第3关：先开路 — 短挡板遮挡了主板的停车位
	# ────────────────────────────────────────────
	# 布局：
	#   顶上 gate 上有螺丝，gate_park 在右上角空
	#   中间 main_park 被 gate_b 挡住（gate_b 水平跨过 main_park）
	#   底部 main_l/main_r 有螺丝，固定 main_b
	# 解法：先把 gate 的螺丝搬到 gate_park；gate_b 失去支撑掉落，露出 main_park；
	#      再把 main_l 搬到 main_park，最后把 main_r 搬到空出来的 main_l。
	# ────────────────────────────────────────────
	levels.append(LevelData.create(
		"第3关：先开路",
		"上方木条遮住了下方停车位。先把它的螺丝搬走让它掉下来。",
		"第3关通关", "接下来是多层结构。",
		_make_anchors([
			["gate",      Vector2(200, 260), true],
			["gate_park", Vector2(430, 220), false],
			["main_park", Vector2(270, 260), false],  # 被 gate_b 遮挡
			["main_l",    Vector2(180, 460), true],
			["main_r",    Vector2(360, 460), true],
		]),
		_make_boards([
			# 挡板：水平木条，盖住 gate 和 main_park 两个位置，但只有 gate 位有孔
			# 中心(235, 260)，长度140+44+28=212，2孔间距140但只有1孔在gate对齐
			# 简化：挡板只有1个孔（在gate位置）；木条 x 范围 覆盖 main_park
			# 木条中心 x = (200 + 270) / 2 = 235, 长度 = (270-200) + BOLT_DIAMETER + 28 = 70+72 = 142
			# 但这样还盖不住 main_park 右边缘。改成中心235，长度 150
			["gate_b", Vector2(235, 260), 0.0, 2, Vector2(150.0, W),
			 [Vector2(-35, 0)], 3, 0.25, 0.9, ["gate"]],
			# 主板: 2孔 间距180, 长度 180+72=252
			["main_b", Vector2(270, 460), 0.0, 4,
			 Vector2(180.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-90, 0), Vector2(90, 0)], 1, 0.18, 0.35,
			 ["main_l", "main_r"]],
		])
	))

	# ────────────────────────────────────────────
	# 第4关：纵横交错
	# 顶部 2 竖板从顶排拉到中排；中间1横板压住中排4孔；底部2竖板从中排拉到底排。
	# 关键：开局右上有停车位 p1，玩家先拆顶横板的任一螺丝挪过去。
	# ────────────────────────────────────────────
	levels.append(LevelData.create(
		"第4关：纵横交错",
		"横板压在竖板之上。先拆开横板，才能拆竖板。",
		"第4关通关", "接下来有共享螺丝。",
		_make_anchors([
			# 顶排 2 锚点（间距180）
			["t1", Vector2(180, 240), true],
			["t2", Vector2(360, 240), true],
			# 中排 2 锚点
			["m1", Vector2(180, 440), true],
			["m2", Vector2(360, 440), true],
			# 底排 2 锚点
			["b1", Vector2(180, 640), true],
			["b2", Vector2(360, 640), true],
			# 停车位
			["p1", Vector2(90, 200), false],
			["p2", Vector2(450, 200), false],
			["p3", Vector2(270, 740), false],
		]),
		_make_boards([
			# 顶横板：水平，2孔对齐 t1 t2
			["h_top", Vector2(270, 240), 0.0, 5,
			 Vector2(180.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-90, 0), Vector2(90, 0)], 3, 0.18, 0.35, ["t1", "t2"]],
			# 2竖板 t->m
			["v_l1", Vector2(180, 340), 90.0, 7,
			 Vector2(200.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-100, 0), Vector2(100, 0)], 2, 0.2, 0.4, ["t1", "m1"]],
			["v_r1", Vector2(360, 340), 90.0, 7,
			 Vector2(200.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-100, 0), Vector2(100, 0)], 2, 0.2, 0.4, ["t2", "m2"]],
			# 2竖板 m->b
			["v_l2", Vector2(180, 540), 90.0, 6,
			 Vector2(200.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-100, 0), Vector2(100, 0)], 1, 0.2, 0.4, ["m1", "b1"]],
			["v_r2", Vector2(360, 540), 90.0, 6,
			 Vector2(200.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-100, 0), Vector2(100, 0)], 1, 0.2, 0.4, ["m2", "b2"]],
			# 底横板
			["h_bot", Vector2(270, 640), 0.0, 4,
			 Vector2(180.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-90, 0), Vector2(90, 0)], 3, 0.18, 0.35, ["b1", "b2"]],
		])
	))

	# ────────────────────────────────────────────
	# 第5关：共享螺丝
	# ────────────────────────────────────────────
	# 三个锚点一字排开，共享中间螺丝
	# 两块木条分别连接 左-中 和 中-右；多个停车位保证可操作
	levels.append(LevelData.create(
		"第5关：共享螺丝",
		"中间螺丝同时固定两块木条。先拆独立螺丝，最后移走共享螺丝。",
		"第5关通关", "接下来更复杂。",
		_make_anchors([
			["left",   Vector2(150, 430), true],
			["shared", Vector2(270, 430), true],
			["right",  Vector2(390, 430), true],
			["p1",     Vector2(90, 230), false],
			["p2",     Vector2(270, 230), false],
			["p3",     Vector2(450, 230), false],
			["p4",     Vector2(270, 640), false],
		]),
		_make_boards([
			# 左板: 2孔间距120, 中心(210,430)
			["left_b", Vector2(210, 430), 0.0, 2,
			 Vector2(120.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-60, 0), Vector2(60, 0)], 1, 0.22, 0.42,
			 ["left", "shared"]],
			# 右板: 2孔间距120, 中心(330,430)
			["right_b", Vector2(330, 430), 0.0, 2,
			 Vector2(120.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-60, 0), Vector2(60, 0)], 2, 0.2, 0.36,
			 ["shared", "right"]],
		])
	))

	# ────────────────────────────────────────────
	# 第6关：梯田式多木条
	# ────────────────────────────────────────────
	# 3 层水平木条，每层2孔，依次错位堆叠。底部都有螺丝，顶部空位
	levels.append(LevelData.create(
		"第6关：梯田",
		"三层水平木条错位堆叠，逐层拆除。",
		"第6关通关", "接下来上更复杂的层叠。",
		_make_anchors([
			["t1", Vector2(180, 240), true],
			["t2", Vector2(360, 240), true],
			["m1", Vector2(150, 420), true],
			["m2", Vector2(390, 420), true],
			["bb1", Vector2(200, 600), true],
			["bb2", Vector2(340, 600), true],
			["p1", Vector2(90, 340), false],
			["p2", Vector2(450, 340), false],
			["p3", Vector2(270, 750), false],
		]),
		_make_boards([
			["b_top", Vector2(270, 240), 0.0, 4,
			 Vector2(180.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-90, 0), Vector2(90, 0)], 3, 0.2, 0.4, ["t1", "t2"]],
			["b_mid", Vector2(270, 420), 0.0, 5,
			 Vector2(240.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-120, 0), Vector2(120, 0)], 2, 0.2, 0.4, ["m1", "m2"]],
			["b_bot", Vector2(270, 600), 0.0, 4,
			 Vector2(140.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-70, 0), Vector2(70, 0)], 1, 0.22, 0.4, ["bb1", "bb2"]],
		])
	))

	# ────────────────────────────────────────────
	# 第7关：门型结构（竖+横+竖）
	# 两侧竖板 + 顶部横板挡住中间停车位
	# ────────────────────────────────────────────
	levels.append(LevelData.create(
		"第7关：门型结构",
		"两侧竖板被顶部横板压着。先拆顶板，再拆竖板。",
		"第7关通关", "最后一关是终极挑战！",
		_make_anchors([
			["t1", Vector2(150, 220), true],
			["t2", Vector2(390, 220), true],
			["m1", Vector2(150, 480), true],  # 被 v_l 的孔对齐
			["m2", Vector2(390, 480), true],
			["b1", Vector2(190, 660), true],
			["b2", Vector2(350, 660), true],
			# 停车位
			["p_top", Vector2(270, 220), false],  # 在顶板实体部分下方，被遮挡
			["p_bl",  Vector2(90, 400), false],
			["p_br",  Vector2(450, 400), false],
			["p_bot", Vector2(270, 740), false],
		]),
		_make_boards([
			# 顶部横板: 2孔对齐 t1 t2，正好盖住 p_top
			["h_top", Vector2(270, 220), 0.0, 5,
			 Vector2(240.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-120, 0), Vector2(120, 0)], 3, 0.18, 0.35, ["t1", "t2"]],
			# 左竖板
			["v_l", Vector2(150, 350), 90.0, 7,
			 Vector2(260.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-130, 0), Vector2(130, 0)], 2, 0.2, 0.4, ["t1", "m1"]],
			# 右竖板
			["v_r", Vector2(390, 350), 90.0, 7,
			 Vector2(260.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-130, 0), Vector2(130, 0)], 2, 0.2, 0.4, ["t2", "m2"]],
			# 底部横板（连接 m1 m2 跨度大）
			["h_mid", Vector2(270, 480), 0.0, 6,
			 Vector2(240.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-120, 0), Vector2(120, 0)], 1, 0.18, 0.35, ["m1", "m2"]],
			# 底部小横板
			["h_bot", Vector2(270, 660), 0.0, 4,
			 Vector2(160.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-80, 0), Vector2(80, 0)], 1, 0.18, 0.35, ["b1", "b2"]],
		])
	))

	# ────────────────────────────────────────────
	# 第8关：终极挑战 — 共享螺丝 + 多层门型
	# ────────────────────────────────────────────
	levels.append(LevelData.create(
		"第8关：终极挑战",
		"共享螺丝 + 多层门型结构。仔细规划拆解顺序。",
		"全部通关！", "恭喜你完成了所有关卡！",
		_make_anchors([
			# 顶层
			["t1", Vector2(150, 200), true],
			["t2", Vector2(270, 200), true],
			["t3", Vector2(390, 200), true],
			# 中上层（共享左右板）
			["u_l",     Vector2(150, 380), true],
			["u_share", Vector2(270, 380), true],  # 共享
			["u_r",     Vector2(390, 380), true],
			# 中下层
			["d_l", Vector2(150, 560), true],
			["d_r", Vector2(390, 560), true],
			# 底层
			["bb1", Vector2(180, 720), true],
			["bb2", Vector2(360, 720), true],
			# 停车位
			["p1", Vector2(90, 300), false],
			["p2", Vector2(450, 300), false],
			["p3", Vector2(90, 640), false],
			["p4", Vector2(450, 640), false],
		]),
		_make_boards([
			# 顶横板 3 孔
			["h_top", Vector2(270, 200), 0.0, 6,
			 Vector2(240.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-120, 0), Vector2(0, 0), Vector2(120, 0)], 4, 0.18, 0.35,
			 ["t1", "t2", "t3"]],
			# 左顶竖板 t1 -> u_l
			["v_tl", Vector2(150, 290), 90.0, 3,
			 Vector2(180.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-90, 0), Vector2(90, 0)], 3, 0.2, 0.4, ["t1", "u_l"]],
			# 中顶竖板 t2 -> u_share
			["v_tm", Vector2(270, 290), 90.0, 3,
			 Vector2(180.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-90, 0), Vector2(90, 0)], 3, 0.2, 0.4, ["t2", "u_share"]],
			# 右顶竖板 t3 -> u_r
			["v_tr", Vector2(390, 290), 90.0, 3,
			 Vector2(180.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-90, 0), Vector2(90, 0)], 3, 0.2, 0.4, ["t3", "u_r"]],
			# 中上共享板（左）：u_l - u_share
			["m_lshare", Vector2(210, 380), 0.0, 2,
			 Vector2(120.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-60, 0), Vector2(60, 0)], 2, 0.22, 0.42,
			 ["u_l", "u_share"]],
			# 中上共享板（右）：u_share - u_r
			["m_rshare", Vector2(330, 380), 0.0, 2,
			 Vector2(120.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-60, 0), Vector2(60, 0)], 2, 0.22, 0.42,
			 ["u_share", "u_r"]],
			# 两条底部竖板 u_l->d_l, u_r->d_r
			["v_bl", Vector2(150, 470), 90.0, 4,
			 Vector2(180.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-90, 0), Vector2(90, 0)], 1, 0.2, 0.4, ["u_l", "d_l"]],
			["v_br", Vector2(390, 470), 90.0, 4,
			 Vector2(180.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-90, 0), Vector2(90, 0)], 1, 0.2, 0.4, ["u_r", "d_r"]],
			# 底横板
			["h_bot", Vector2(270, 720), 0.0, 5,
			 Vector2(180.0 + BOLT_DIAMETER + 28.0, W),
			 [Vector2(-90, 0), Vector2(90, 0)], 1, 0.18, 0.35, ["bb1", "bb2"]],
		])
	))

	return levels


var LEVELS: Array[LevelData] = _build_levels()


@onready var play_zone: Area2D = $PlayZone
@onready var play_zone_shape: CollisionShape2D = $PlayZone/CollisionShape2D
@onready var anchors_container: Node2D = $LevelRoot/Anchors
@onready var boards_container: Node2D = $LevelRoot/Boards
@onready var joints_container: Node2D = $LevelRoot/SupportJoints
@onready var hud: Control = $CanvasLayer/HUD
@onready var level_label: Label = $CanvasLayer/HUD/LevelLabel
@onready var boards_out_label: Label = $CanvasLayer/HUD/BoardsOutLabel
@onready var instruction_label: Label = $CanvasLayer/HUD/InstructionLabel
@onready var restart_button: Button = $CanvasLayer/HUD/RestartButton
@onready var complete_overlay: CenterContainer = $CanvasLayer/HUD/CompleteOverlay
@onready var complete_label: Label = $CanvasLayer/HUD/CompleteOverlay/PanelContainer/VBoxContainer/CompleteLabel
@onready var complete_sub_label: Label = $CanvasLayer/HUD/CompleteOverlay/PanelContainer/VBoxContainer/CompleteSubLabel
@onready var complete_restart_button: Button = $CanvasLayer/HUD/CompleteOverlay/PanelContainer/VBoxContainer/CompleteRestartButton
@onready var complete_next_button: Button = $CanvasLayer/HUD/CompleteOverlay/PanelContainer/VBoxContainer/CompleteNextButton


var _anchors: Array[AnchorPoint] = []
var _boards: Array[BoardPiece] = []
var _anchor_by_id: Dictionary = {}
var _board_by_id: Dictionary = {}
var _anchor_joint_links: Dictionary = {}
var _anchor_board_links: Dictionary = {}
var _selected_anchor: AnchorPoint
var _boards_total := 0
var _boards_exited := 0
var _level_complete := false
var _current_level_index := 0
var _current_instruction := DEFAULT_INSTRUCTION
var _web_runtime_api_installed := false
var _web_runtime_callbacks: Array = []


func _ready() -> void:
	_configure_play_zone()
	_validate_levels()
	set_physics_process(true)
	play_zone.input_pickable = false
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	level_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	boards_out_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	instruction_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_apply_ui_font(hud)

	restart_button.pressed.connect(_restart_level)
	complete_restart_button.pressed.connect(_restart_level)
	complete_next_button.pressed.connect(_go_to_next_level)
	play_zone.body_exited.connect(_on_play_zone_body_exited)

	_install_web_runtime_api()
	_load_level(_current_level_index)
	_emit_web_runtime_event("ready")
	queue_redraw()


## 运行时校验：所有关卡的孔洞都不能重叠
func _validate_levels() -> void:
	for lv_i in range(LEVELS.size()):
		var lv: LevelData = LEVELS[lv_i]
		# 校验锚点之间的距离
		for i in range(lv.anchors.size()):
			for j in range(i + 1, lv.anchors.size()):
				var d := lv.anchors[i].position.distance_to(lv.anchors[j].position)
				if d < ANCHOR_MIN_DIST:
					push_warning("Level %d: 锚点 %s 与 %s 距离 %.1f 过近(需≥%.0f)" %
						[lv_i + 1, lv.anchors[i].id, lv.anchors[j].id, d, ANCHOR_MIN_DIST])


func _physics_process(_delta: float) -> void:
	_refresh_anchor_cover_state()
	queue_redraw()


func _draw() -> void:
	# 背景
	draw_rect(Rect2(Vector2.ZERO, VIEWPORT_SIZE), Color(0.32, 0.22, 0.14, 1.0), true)

	# 底板
	draw_rect(PLAY_ZONE_RECT, Color(0.92, 0.75, 0.48, 1.0), true)
	draw_rect(PLAY_ZONE_RECT, Color(0.45, 0.28, 0.14, 1.0), false, 6.0)
	draw_rect(PLAY_ZONE_RECT.grow(-4.0), Color(1.0, 0.92, 0.75, 0.6), false, 1.5)

	# 底板贯穿孔洞
	for anchor in _anchors:
		if not is_instance_valid(anchor):
			continue
		var pos: Vector2 = anchor.position
		draw_circle(pos, BOLT_RADIUS + 1.0, Color(0.25, 0.16, 0.08, 1.0))
		draw_circle(pos, BOLT_RADIUS - 1.0, Color(0.05, 0.03, 0.02, 1.0))
		draw_arc(pos + Vector2(0, 1.0), BOLT_RADIUS - 3.0, PI * 1.15, PI * 1.85,
			20, Color(0.55, 0.40, 0.25, 0.7), 2.0, true)


func _configure_play_zone() -> void:
	var shape := RectangleShape2D.new()
	shape.size = PLAY_ZONE_RECT.size
	play_zone.position = PLAY_ZONE_RECT.position + (PLAY_ZONE_RECT.size * 0.5)
	play_zone_shape.shape = shape


func _apply_ui_font(root: Control) -> void:
	root.add_theme_font_override("font", UI_FONT)
	for child in root.get_children():
		var child_control := child as Control
		if child_control == null:
			continue
		_apply_ui_font(child_control)


func _get_texture_for_index(idx: int) -> Texture2D:
	if WOOD_TEXTURES.has(idx):
		return WOOD_TEXTURES[idx]
	return WOOD_TEXTURES[1]


func _load_level(level_index: int) -> void:
	if level_index < 0 or level_index >= LEVELS.size():
		return

	_clear_selection()
	_clear_level_nodes()

	_current_level_index = level_index
	_level_complete = false
	_boards_exited = 0
	complete_overlay.visible = false

	var level_data: LevelData = LEVELS[level_index]
	_current_instruction = level_data.instruction if not level_data.instruction.is_empty() else DEFAULT_INSTRUCTION

	for anchor_data in level_data.anchors:
		var anchor: AnchorPoint = ANCHOR_SCENE.instantiate()
		anchor.name = anchor_data.id if not anchor_data.id.is_empty() else "Anchor"
		anchor.position = anchor_data.position
		anchor.occupied = anchor_data.occupied
		anchors_container.add_child(anchor)
		anchor.anchor_pressed.connect(_on_anchor_pressed)
		_anchors.append(anchor)
		_anchor_by_id[anchor.name] = anchor

	for board_data in level_data.boards:
		var board: BoardPiece = BOARD_SCENE.instantiate()
		board.name = board_data.id if not board_data.id.is_empty() else "Board"
		board.position = board_data.position
		board.rotation = deg_to_rad(board_data.rotation_degrees)
		board.texture = _get_texture_for_index(board_data.texture_index)
		board.collision_size = board_data.collision_size
		var typed_holes: Array[Vector2] = []
		for h in board_data.hole_offsets:
			typed_holes.append(h)
		board.hole_offsets = typed_holes
		board.render_order = board_data.render_order
		board.linear_damp = board_data.linear_damp
		board.angular_damp = board_data.angular_damp
		boards_container.add_child(board)
		_boards.append(board)
		_board_by_id[board.name] = board

		for attached_anchor_id in board_data.attached_anchors:
			var attached_anchor: AnchorPoint = _anchor_by_id.get(attached_anchor_id)
			if attached_anchor == null:
				continue
			_attach_board_if_possible(board, attached_anchor)

	_boards_total = _boards.size()
	level_label.text = level_data.title
	_refresh_complete_overlay(level_data)
	_update_hud()
	_refresh_anchor_cover_state()
	_set_instruction(_current_instruction)
	_emit_web_runtime_event("level_loaded")


func _clear_level_nodes() -> void:
	# 先清空缓存的引用，避免后续代码（信号回调等）访问被释放的节点
	_anchors.clear()
	_boards.clear()
	_anchor_by_id.clear()
	_board_by_id.clear()
	_anchor_joint_links.clear()
	_anchor_board_links.clear()
	_selected_anchor = null

	# 使用 queue_free 延迟释放，并立即从父节点移除避免重复迭代
	for joint in joints_container.get_children():
		joints_container.remove_child(joint)
		joint.queue_free()
	for board in boards_container.get_children():
		boards_container.remove_child(board)
		board.queue_free()
	for anchor in anchors_container.get_children():
		anchors_container.remove_child(anchor)
		anchor.queue_free()


func _refresh_complete_overlay(level_data: LevelData) -> void:
	var has_next_level := _current_level_index < LEVELS.size() - 1
	complete_label.text = level_data.complete_title
	complete_sub_label.text = level_data.complete_subtitle
	complete_restart_button.text = "重玩本关"
	complete_next_button.visible = has_next_level


func _on_anchor_pressed(anchor: AnchorPoint) -> void:
	if _level_complete:
		return

	if _selected_anchor == null:
		if not anchor.has_bolt():
			_set_instruction("先选一颗有螺丝的锚点。")
			return
		_selected_anchor = anchor
		_selected_anchor.set_selected(true)
		_set_instruction("已选中螺丝，点击一个空位把它放过去。")
		return

	if anchor == _selected_anchor:
		_clear_selection()
		_set_instruction(_current_instruction)
		return

	if anchor.has_bolt():
		_selected_anchor.set_selected(false)
		_selected_anchor = anchor
		_selected_anchor.set_selected(true)
		_set_instruction("已切换螺丝，选择一个空位继续。")
		return

	if _is_anchor_blocked(anchor):
		_set_instruction("这个空位被木条的实体部分挡住了。")
		return

	_move_selected_bolt(anchor)


func _move_selected_bolt(target_anchor: AnchorPoint) -> void:
	var source_anchor := _selected_anchor
	var source_anchor_id := source_anchor.name
	var target_anchor_id := target_anchor.name
	var detached_boards := _detach_anchor(source_anchor)
	source_anchor.set_bolt_present(false)
	source_anchor.set_selected(false)
	target_anchor.set_bolt_present(true)
	_selected_anchor = null
	var attached_boards := _attach_all_possible_boards(target_anchor)
	_refresh_anchor_cover_state()

	var partially_supported_boards := 0
	var released_boards := 0
	for board_variant in detached_boards:
		var board := board_variant as BoardPiece
		if board == null:
			continue
		if not is_instance_valid(board) or board.has_exited:
			continue
		if _is_board_attached_to_anchor(board, target_anchor):
			continue
		board.on_detached(Vector2.ZERO, 70.0)
		if _get_board_support_count(board) > 0:
			partially_supported_boards += 1
		else:
			released_boards += 1

	var move_event_extra := {
		"source_anchor_id": source_anchor_id,
		"target_anchor_id": target_anchor_id,
		"detached_board_count": detached_boards.size(),
		"attached_board_count": attached_boards.size(),
		"released_board_count": released_boards,
		"partially_supported_board_count": partially_supported_boards,
	}

	if released_boards > 0:
		if released_boards > 1:
			_set_instruction("共享螺丝被挪开了，多块木条都松开了！")
		else:
			_set_instruction("木条松开了，等它掉出区域。")
		_emit_web_runtime_event("bolt_moved", move_event_extra)
		return

	if partially_supported_boards > 0:
		if detached_boards.size() > 1:
			_set_instruction("共享螺丝同时固定多块木条，先处理剩下的支撑。")
		else:
			_set_instruction("木条还挂着，继续拆下一颗支撑螺丝。")
		_emit_web_runtime_event("bolt_moved", move_event_extra)
		return

	if attached_boards.size() > 0:
		if attached_boards.size() > 1:
			_set_instruction("螺丝穿过了重叠孔位，同时固定了多块木条。")
		else:
			_set_instruction("螺丝移动成功。")
		_emit_web_runtime_event("bolt_moved", move_event_extra)
		return

	_set_instruction("停车位腾出来了，继续拆剩下的螺丝。")
	_emit_web_runtime_event("bolt_moved", move_event_extra)


func _attach_board_if_possible(board: BoardPiece, anchor: AnchorPoint) -> bool:
	if not is_instance_valid(board):
		return false
	if board.has_exited:
		return false
	if not anchor.has_bolt():
		return false
	# 严格对齐：木条孔中心必须在锚点的容差内
	if not board.has_aligned_hole_at(anchor.global_position):
		return false
	if _is_board_attached_to_anchor(board, anchor):
		return false

	var support_joint := PinJoint2D.new()
	support_joint.name = "%s_%sJoint" % [board.name, anchor.name]
	joints_container.add_child(support_joint)

	var support_body := anchor.get_support_body()
	support_body.global_position = anchor.global_position
	support_joint.global_position = anchor.global_position
	support_joint.set_node_a(support_joint.get_path_to(support_body))
	support_joint.set_node_b(support_joint.get_path_to(board))

	var linked_boards: Array = _anchor_board_links.get(anchor, [])
	linked_boards.append(board)
	_anchor_board_links[anchor] = linked_boards

	var linked_joints: Array = _anchor_joint_links.get(anchor, [])
	linked_joints.append(support_joint)
	_anchor_joint_links[anchor] = linked_joints
	return true


func _attach_all_possible_boards(anchor: AnchorPoint) -> Array:
	_prune_invalid_boards()
	var attached_boards: Array = []
	for board in _boards:
		if _attach_board_if_possible(board, anchor):
			attached_boards.append(board)
	return attached_boards


func _detach_anchor(anchor: AnchorPoint) -> Array:
	var detached_boards := _get_anchor_boards(anchor)
	for board_variant in detached_boards:
		var board := board_variant as BoardPiece
		if board == null:
			continue
		_detach_board_from_anchor(anchor, board)
	return detached_boards


func _detach_board_from_anchor(anchor: AnchorPoint, board: BoardPiece) -> void:
	var linked_boards: Array = _anchor_board_links.get(anchor, [])
	var board_index := linked_boards.find(board)
	if board_index == -1:
		return

	var linked_joints: Array = _anchor_joint_links.get(anchor, [])
	var support_joint: PinJoint2D = null
	if board_index < linked_joints.size():
		support_joint = linked_joints[board_index]
		linked_joints.remove_at(board_index)

	linked_boards.remove_at(board_index)
	if is_instance_valid(support_joint):
		support_joint.set_node_a(NodePath(""))
		support_joint.set_node_b(NodePath(""))
		support_joint.queue_free()

	if linked_boards.is_empty():
		_anchor_board_links.erase(anchor)
		_anchor_joint_links.erase(anchor)
		return

	_anchor_board_links[anchor] = linked_boards
	_anchor_joint_links[anchor] = linked_joints


func _get_anchor_boards(anchor: AnchorPoint) -> Array:
	var linked_boards: Array = _anchor_board_links.get(anchor, [])
	return linked_boards.duplicate()


func _is_board_attached_to_anchor(board: BoardPiece, anchor: AnchorPoint) -> bool:
	return _get_anchor_boards(anchor).has(board)


## 锚点是否被任何木条的"实体部分"遮挡
## 规则：木条圆形锚点范围与实体部分（排除对齐孔）任何重叠都算阻挡
func _is_anchor_blocked(anchor: AnchorPoint) -> bool:
	_prune_invalid_boards()
	for board in _boards:
		if not is_instance_valid(board):
			continue
		if board.has_exited:
			continue
		if board.blocks_anchor_circle(anchor.global_position, BOLT_RADIUS):
			return true
	return false


func _on_play_zone_body_exited(body: Node2D) -> void:
	var board := body as BoardPiece
	if board == null:
		return
	if board.has_exited:
		return

	board.mark_exited()
	_detach_all_board_anchors(board, true)
	_boards.erase(board)
	_board_by_id.erase(board.name)
	_boards_exited += 1
	_update_hud()
	_refresh_anchor_cover_state()

	if _boards_exited >= _boards_total:
		_level_complete = true
		complete_overlay.visible = true
		_set_instruction("所有木条都已离场！")
		_emit_web_runtime_event("level_complete", {"board_id": board.name})
	else:
		_set_instruction("有木条离场了，继续清空剩下的。")
		_emit_web_runtime_event("board_exited", {"board_id": board.name})

	board.queue_free()


func _update_hud() -> void:
	boards_out_label.text = "木条出界：%d / %d" % [_boards_exited, _boards_total]


func _clear_selection() -> void:
	if _selected_anchor == null:
		return
	if is_instance_valid(_selected_anchor):
		_selected_anchor.set_selected(false)
	_selected_anchor = null


func _set_instruction(text: String) -> void:
	instruction_label.text = text


func _prune_invalid_boards() -> void:
	var valid_boards: Array[BoardPiece] = []
	for board_variant in _boards:
		if not is_instance_valid(board_variant):
			continue
		var board := board_variant as BoardPiece
		if board == null:
			continue
		valid_boards.append(board)
	_boards = valid_boards


func _refresh_anchor_cover_state() -> void:
	_prune_invalid_boards()
	for anchor in _anchors:
		if not is_instance_valid(anchor):
			continue
		anchor.set_covered_by_board(_is_anchor_blocked(anchor))


func _detach_all_board_anchors(board: BoardPiece, clear_bolts := false) -> void:
	var anchors_to_clear: Array[AnchorPoint] = []
	for anchor_variant in _anchor_board_links.keys():
		var anchor := anchor_variant as AnchorPoint
		if anchor == null:
			continue
		if _is_board_attached_to_anchor(board, anchor):
			anchors_to_clear.append(anchor)

	for anchor in anchors_to_clear:
		_detach_board_from_anchor(anchor, board)
		if clear_bolts and _get_anchor_boards(anchor).is_empty():
			anchor.set_bolt_present(false)


func _get_board_support_count(board: BoardPiece) -> int:
	var support_count := 0
	for linked_boards in _anchor_board_links.values():
		for linked_board_variant in linked_boards:
			if linked_board_variant == board:
				support_count += 1
	return support_count


func _restart_level() -> void:
	_load_level(_current_level_index)


func _go_to_next_level() -> void:
	if _current_level_index >= LEVELS.size() - 1:
		return
	_load_level(_current_level_index + 1)


func _get_level_progress() -> float:
	if _boards_total <= 0:
		return 1.0
	return clampf(float(_boards_exited) / float(_boards_total), 0.0, 1.0)


func _anchor_to_runtime_state(anchor: AnchorPoint) -> Dictionary:
	return {
		"id": anchor.name,
		"x": anchor.position.x,
		"y": anchor.position.y,
		"has_bolt": anchor.has_bolt(),
		"blocked": _is_anchor_blocked(anchor),
	}


func _board_to_runtime_state(board: BoardPiece) -> Dictionary:
	var attached_anchor_ids := []
	for anchor_variant in _anchor_board_links.keys():
		var anchor := anchor_variant as AnchorPoint
		if anchor == null:
			continue
		if _is_board_attached_to_anchor(board, anchor):
			attached_anchor_ids.append(anchor.name)

	return {
		"id": board.name,
		"x": board.position.x,
		"y": board.position.y,
		"rotation": board.rotation,
		"support_count": _get_board_support_count(board),
		"attached_anchor_ids": attached_anchor_ids,
		"has_exited": board.has_exited,
	}


func _get_runtime_state() -> Dictionary:
	_prune_invalid_boards()
	_refresh_anchor_cover_state()

	var anchors_state := []
	for anchor in _anchors:
		if not is_instance_valid(anchor):
			continue
		anchors_state.append(_anchor_to_runtime_state(anchor))

	var boards_state := []
	for board in _boards:
		if not is_instance_valid(board):
			continue
		boards_state.append(_board_to_runtime_state(board))

	return {
		"schema_version": 1,
		"level_index": _current_level_index,
		"level_number": _current_level_index + 1,
		"level_count": LEVELS.size(),
		"level_title": level_label.text,
		"level_complete": _level_complete,
		"progress": _get_level_progress(),
		"boards_exited": _boards_exited,
		"boards_total": _boards_total,
		"boards_remaining": max(_boards_total - _boards_exited, 0),
		"instruction": instruction_label.text,
		"selected_anchor_id": _selected_anchor.name if _selected_anchor != null and is_instance_valid(_selected_anchor) else "",
		"anchors": anchors_state,
		"boards": boards_state,
	}


func _install_web_runtime_api() -> void:
	if _web_runtime_api_installed:
		return
	if not OS.has_feature("web"):
		return

	var window: JavaScriptObject = JavaScriptBridge.get_interface("window")
	if window == null:
		return

	var api: JavaScriptObject = JavaScriptBridge.create_object("Object")
	var restart_callback: JavaScriptObject = JavaScriptBridge.create_callback(_web_restart_level)
	var go_to_level_callback: JavaScriptObject = JavaScriptBridge.create_callback(_web_go_to_level)
	var move_bolt_callback: JavaScriptObject = JavaScriptBridge.create_callback(_web_move_bolt)

	api["ready"] = false
	api["schemaVersion"] = 1
	api["lastState"] = null
	api["lastActionResult"] = null
	api["_restart"] = restart_callback
	api["_goToLevel"] = go_to_level_callback
	api["_moveBolt"] = move_bolt_callback
	window["BoltGame"] = api

	# Keep callback references alive for the page lifetime.
	_web_runtime_callbacks = [
		restart_callback,
		go_to_level_callback,
		move_bolt_callback,
	]

	JavaScriptBridge.eval("""
		(() => {
			const api = window.BoltGame;
			const godotRestart = api._restart;
			const godotGoToLevel = api._goToLevel;
			const godotMoveBolt = api._moveBolt;
			api.ready = true;
			api.getState = () => api.lastState == null ? null : JSON.parse(JSON.stringify(api.lastState));
			api.getStateJSON = () => JSON.stringify(api.getState());
			api.getProgress = () => api.getState().progress;
			api.getLevelNumber = () => api.getState().level_number;
			api.restart = () => {
				api.lastActionResult = null;
				godotRestart();
				return api.lastActionResult;
			};
			api.goToLevel = (levelNumber) => {
				api.lastActionResult = null;
				godotGoToLevel(levelNumber);
				return api.lastActionResult;
			};
			api.moveBolt = (sourceAnchorId, targetAnchorId) => {
				api.lastActionResult = null;
				godotMoveBolt(sourceAnchorId, targetAnchorId);
				return api.lastActionResult;
			};
			api.onEvent = (listener) => {
				window.addEventListener("bolt-game-event", (event) => listener(event.detail));
			};
			api.postStateToBridge = (reason = "manual") => {
				const state = api.getState();
				if (state == null) {
					return false;
				}
				fetch("http://127.0.0.1:8011/state", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						source: "BoltGame",
						reason,
						href: window.location.href,
						title: document.title,
						timestamp: Date.now(),
						state,
					}),
				}).catch(() => {});
				return true;
			};
			const params = new URLSearchParams(window.location.search);
			const rawBridgeInterval = Number(params.get("bridgeInterval") ?? "1000");
			const bridgeInterval = Number.isFinite(rawBridgeInterval)
				? Math.max(50, Math.min(rawBridgeInterval, 60000))
				: 1000;
			api.bridgeIntervalMs = bridgeInterval;
			api.bridgeTimer = bridgeInterval > 0
				? setInterval(() => api.postStateToBridge("snapshot"), bridgeInterval)
				: null;
			window.addEventListener("bolt-game-event", (event) => {
				api.postStateToBridge(event.detail?.type || "event");
			});
		})();
	""", true)
	_web_runtime_api_installed = true


func _emit_web_runtime_event(event_type: String, extra := {}) -> void:
	if not _web_runtime_api_installed:
		return

	var detail := {
		"type": event_type,
		"state": _get_runtime_state(),
		"extra": extra,
	}
	JavaScriptBridge.eval(
		"""
		(() => {
			const detail = %s;
			if (window.BoltGame) {
				window.BoltGame.lastState = detail.state;
			}
			window.dispatchEvent(new CustomEvent('bolt-game-event', { detail }));
		})();
		""" % JSON.stringify(detail),
		true
	)


func _set_web_action_result(action: String, ok: bool, reason := "") -> void:
	if not _web_runtime_api_installed:
		return

	var result := {
		"action": action,
		"ok": ok,
		"reason": reason,
		"state": _get_runtime_state(),
	}
	JavaScriptBridge.eval(
		"if (window.BoltGame) { window.BoltGame.lastActionResult = %s; }" % JSON.stringify(result),
		true
	)


func _web_restart_level(_args: Array) -> bool:
	_restart_level()
	_set_web_action_result("restart", true)
	return true


func _web_go_to_level(args: Array) -> bool:
	if args.is_empty():
		_set_web_action_result("goToLevel", false, "missing_level_number")
		return false

	var level_number := int(args[0])
	var level_index := level_number - 1
	if level_index < 0 or level_index >= LEVELS.size():
		_set_web_action_result("goToLevel", false, "level_out_of_range")
		return false

	_load_level(level_index)
	_set_web_action_result("goToLevel", true)
	return true


func _web_move_bolt(args: Array) -> bool:
	if args.size() < 2:
		_set_web_action_result("moveBolt", false, "missing_anchor_ids")
		return false
	if _level_complete:
		_set_web_action_result("moveBolt", false, "level_complete")
		return false

	var source_anchor_id := str(args[0])
	var target_anchor_id := str(args[1])
	var source_anchor := _anchor_by_id.get(source_anchor_id) as AnchorPoint
	var target_anchor := _anchor_by_id.get(target_anchor_id) as AnchorPoint
	if source_anchor == null or target_anchor == null:
		_set_web_action_result("moveBolt", false, "anchor_not_found")
		return false
	if not source_anchor.has_bolt():
		_set_web_action_result("moveBolt", false, "source_has_no_bolt")
		return false
	if target_anchor.has_bolt():
		_set_web_action_result("moveBolt", false, "target_already_has_bolt")
		return false
	if _is_anchor_blocked(target_anchor):
		_set_web_action_result("moveBolt", false, "target_blocked")
		return false

	_clear_selection()
	_selected_anchor = source_anchor
	source_anchor.set_selected(true)
	_move_selected_bolt(target_anchor)
	_set_web_action_result("moveBolt", true)
	return true
