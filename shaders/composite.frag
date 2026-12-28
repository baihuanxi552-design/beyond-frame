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
        float side=abs(local.x);
        float start=31.-.8*clamp(side-68.,0.,10.);
        if(local.y>start && min(v.x,v.y)>0. && max(v.x,v.y)<1.){
            vec4 hair=texture(subject,v);
            // Follow the rounded corners, then open out above the device.
            // A horizontal cut here would leave wide hands hanging in mid-air.
            float above=max(0.,local.y-32.);
            float wing=1.05*above*above/(above+30.);
            float edge=smoothstep(start,start+4.2,local.y)
                *(1.-smoothstep(75.5,77.,side-wing));
            // Feather only source edges exposed by an already cropped photo.
            vec2 dist=min(v,1.-v);
            float fade=smoothstep(0.,.016,min(dist.x,dist.y));
            vec3 inside=mix(C,hair.rgb,hair.a*fade);
            // The same homography drives the screen and spill layer, so no doubled edge.
            C=mix(C,inside,edge);
        }
    }
    rgba=vec4(C,1.);
}
