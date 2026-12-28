#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat3 rotation;
uniform vec3 placement;
uniform vec3 view;
in vec3 position;
in vec3 normal;
in vec3 base;
in float sid;
out vec3 p, n, camera, paint;
flat out int surface;
void main() {
    p=position;
    n=rotation*normal;
    paint=base;
    surface=int(sid+.5);
    vec3 eye=rotation*p*placement.x+vec3(placement.y,-placement.z,0.);
    float w=1.-eye.z/3300.;
    camera=vec3(0.,0.,3300.)-eye;
    gl_Position=vec4((eye.xy+view.xy*w)*view.z/vec2(540,720),-eye.z/1200.,w);
}