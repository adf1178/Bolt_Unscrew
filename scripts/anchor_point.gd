class_name AnchorPoint
extends Area2D


signal anchor_pressed(anchor: AnchorPoint)


const BASE_COLOR := Color(0.56, 0.39, 0.22, 1.0)
const SELECTED_COLOR := Color(0.98, 0.83, 0.39, 1.0)
const EMPTY_CENTER_COLOR := Color(0.30, 0.20, 0.11, 0.72)
const SUPPORT_COLLISION_LAYER := 2
const SUPPORT_COLLISION_MASK := 1
const BOLT_UP_TEXTURE := preload("res://full_asset/luosi_up.png")
const BOLT_IN_HOLE_TEXTURE := preload("res://full_asset/luosi_in_hole.png")
const BOLT_HEAD_WIDTH := 86.0
const BOLT_UP_HEAD_CENTER_RATIO := 0.34
const EMPTY_MARK_RADIUS := 6.0


@export var occupied := false
@export var radius := 44.0
@export var screw_collision_radius := 13.0


@onready var collision_shape: CollisionShape2D = $CollisionShape2D
@onready var support_body: StaticBody2D = $SupportBody
@onready var support_collision_shape: CollisionShape2D = $SupportBody/CollisionShape2D


var _selected := false
var _bolt_lift := 0.0
var _bolt_lift_target := 0.0
var _covered_by_board := false


func _ready() -> void:
	z_index = 10
	set_process(false)
	var shape := CircleShape2D.new()
	shape.radius = radius
	collision_shape.shape = shape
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
	_bolt_lift_target = -6.0 if _selected else 0.0
	set_process(true)
	queue_redraw()


func _process(delta: float) -> void:
	_bolt_lift = move_toward(_bolt_lift, _bolt_lift_target, delta * 90.0)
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
	if _covered_by_board and not occupied:
		return

	var ring_color := SELECTED_COLOR if _selected else BASE_COLOR
	draw_circle(Vector2.ZERO + Vector2(0.0, 4.0), radius + 2.0, Color(0.15, 0.10, 0.06, 0.14))
	draw_arc(Vector2.ZERO, radius, 0.0, TAU, 48, ring_color, 4.0, true)
	draw_circle(Vector2.ZERO, radius - 11.0, EMPTY_CENTER_COLOR)

	if not occupied:
		draw_circle(Vector2.ZERO, EMPTY_MARK_RADIUS, Color(1.0, 1.0, 1.0, 0.14))
		return

	if _selected:
		var selected_center := Vector2(0.0, _bolt_lift - 4.0)
		draw_circle(selected_center + Vector2(0.0, 9.0), 28.0, Color(0.0, 0.0, 0.0, 0.14))
		_draw_texture_centered_by_width(BOLT_UP_TEXTURE, BOLT_HEAD_WIDTH, selected_center, BOLT_UP_HEAD_CENTER_RATIO)
		draw_arc(Vector2.ZERO, radius + 7.0, 0.0, TAU, 48, Color(1.0, 0.94, 0.72, 0.92), 2.0, true)
		return

	var resting_center := Vector2(0.0, -1.0)
	draw_circle(resting_center + Vector2(0.0, 5.0), 27.0, Color(0.0, 0.0, 0.0, 0.12))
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

	var scale := target_width / texture_size.x
	var draw_size := texture_size * scale
	var origin := center_position - Vector2(draw_size.x * 0.5, draw_size.y * center_ratio_y)
	draw_texture_rect(texture, Rect2(origin, draw_size), false)
