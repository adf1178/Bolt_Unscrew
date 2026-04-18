class_name BoardData
extends Resource
## 木板定义数据


@export var id := ""
@export var position := Vector2.ZERO
@export var rotation_degrees := 0.0
@export var texture_index := 1           ## 对应 wood_len_{index}.png (1~10)
@export var collision_size := Vector2(90.0, 44.0)  ## 高度=木条宽度=螺丝直径=44px
@export var hole_offsets: Array[Vector2] = []
@export var render_order := 1
@export var linear_damp := 0.2
@export var angular_damp := 0.8
@export var attached_anchors: Array[String] = []


static func create(
	p_id: String,
	p_position: Vector2,
	p_rotation_degrees: float,
	p_texture_index: int,
	p_collision_size: Vector2,
	p_hole_offsets: Array[Vector2],
	p_render_order: int,
	p_linear_damp: float,
	p_angular_damp: float,
	p_attached_anchors: Array[String],
) -> BoardData:
	var data := BoardData.new()
	data.id = p_id
	data.position = p_position
	data.rotation_degrees = p_rotation_degrees
	data.texture_index = p_texture_index
	data.collision_size = p_collision_size
	data.hole_offsets = p_hole_offsets
	data.render_order = p_render_order
	data.linear_damp = p_linear_damp
	data.angular_damp = p_angular_damp
	data.attached_anchors = p_attached_anchors
	return data
