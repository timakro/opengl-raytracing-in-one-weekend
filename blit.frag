#version 410 core

uniform sampler2D u_texture;
in vec2 v_texcoord;
out vec4 o_frag_color;

vec3 linear_to_gamma(vec3 color) {
    return sqrt(color);
}

void main() {
    o_frag_color = vec4(linear_to_gamma(texture(u_texture, v_texcoord).rgb), 1.0);
}
