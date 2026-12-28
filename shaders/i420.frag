#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D src;
out vec4 rgba;
// Pack four samples per pixel for a single top-down limited-range BT.709 readback.
void main() {
    vec4 samples;
    ivec2 p=ivec2(gl_FragCoord.xy);
    if(p.y<1440){
        vec3 Y=vec3(.2126,.7152,.0722)*219.;
        for(int i=0;i<4;i++){
            vec3 c=texelFetch(src,ivec2(p.x*4+i,1439-p.y),0).rgb;
            samples[i]=(16.+dot(c,Y))/255.;
        }
    } else {
        vec3 UV=p.y<1800 ? vec3(-.114572,-.385428,.5) : vec3(.5,-.454153,-.045847);
        int at=((p.y-1440)%360*270+p.x)*4;
        for(int i=0;i<4;i++){
            vec2 st=(vec2((at+i)%540,719-(at+i)/540)+.5)/vec2(540.,720.);
            samples[i]=(128.+224.*dot(textureLod(src,st,0.).rgb,UV))/255.;
        }
    }
    rgba=samples;
}