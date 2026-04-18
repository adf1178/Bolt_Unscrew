class_name AnchorData
extends Resource
## 锚点定义数据


@export var id := ""
@export var position := Vector2.ZERO
@export var occupied := false


static func create(p_id: String, p_position: Vector2, p_occupied: bool) -> AnchorData:
	var data := AnchorData.new()
	data.id = p_id
	data.position = p_position
	data.occupied = p_occupied
	return data
