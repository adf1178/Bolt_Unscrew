class_name AnchorPoint
extends Area2D


signal anchor_pressed(anchor: AnchorPoint)


## ── 统一尺寸体系 ──
## 螺丝直径 = 木条宽度 = 44px
## 碰撞半径 = 22px
const BOLT_DIAMETER := 44.0
const BOLT_RADIUS := 22.0

const SELECTED_COLOR := Color(0.98, 0.83, 0.39, 1.0)
const SUPPORT_COLLISION_LAYER := 2
const SUPPORT_COLLISION_MASK := 1
const BOLT_UP_TEXTURE := preload("res://full_asset/luosi_up.png")
const BOLT_IN_HOLE_TEXTURE := preload("res://full_asset/luosi_in_hole.png")
## 螺丝头视觉宽度：略大于孔径（参考图里螺丝头盖住孔洞边缘），但不会比木条宽多少
const BOLT_HEAD_WIDTH := 44.0
const BOLT_UP_HEAD_CENTER_RATIO := 0.34


@export var occupied := false
@export var radius := BOLT_RADIUS              ## 点击区域/孔洞半径
@export var screw_collision_radius := BOLT_RADIUS  ## 物理碰撞半径


@onready var collision_shape: CollisionShape2D = $CollisionShape2D
@onready var support_body: StaticBody2D = $SupportBody
@onready var support_collision_shape: CollisionShape2D = $SupportBody/CollisionShape2D


var _selected := false
var _bolt_lift := 0.0
var _bolt_lift_target := 0.0
var _covered_by_board := false


func _ready() -> void:
	z_index = 20  # 螺丝在木条之上
	set_process(false)
	# 点击检测区域 — 略大于螺丝方便点击
	var shape := CircleShape2D.new()
	shape.radius = radius + 8.0
	collision_shape.shape = shape
	# 螺丝物理碰撞体 — 精确等于螺丝半径，边缘碰撞
	var screw_shape := CircleShape2D.new()
	screw_shape.radius = screw_collision_radius
	support_collision_shape.shape = screw_shape
	_sync_support_body_state()
	_sync_input_state()
	queue_redraw()


func has_bolt() -> bool:
	return occupied


func set_bolt_present(value: bool) -> void:
	occupied = value
	_sync_support_body_state()
	_sync_input_state()
	queue_redraw()


func set_covered_by_board(value: bool) -> void:
	if _covered_by_board == value:
		return

	_covered_by_board = value
	_sync_input_state()
	queue_redraw()


func get_support_body() -> StaticBody2D:
	return support_body


func _sync_support_body_state() -> void:
	var has_physical_screw := occupied
	support_body.collision_layer = SUPPORT_COLLISION_LAYER if has_physical_screw else 0
	support_body.collision_mask = SUPPORT_COLLISION_MASK if has_physical_screw else 0
	support_collision_shape.disabled = not has_physical_screw


func _sync_input_state() -> void:
	input_pickable = occupied or not _covered_by_board


func set_selected(value: bool) -> void:
	_selected = value
	_bolt_lift_target = -5.0 if _selected else 0.0
	set_process(true)
	queue_redraw()


func _process(delta: float) -> void:
	_bolt_lift = move_toward(_bolt_lift, _bolt_lift_target, delta * 80.0)
	queue_redraw()

	if is_equal_approx(_bolt_lift, _bolt_lift_target):
		_bolt_lift = _bolt_lift_target
		set_process(false)


func _input_event(_viewport: Viewport, event: InputEvent, _shape_idx: int) -> void:
	var mouse_event := event as InputEventMouseButton
	if mouse_event == null:
		return
	if mouse_event.button_index != MOUSE_BUTTON_LEFT or not mouse_event.pressed:
		return
	anchor_pressed.emit(self)


func _draw() -> void:
	# 没螺丝就什么也不画（底板孔洞由 level_controller 绘制）
	if not occupied:
		return

	if _selected:
		# 选中状态：抬起 + 高亮外圈
		var selected_center := Vector2(0.0, _bolt_lift - 3.0)
		draw_circle(selected_center + Vector2(0.0, 6.0), BOLT_RADIUS, Color(0.0, 0.0, 0.0, 0.18))
		_draw_texture_centered_by_width(BOLT_UP_TEXTURE, BOLT_HEAD_WIDTH, selected_center, BOLT_UP_HEAD_CENTER_RATIO)
		draw_arc(Vector2.ZERO, BOLT_RADIUS + 5.0, 0.0, TAU, 48, SELECTED_COLOR, 2.5, true)
		return

	# 正常状态：螺丝头
	var resting_center := Vector2(0.0, -1.0)
	draw_circle(resting_center + Vector2(0.0, 3.0), BOLT_RADIUS - 1.0, Color(0.0, 0.0, 0.0, 0.15))
	_draw_texture_centered_by_width(BOLT_IN_HOLE_TEXTURE, BOLT_HEAD_WIDTH, resting_center)


func _draw_texture_centered_by_width(
	texture: Texture2D,
	target_width: float,
	center_position: Vector2,
	center_ratio_y := 0.5
) -> void:
	var texture_size := texture.get_size()
	if is_zero_approx(texture_size.x):
		return

	var scale_factor := target_width / texture_size.x
	var draw_size := texture_size * scale_factor
	var origin := center_position - Vector2(draw_size.x * 0.5, draw_size.y * center_ratio_y)
	draw_texture_rect(texture, Rect2(origin, draw_size), false)
