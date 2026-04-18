extends Node2D


const PLAY_ZONE_RECT := Rect2(110.0, 90.0, 1060.0, 560.0)
const DEFAULT_INSTRUCTION := "先点有螺丝的锚点，再点空位把它挪走。"
const ANCHOR_SCENE := preload("res://scenes/anchor_point.tscn")
const BOARD_SCENE := preload("res://scenes/board_piece.tscn")
const WOOD_SHORT := preload("res://full_asset/wood_len_1.png")
const WOOD_COMPACT := preload("res://full_asset/wood_len_2.png")
const WOOD_MEDIUM := preload("res://full_asset/wood_len_3.png")
const WOOD_LONG := preload("res://full_asset/wood_len_4.png")
const WOOD_WIDE := preload("res://full_asset/wood_len_6.png")

# Levels stay in a simple dictionary array so we can grow content without
# touching the scene hierarchy. Layouts can now use blocked parking slots and
# shared screws that pin more than one board at the same anchor.
const LEVELS := [
	{
		"title": "第一关：入门",
		"instruction": "先点木板上的螺丝，再点右上角空位，让唯一的木板掉出场外。",
		"complete_title": "第一关通关",
		"complete_subtitle": "下一关会加入双螺丝和停车位管理。",
		"anchors": [
			{
				"id": "start_anchor",
				"position": Vector2(430.0, 250.0),
				"occupied": true,
			},
			{
				"id": "finish_anchor",
				"position": Vector2(920.0, 210.0),
				"occupied": false,
			},
		],
		"boards": [
			{
				"id": "board_1",
				"position": Vector2(430.0, 286.0),
				"texture": WOOD_SHORT,
				"collision_size": Vector2(176.0, 82.0),
				"hole_offsets": [Vector2(0.0, -36.0)],
				"render_order": 1,
				"linear_damp": 0.25,
				"angular_damp": 0.9,
				"attached_anchor": "start_anchor",
			},
		],
	},
	{
		"title": "第二关：停车位",
		"instruction": "先把左下螺丝停到底部空位，再把那颗停车螺丝挪回已经腾空的位置，最后拆掉仍在支撑木板的那颗螺丝。",
		"complete_title": "第二关通关",
		"complete_subtitle": "第三关会加入两块木板和被挡住的关键停车位。",
		"anchors": [
			{
				"id": "left_anchor",
				"position": Vector2(346.0, 407.0),
				"occupied": true,
			},
			{
				"id": "right_anchor",
				"position": Vector2(678.0, 239.0),
				"occupied": true,
			},
			{
				"id": "spare_anchor",
				"position": Vector2(752.0, 548.0),
				"occupied": false,
			},
		],
		"boards": [
			{
				"id": "board_1",
				"position": Vector2(512.0, 323.0),
				"rotation_degrees": -27.0,
				"texture": WOOD_LONG,
				"collision_size": Vector2(458.0, 68.0),
				"hole_offsets": [Vector2(-186.0, 0.0), Vector2(186.0, 0.0)],
				"render_order": 1,
				"linear_damp": 0.18,
				"angular_damp": 0.22,
				"attached_anchors": ["left_anchor", "right_anchor"],
			},
		],
	},
	{
		"title": "第三关：先开路",
		"instruction": "先拆掉上面的挡板，露出主木板要用的停车位；再按第二关的方法，依次挪走下方双螺丝木板。",
		"complete_title": "第三关通关",
		"complete_subtitle": "最后一关会把这套思路扩成三层结构。",
		"anchors": [
			{
				"id": "gate_anchor",
				"position": Vector2(530.0, 200.0),
				"occupied": true,
			},
			{
				"id": "gate_park",
				"position": Vector2(980.0, 176.0),
				"occupied": false,
			},
			{
				"id": "main_left",
				"position": Vector2(350.0, 460.0),
				"occupied": true,
			},
			{
				"id": "main_right",
				"position": Vector2(742.0, 460.0),
				"occupied": true,
			},
			{
				"id": "main_park",
				"position": Vector2(574.0, 236.0),
				"occupied": false,
			},
		],
		"boards": [
			{
				"id": "gate_board",
				"position": Vector2(530.0, 236.0),
				"texture": WOOD_SHORT,
				"collision_size": Vector2(176.0, 82.0),
				"hole_offsets": [Vector2(0.0, -36.0)],
				"render_order": 3,
				"linear_damp": 0.25,
				"angular_damp": 0.9,
				"attached_anchor": "gate_anchor",
			},
			{
				"id": "main_board",
				"position": Vector2(546.0, 460.0),
				"texture": WOOD_LONG,
				"collision_size": Vector2(458.0, 68.0),
				"hole_offsets": [Vector2(-196.0, 0.0), Vector2(196.0, 0.0)],
				"render_order": 1,
				"linear_damp": 0.18,
				"angular_damp": 0.35,
				"attached_anchors": ["main_left", "main_right"],
			},
		],
	},
	{
		"title": "第四关：三层结构",
		"instruction": "先拆顶层挡板，再用露出来的停车位拆中层桥板；最后把底部长板的两颗支撑螺丝依次停到最终停车位。",
		"complete_title": "第四关通关",
		"complete_subtitle": "最后一关会首次引入一颗螺丝同时固定两块木板。",
		"anchors": [
			{
				"id": "gate_anchor",
				"position": Vector2(470.0, 180.0),
				"occupied": true,
			},
			{
				"id": "gate_park",
				"position": Vector2(1012.0, 174.0),
				"occupied": false,
			},
			{
				"id": "bridge_left",
				"position": Vector2(388.0, 314.0),
				"occupied": true,
			},
			{
				"id": "bridge_right",
				"position": Vector2(708.0, 314.0),
				"occupied": true,
			},
			{
				"id": "bridge_park",
				"position": Vector2(520.0, 224.0),
				"occupied": false,
			},
			{
				"id": "final_left",
				"position": Vector2(360.0, 514.0),
				"occupied": true,
			},
			{
				"id": "final_right",
				"position": Vector2(808.0, 514.0),
				"occupied": true,
			},
			{
				"id": "final_park",
				"position": Vector2(590.0, 314.0),
				"occupied": false,
			},
		],
		"boards": [
			{
				"id": "gate_board",
				"position": Vector2(470.0, 216.0),
				"texture": WOOD_SHORT,
				"collision_size": Vector2(176.0, 82.0),
				"hole_offsets": [Vector2(0.0, -36.0)],
				"render_order": 4,
				"linear_damp": 0.25,
				"angular_damp": 0.9,
				"attached_anchor": "gate_anchor",
			},
			{
				"id": "bridge_board",
				"position": Vector2(548.0, 314.0),
				"texture": WOOD_MEDIUM,
				"collision_size": Vector2(388.0, 68.0),
				"hole_offsets": [Vector2(-160.0, 0.0), Vector2(160.0, 0.0)],
				"render_order": 2,
				"linear_damp": 0.2,
				"angular_damp": 0.42,
				"attached_anchors": ["bridge_left", "bridge_right"],
			},
			{
				"id": "final_board",
				"position": Vector2(584.0, 514.0),
				"texture": WOOD_WIDE,
				"collision_size": Vector2(548.0, 68.0),
				"hole_offsets": [Vector2(-224.0, 0.0), Vector2(224.0, 0.0)],
				"render_order": 1,
				"linear_damp": 0.18,
				"angular_damp": 0.35,
				"attached_anchors": ["final_left", "final_right"],
			},
		],
	},
	{
		"title": "第五关：共享螺丝",
		"instruction": "先把上方挡板挪开，露出被盖住的孔位；再处理左右两块木板的单独支撑，最后把中间那颗共享螺丝挪走，让两块木板一起松开。",
		"complete_title": "第五关通关",
		"complete_subtitle": "共享螺丝和遮挡孔位这两套规则都已经接进来了。",
		"anchors": [
			{
				"id": "gate_anchor",
				"position": Vector2(424.0, 226.0),
				"occupied": true,
			},
			{
				"id": "top_park",
				"position": Vector2(626.0, 226.0),
				"occupied": false,
			},
			{
				"id": "final_park",
				"position": Vector2(844.0, 226.0),
				"occupied": false,
			},
			{
				"id": "gate_park",
				"position": Vector2(1000.0, 206.0),
				"occupied": false,
			},
			{
				"id": "left_anchor",
				"position": Vector2(336.0, 470.0),
				"occupied": true,
			},
			{
				"id": "shared_anchor",
				"position": Vector2(552.0, 470.0),
				"occupied": true,
			},
			{
				"id": "bottom_anchor",
				"position": Vector2(710.0, 628.0),
				"occupied": true,
			},
		],
		"boards": [
			{
				"id": "gate_board",
				"position": Vector2(525.0, 226.0),
				"texture": WOOD_MEDIUM,
				"collision_size": Vector2(338.0, 68.0),
				"hole_offsets": [Vector2(-101.0, 0.0)],
				"render_order": 4,
				"linear_damp": 0.25,
				"angular_damp": 0.9,
				"attached_anchor": "gate_anchor",
			},
			{
				"id": "left_board",
				"position": Vector2(444.0, 470.0),
				"texture": WOOD_MEDIUM,
				"collision_size": Vector2(338.0, 68.0),
				"hole_offsets": [Vector2(-108.0, 0.0), Vector2(108.0, 0.0)],
				"render_order": 1,
				"linear_damp": 0.22,
				"angular_damp": 0.42,
				"attached_anchors": ["left_anchor", "shared_anchor"],
			},
			{
				"id": "right_board",
				"position": Vector2(631.0, 549.0),
				"rotation_degrees": 45.0,
				"texture": WOOD_COMPACT,
				"collision_size": Vector2(250.0, 68.0),
				"hole_offsets": [Vector2(-112.0, 0.0), Vector2(112.0, 0.0)],
				"render_order": 2,
				"linear_damp": 0.2,
				"angular_damp": 0.36,
				"attached_anchors": ["shared_anchor", "bottom_anchor"],
			},
		],
	},
]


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


