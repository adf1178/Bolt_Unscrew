class_name BoardPiece
extends RigidBody2D


@export var texture: Texture2D
@export var collision_size := Vector2(176.0, 82.0)
@export var hole_offsets := [Vector2(0.0, -36.0)]
@export var hole_radius := 18.0
@export var render_order := 0


@onready var sprite: Sprite2D = $Sprite2D
@onready var collision_shape: CollisionShape2D = $CollisionShape2D


var has_exited := false


func _ready() -> void:
	input_pickable = false
	z_index = render_order
	collision_layer = 1
	collision_mask = 2
	continuous_cd = RigidBody2D.CCD_MODE_CAST_SHAPE
	sprite.texture = texture
	var shape := RectangleShape2D.new()
	shape.size = collision_size
	collision_shape.shape = shape
	queue_redraw()


func has_hole_at(world_point: Vector2) -> bool:
	var local_point := to_local(world_point)
	for hole_offset in hole_offsets:
		if local_point.distance_to(hole_offset) <= hole_radius:
			return true
	return false


func overlaps_point(world_point: Vector2) -> bool:
	var local_point := to_local(world_point)
	var half_size := collision_size * 0.5
	return absf(local_point.x) <= half_size.x and absf(local_point.y) <= half_size.y


func blocks_anchor_point(world_point: Vector2) -> bool:
	return overlaps_point(world_point) and not has_hole_at(world_point)


func on_detached(linear_impulse := Vector2.ZERO, torque_impulse := 0.0) -> void:
	if linear_impulse != Vector2.ZERO:
		apply_impulse(linear_impulse)
	if not is_zero_approx(torque_impulse):
		apply_torque_impulse(torque_impulse)


func mark_exited() -> void:
	has_exited = true


func _draw() -> void:
	for hole_offset in hole_offsets:
		draw_circle(hole_offset, hole_radius, Color(0.18, 0.11, 0.07, 0.32))
		draw_arc(hole_offset, hole_radius, 0.0, TAU, 32, Color(0.33, 0.18, 0.09, 0.8), 2.0, true)
