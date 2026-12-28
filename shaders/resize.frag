#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D src;
uniform vec2 stepUV;
out vec4 rgba;
// Lanczos-3 at 2:1. Pair neighbouring taps of like sign via hardware bilinear filtering.
vec3 pairAt(float offset) {
    vec2 d=stepUV*offset;
    return texture(src,uv-d).rgb+texture(src,uv+d).rgb;
}
void main() {
    vec3 c=.5818906712*pairAt(.73287069)-.1006359493*pairAt(2.83783784)+.0187452781*pairAt(4.69680345);
    rgba=vec4(c,1.);
}