func _ready() -> void:
	_configure_play_zone()
	set_physics_process(true)
	play_zone.input_pickable = false
	hud.mouse_filter = Control.MOUSE_FILTER_IGNORE
	level_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	boards_out_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	instruction_label.mouse_filter = Control.MOUSE_FILTER_IGNORE

	restart_button.pressed.connect(_restart_level)
	complete_restart_button.pressed.connect(_restart_level)
	complete_next_button.pressed.connect(_go_to_next_level)
	play_zone.body_exited.connect(_on_play_zone_body_exited)

	_load_level(_current_level_index)
	queue_redraw()


func _physics_process(_delta: float) -> void:
	_refresh_anchor_cover_state()


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, get_viewport_rect().size), Color(0.96, 0.93, 0.88, 1.0), true)
	draw_rect(PLAY_ZONE_RECT, Color(0.63, 0.48, 0.33, 0.7), false, 4.0)
	draw_rect(PLAY_ZONE_RECT.grow(-12.0), Color(1.0, 0.98, 0.93, 0.48), false, 2.0)


func _configure_play_zone() -> void:
	var shape := RectangleShape2D.new()
	shape.size = PLAY_ZONE_RECT.size
	play_zone.position = PLAY_ZONE_RECT.position + (PLAY_ZONE_RECT.size * 0.5)
	play_zone_shape.shape = shape


