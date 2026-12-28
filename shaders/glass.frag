#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 uv;
out vec4 rgba;
uniform sampler2D scene, letters;
uniform float time;
uniform vec3 shape;  // capsule left, right and centre of date
uniform vec4 lobe;   // centre, radius, stretch and smooth-union radius
const vec2 size=vec2(1080.,1440.);
const float pi=3.14159265;
float ss(float a,float b) { return smoothstep(a,b,time); }
float sq(float x) {return x*x;}
float field(vec2 p){
    float l=shape.x, r=shape.y;
    float d=length(vec2(p.x-clamp(p.x,l+80.,r-80.),p.y))-80.;
    if(time<=40.){
        vec2 q=p-vec2(lobe.x,0.);
        q.x/=lobe.z;
        float a=length(q)-lobe.y;
        // Polynomial smooth union. Differentiate the union for the refracting rim.
        float k=lobe.w;
        float h=max(k-abs(a-d),0.)/k;
        d=min(a,d)-k*h*h*.25;
    }
    return d;
}
vec3 sampleScene(vec2 pos){
    return textureLod(scene,vec2(pos.x,1440.-pos.y)/size,0.).rgb;
}
float glyph(vec2 p,vec2 origin,vec2 extent,float lod){
    if(min(p.x,p.y)<0.||p.x>extent.x||p.y>extent.y) return 0.;
    return textureLod(letters,(p+origin)/vec2(512.,144.),lod).r;
}
vec3 typeOver(vec3 C,vec2 p,vec2 origin,vec2 extent,float a){
    float w=smoothstep(.05,.94,glyph(p,origin,extent,0.));
    float s=glyph(p-vec2(1.,3.7),origin,extent,2.55);
    return mix(C*(1.-s*.58*a),vec3(1.),w*a);
}
float icon(vec2 p,float t){
    float r=length(p), a=atan(p.x,-p.y);
    float dot0=1.-smoothstep(12.1,12.9,r);
    float ring=(1.-smoothstep(1.97,2.81,abs(r-26.82)))*smoothstep(2.,6.,t);
    float index=mod(round(a*9./pi)+18.,18.);
    float theta=index*pi/9.;
    float bead=1.-smoothstep(2.19,2.99,length(p-41.5*vec2(sin(theta),-cos(theta))));
    return max(max(dot0,ring),bead*smoothstep(6.+.46*index,8.+.46*index,t));
}
void main(){
    vec2 pos=vec2(uv.x,1.-uv.y)*size;
    vec2 p=pos-vec2(0.,1277.);
    vec3 C=texture(scene,uv).rgb;
    if(abs(p.y)<125.){
        float d=field(p);
        float shadow=exp(-sq(max(0.,field(p-vec2(1.,12.)))/20.));
        C*=1.-.137*shadow;
        if(d<.9){
            vec2 delta=vec2(.62,0.);
            vec2 grad=vec2(field(p+delta)-field(p-delta),field(p+delta.yx)-field(p-delta.yx))/1.24;
            vec2 N=grad/max(length(grad),.01);
            float h=max(0.,-d);
            float bevel=exp(-h/11.);
            float cx=shape.z;
            if(time<40.&&p.x<shape.x+18.)cx=mix(lobe.x,shape.z,ss(34.,40.));
            vec2 bulge=vec2(p.x-cx,p.y);
            vec2 bend=bulge*vec2(.071,-.082)-N*(18.*bevel+4.*exp(-h/30.));
            vec2 at=pos+bend;
            vec3 b=sampleScene(at)*.22;
            for(int i=0;i<14;i++){
                float a=float(i)*2.39996;
                vec2 disc=vec2(cos(a),sin(a))*sqrt(float(i)+.5)*.267;
                b+=sampleScene(at+disc*(3.55+bevel*2.8))*(.78/14.);
            }
            float rim=exp(-sq((h-.84)/.92));
            float fresnel=pow(abs(N.y),3.);
            float highlight=.12+.55*fresnel+.18*max(0.,-N.y*N.x*2.);
            float caustic=exp(-sq((h-19.)/5.35))*.038*smoothstep(-.65,.91,N.y);
            vec3 glass=mix(b,vec3(.96,.955,1.),.112+.055*bevel+.035*sq(p.y/80.));
            glass+=caustic+.017*exp(-sq((h-12.)/14.))+.018*max(-p.y/80.,0.);
            glass=mix(glass,vec3(1.),min(1.,rim*highlight+.036*bevel));
            C=mix(C,glass,1.-smoothstep(-.42,.42,d));
        }
        if(time<36.){
            float scale=max(.005,ss(0.,3.3)*(1.-ss(30.5,36.3)));
            vec2 q=p-vec2(lobe.x,0.);
            float a=1.-ss(30.5,35.65);
            C*=1.-a*.33*icon((q-vec2(.4,2.5))/scale,time);
            C=mix(C,vec3(1.),a*icon(q/scale,time));
        }
        float date=1.-ss(70.5,78.5);
        if(date>.0){
            C=typeOver(C,p-vec2(shape.z,0.)+vec2(128.,20.),vec2(0.),vec2(255,40),date);
        }
        if(time>68.){
            float a=ss(68.,74.8);
            vec2 b=p-vec2(shape.x+80.,0.);
            float rad=45.*(.65+.35*a+.045*exp(-sq((time-74.)/2.6)));
            float badge=1.-smoothstep(rad-.6,rad+.6,length(b));
            vec3 red=mix(vec3(.824,.167,.274),vec3(1.),glyph(b*(45./rad)+vec2(40,15),vec2(76,88),vec2(80,30),0.));
            C=mix(C,red,a*badge);
            vec2 q=p-vec2(shape.x+149.,0.);
            C=typeOver(C,q-vec2(27.*(1.-ss(78.,91.)),-37.),vec2(0,42),vec2(462,42),ss(77.5,88.));
            C=typeOver(C,q-vec2(24.*(1.-ss(85.,96.)),7.),vec2(0,88),vec2(60,30),.84*ss(83.,94.));
        }
    }
    // Stable, sub-code-value dither over the soft gradient.
    float grain=fract(52.982*fract(dot(floor(pos),vec2(.06711056,.00583715))))-.5;
    rgba=vec4(C+grain/223.,1.);
}