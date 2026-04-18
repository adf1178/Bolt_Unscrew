class_name BoardPiece
extends RigidBody2D

## ── 统一尺寸体系 ──
## 螺丝直径 = 孔洞直径 = 44px
## 木条宽度 = 56px（比螺丝稍宽，避免穿模）
## 对齐判定：木条孔中心与锚点距离 ≤ ALIGN_TOLERANCE 视为对齐
const BOLT_DIAMETER := 44.0
const BOLT_RADIUS := 22.0
const BOARD_WIDTH := 56.0
const ALIGN_TOLERANCE := 5.0  ## 孔洞对齐容差（像素）

const BOARD_HOLE_SHADER := preload("res://scripts/board_hole.gdshader")


@export var texture: Texture2D
@export var collision_size := Vector2(176.0, BOARD_WIDTH)
@export var hole_offsets := [Vector2.ZERO]  ## 孔洞偏移，y 永远 = 0
@export var hole_radius := BOLT_RADIUS      ## 等于螺丝半径
@export var render_order := 0


@onready var sprite: Sprite2D = $Sprite2D
@onready var collision_shape: CollisionShape2D = $CollisionShape2D


var has_exited := false
var _shader_material: ShaderMaterial


func _ready() -> void:
	input_pickable = false
	z_index = render_order
	collision_layer = 1
	collision_mask = 2
	continuous_cd = RigidBody2D.CCD_MODE_CAST_SHAPE

	# ── 配置贴图和缩放 ──
	sprite.texture = texture
	sprite.centered = true
	var tex_size := Vector2(1.0, 1.0)
	var sprite_scale := Vector2(1.0, 1.0)
	if texture != null:
		tex_size = texture.get_size()
		if tex_size.x > 0.0 and tex_size.y > 0.0:
			sprite_scale = Vector2(collision_size.x / tex_size.x, collision_size.y / tex_size.y)
			sprite.scale = sprite_scale

	# ── 构建挖孔着色器 ──
	_shader_material = ShaderMaterial.new()
	_shader_material.shader = BOARD_HOLE_SHADER
	_shader_material.set_shader_parameter("sprite_size", tex_size)
	_shader_material.set_shader_parameter("sprite_scale", sprite_scale)
	_update_shader_holes()
	sprite.material = _shader_material

	# ── 碰撞体：整体矩形 ──
	var shape := RectangleShape2D.new()
	shape.size = collision_size
	collision_shape.shape = shape

	queue_redraw()


func _update_shader_holes() -> void:
	if _shader_material == null:
		return
	var count: int = min(hole_offsets.size(), 8)
	_shader_material.set_shader_parameter("hole_count", count)
	var data: Array[Vector4] = []
	for i in range(8):
		if i < count:
			var off: Vector2 = hole_offsets[i]
			data.append(Vector4(off.x, off.y, hole_radius, 0.0))
		else:
			data.append(Vector4(0.0, 0.0, 0.0, 0.0))
	_shader_material.set_shader_parameter("holes", data)


## 判断木条在某世界坐标处是否有"对齐的"孔洞
## 对齐 = 木条的某个孔中心距目标点 ≤ ALIGN_TOLERANCE
func has_aligned_hole_at(world_point: Vector2) -> bool:
	var local_point := to_local(world_point)
	for hole_offset in hole_offsets:
		if local_point.distance_to(hole_offset) <= ALIGN_TOLERANCE:
			return true
	return false


## 判断一个"圆形孔"(锚点位置 + 半径)是否被木条实体遮挡了任意部分
## 规则：
##   - 如果锚点不在木条矩形(膨胀R)范围内 → 不遮挡
##   - 如果木条有对齐孔 → 不遮挡
##   - 否则只要锚点圆与木条矩形有相交 → 遮挡（哪怕只一点点）
func blocks_anchor_circle(world_point: Vector2, r: float = BOLT_RADIUS) -> bool:
	var local_point := to_local(world_point)
	var half_size := collision_size * 0.5
	# 锚点圆与木条矩形最近距离（负数=圆心在矩形内）
	var dx: float = maxf(absf(local_point.x) - half_size.x, 0.0)
	var dy: float = maxf(absf(local_point.y) - half_size.y, 0.0)
	var outside_dist: float = sqrt(dx * dx + dy * dy)
	# 圆完全在矩形外 → 不遮挡
	if outside_dist >= r:
		return false
	# 有相交（或圆心在矩形内）→ 检查是否有对齐孔
	if has_aligned_hole_at(world_point):
		return false
	return true


## 兼容旧接口：已被 has_aligned_hole_at 替代
func has_hole_at(world_point: Vector2) -> bool:
	return has_aligned_hole_at(world_point)


func overlaps_point(world_point: Vector2) -> bool:
	var local_point := to_local(world_point)
	var half_size := collision_size * 0.5
	return absf(local_point.x) <= half_size.x and absf(local_point.y) <= half_size.y


## 兼容旧接口：使用新的圆形遮挡检测
func blocks_anchor_point(world_point: Vector2) -> bool:
	return blocks_anchor_circle(world_point, BOLT_RADIUS)


func on_detached(linear_impulse := Vector2.ZERO, torque_impulse := 0.0) -> void:
	if linear_impulse != Vector2.ZERO:
		apply_impulse(linear_impulse)
	if not is_zero_approx(torque_impulse):
		apply_torque_impulse(torque_impulse)


func mark_exited() -> void:
	has_exited = true


func _draw() -> void:
	# 孔洞边缘：内阴影 + 顶部高光（增强立体穿透感）
	for hole_offset in hole_offsets:
		draw_arc(hole_offset, hole_radius - 1.0, 0.0, TAU, 32, Color(0.25, 0.15, 0.08, 0.85), 2.5, true)
		draw_arc(hole_offset + Vector2(0, -1.0), hole_radius - 3.0, PI * 1.1, PI * 1.9,
			20, Color(1.0, 0.95, 0.85, 0.25), 1.5, true)