func _load_level(level_index: int) -> void:
	if level_index < 0 or level_index >= LEVELS.size():
		return

	_clear_selection()
	_clear_level_nodes()

	_current_level_index = level_index
	_level_complete = false
	_boards_exited = 0
	complete_overlay.visible = false

	_anchors.clear()
	_boards.clear()
	_anchor_by_id.clear()
	_board_by_id.clear()
	_anchor_joint_links.clear()
	_anchor_board_links.clear()

	var level_data: Dictionary = LEVELS[level_index]
	_current_instruction = String(level_data.get("instruction", DEFAULT_INSTRUCTION))

	for anchor_data in level_data.get("anchors", []):
		var anchor: AnchorPoint = ANCHOR_SCENE.instantiate()
		anchor.name = String(anchor_data.get("id", "Anchor"))
		anchor.position = anchor_data.get("position", Vector2.ZERO)
		anchor.occupied = anchor_data.get("occupied", false)
		anchors_container.add_child(anchor)
		anchor.anchor_pressed.connect(_on_anchor_pressed)
		_anchors.append(anchor)
		_anchor_by_id[anchor.name] = anchor

	for board_data in level_data.get("boards", []):
		var board: BoardPiece = BOARD_SCENE.instantiate()
		board.name = String(board_data.get("id", "Board"))
		board.position = board_data.get("position", Vector2.ZERO)
		board.rotation = deg_to_rad(board_data.get("rotation_degrees", 0.0))
		board.texture = board_data.get("texture", null)
		board.collision_size = board_data.get("collision_size", board.collision_size)
		board.hole_offsets = board_data.get("hole_offsets", board.hole_offsets)
		board.render_order = board_data.get("render_order", 0)
		board.linear_damp = board_data.get("linear_damp", 0.2)
		board.angular_damp = board_data.get("angular_damp", 0.8)
		boards_container.add_child(board)
		_boards.append(board)
		_board_by_id[board.name] = board

		var attached_anchor_ids: Array = board_data.get("attached_anchors", [])
		if attached_anchor_ids.is_empty():
			var attached_anchor_id := String(board_data.get("attached_anchor", ""))
			if not attached_anchor_id.is_empty():
				attached_anchor_ids.append(attached_anchor_id)

		for attached_anchor_id_variant in attached_anchor_ids:
			var attached_anchor_id := String(attached_anchor_id_variant)
			var attached_anchor: AnchorPoint = _anchor_by_id.get(attached_anchor_id)
			if attached_anchor == null:
				continue
			_attach_board_if_possible(board, attached_anchor)

	_boards_total = _boards.size()
	level_label.text = level_data.get("title", "关卡")
	_refresh_complete_overlay(level_data)
	_update_hud()
	_refresh_anchor_cover_state()
	_set_instruction(_current_instruction)


