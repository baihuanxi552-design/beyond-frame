#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D frame, subject, bg;
uniform mat3 toImage, toPhone;
uniform float lifted;
uniform bool instant;
out vec4 rgba;
void main() {
    vec2 st=vec2(uv.x,1.-uv.y);
    vec2 pos=st*vec2(1080.,1440.);
    // Fit the whole animation into the print window, leaving space for the caption.
    if(instant) pos=(pos-vec2(135.,80.))/.75;
    vec4 body=texture(frame,vec2(pos.x/1080.,1.-pos.y/1440.));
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
    if(instant){
        vec2 point=st*vec2(1080.,1440.);
        vec2 edge=abs(point-vec2(540.,720.))-vec2(467.,639.);
        vec2 window=abs(point-vec2(540.,620.))-vec2(441.,517.);
        float outer=length(max(edge,0.))+min(max(edge.x,edge.y),0.)-43.;
        float inner=length(max(window,0.))+min(max(window.x,window.y),0.)-23.;
        // A beveled glass print with an inset photo and a deep lower border.
        float band=exp(-pow(abs((point.x+.48*point.y-650.)/230.),2.));
        vec3 printColor=mix(field,vec3(.968,.974,1.),.36+.12*band);
        printColor+=.24*exp(-abs(outer+1.4)/1.2)+.13*exp(-abs(inner-1.)/1.5);
        printColor+=.075*exp(-abs(outer+9.)/4.);
        vec3 outside=field*(.82-.29*exp(-max(outer,0.)/13.));
        vec3 frameColor=mix(printColor,outside,smoothstep(-.6,.6,outer));
        C=mix(C*(1.-.25*exp(-abs(inner)/5.)),frameColor,smoothstep(-.6,.6,inner));
    }
    rgba=vec4(C,1.);
}
