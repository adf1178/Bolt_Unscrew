shader_type canvas_item;

// 在木条贴图上挖出若干圆孔
// 每个孔 = (center_x, center_y, radius, 0)；用 vec4 数组紧凑表示
// hole_count 限制在 8 以内

uniform int hole_count : hint_range(0, 8) = 0;
uniform vec4 holes[8];               // xy=本地坐标(相对Sprite中心), z=半径, w=保留
uniform vec2 sprite_size = vec2(1.0, 1.0);  // 贴图显示尺寸(未缩放前的 texture size)
uniform vec2 sprite_scale = vec2(1.0, 1.0); // Sprite2D 的缩放

void fragment() {
	vec4 tex_color = texture(TEXTURE, UV);

	// UV 范围 [0,1] 映射到以 sprite 中心为原点的本地坐标(像素)
	vec2 local = (UV - vec2(0.5)) * sprite_size * sprite_scale;

	float alpha_mul = 1.0;
	for (int i = 0; i < 8; i++) {
		if (i >= hole_count) break;
		vec2 center = holes[i].xy;
		float r = holes[i].z;
		float d = distance(local, center);
		// 孔内完全透明；孔边缘 2px 平滑过渡
		float edge = smoothstep(r - 1.5, r + 0.5, d);
		alpha_mul = min(alpha_mul, edge);
	}

	COLOR = vec4(tex_color.rgb, tex_color.a * alpha_mul);
}