func _clear_level_nodes() -> void:
	for joint in joints_container.get_children():
		joint.free()

	for board in boards_container.get_children():
		board.free()

	for anchor in anchors_container.get_children():
		anchor.free()


func _refresh_complete_overlay(level_data: Dictionary) -> void:
	var has_next_level := _current_level_index < LEVELS.size() - 1
	complete_label.text = level_data.get("complete_title", "关卡完成")
	complete_sub_label.text = level_data.get("complete_subtitle", "所有木板都已经离场。")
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
		_set_instruction("这个空位当前被木板挡住了。")
		return

	_move_selected_bolt(anchor)


func _move_selected_bolt(target_anchor: AnchorPoint) -> void:
	var source_anchor := _selected_anchor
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

	if released_boards > 0:
		if released_boards > 1:
			_set_instruction("共享螺丝被挪开了，多块木板都松开了，等它们掉出区域。")
		else:
			_set_instruction("木板松开了，等它掉出区域就能通关。")
		return

	if partially_supported_boards > 0:
		if detached_boards.size() > 1:
			_set_instruction("这颗共享螺丝同时固定了多块木板，先处理剩下的支撑，再找机会拆共享点。")
		else:
			_set_instruction("木板还挂着，先把停车位或腾空的原孔位利用起来，再拆下一颗支撑螺丝。")
		return

	if attached_boards.size() > 0:
		if attached_boards.size() > 1:
			_set_instruction("螺丝已经穿过重叠孔位，同时固定住了多块木板。")
		else:
			_set_instruction("螺丝移动成功，这块木板还在被支撑。")
		return

	_set_instruction("停车位已经腾出来了，可以继续拆剩下的支撑螺丝。")


func _attach_board_if_possible(board: BoardPiece, anchor: AnchorPoint) -> bool:
	if not is_instance_valid(board):
		return false
	if board.has_exited:
		return false
	if not anchor.has_bolt():
		return false
	if not board.has_hole_at(anchor.global_position):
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


func _is_anchor_blocked(anchor: AnchorPoint) -> bool:
	_prune_invalid_boards()
	for board in _boards:
		if not is_instance_valid(board):
			continue
		if board.has_exited:
			continue
		if board.blocks_anchor_point(anchor.global_position):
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
		_set_instruction("木板已经全部离场，准备进入下一关吧。")
	else:
		_set_instruction("有木板离场了，继续清空剩下的木板。")

	board.queue_free()


func _update_hud() -> void:
	boards_out_label.text = "木板出界：%d / %d" % [_boards_exited, _boards_total]


func _clear_selection() -> void:
	if _selected_anchor == null:
		return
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
