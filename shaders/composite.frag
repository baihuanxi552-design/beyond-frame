#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D frame, subject, bg;
uniform mat3 toImage, toPhone;
uniform float lifted;
out vec4 rgba;
void main() {
    vec2 st=vec2(uv.x,1.-uv.y);
    vec2 pos=st*vec2(1080.,1440.);
    vec4 body=texture(frame,uv);
    vec3 field=texture(bg,st).rgb;
    field*=1.-.135*dot(st-.5,st-.5);
    vec3 C=mix(field,body.rgb,body.a);
    if(lifted>0.){
        vec3 h=toPhone*vec3(pos,1.);
        vec2 local=h.xy/h.z;
        vec3 q=toImage*vec3(pos,1.);
        vec2 v=q.xy/q.z;
        if(local.y>32.0 && min(v.x,v.y)>0. && max(v.x,v.y)<1.){
            vec4 hair=texture(subject,v);
            float edge=smoothstep(32.0,36.18,local.y);
            vec3 inside=mix(C,hair.rgb,hair.a);
            // The same homography drives the screen and spill layer, so no doubled edge.
            C=mix(C,inside,edge);
        }
    }
    rgba=vec4(C,1.);
}