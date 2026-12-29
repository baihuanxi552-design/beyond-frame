#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
#define PEARL 0
#define PORCELAIN 1
#define RAIL 2
#define EDGE 3
#define ISLAND 4
#define CHROME 5
#define GRILLE 6
#define GAP 7
#define ANTENNA 8
#define RED 9
#define SHADOW 10
#define BLACK 11
#define BARREL 12
#define GLASS 13
#define LENS 14
#define IRIS 15
#define BLUE 16
#define FLASH 17
#define LOGO 18
#define BOSE 19
#define SCREEN 20
#define FRONT 21
#define SELFIE 22
#define STEEL 23
in vec3 p,n,camera,paint;
flat in int surface;
out vec4 rgba;
uniform mat3 toImage;
uniform sampler2D picture, backdrop;
uniform vec2 resolution;
uniform int finish; // K100: 0 pearl, 1 black, 2 cabernet, 3 blue. K70: 4 basalt.
float sq(float x){return x*x;}
float spot(vec2 q,vec2 radii){vec2 v=q/radii;return exp(-dot(v,v));}
float grain(vec2 x){return fract(52.982*fract(dot(floor(x),vec2(.06711056,.00583715))))-.5;}
float softbox(vec3 R,vec3 D,float power){return pow(max(dot(R,normalize(D)),0.),power);}
float pill(vec2 q,vec2 ext,float r){
    vec2 d=abs(q)-ext+r;
    return length(max(d,0.))+min(max(d.x,d.y),0.)-r;
}
// Directional mineral streaks in panel space. Only the grazing light moves.
float stone(vec2 t){
    vec2 i=floor(t),u=fract(t);
    u=u*u*(3.-2.*u);
    vec4 h=fract(dot(i,vec2(.1271,.3117))+vec4(0.,.1271,.3117,.4388));
    h=fract((h*37.3+3.1)*h);
    return mix(mix(h.x,h.y,u.x),mix(h.z,h.w,u.x),u.y);
}
float basalt(vec2 xy){
    vec2 v=vec2(dot(xy,vec2(.77,.64)),dot(xy,vec2(-.64,.77)));
    float bed=stone(v*vec2(.062,.27));
    v.y+=bed*.81+sin(v.x*.14)*.35;
    float a=stone(v*vec2(.24,2.1));
#ifdef LIGHT
    return smoothstep(.43,.84,a*.64+bed*.36);
#else
    float b=stone(v*vec2(.77,5.3));
    float c=stone(v*vec2(1.6,9.6));
    return smoothstep(.48,.83,a*.34+b*.29+c*.17+bed*.20);
#endif
}
void main(){
    vec3 N=normalize(n), V=normalize(camera), R=reflect(-V,N);
    float nv=clamp(dot(V,N),0.,1.);
    float f=pow(1.-nv,3.);
    float key=clamp(dot(N,normalize(vec3(-.36,.62,.91))),0.,1.);
#ifdef LIGHT
    float white=.35*key, strip=0.;
    vec3 cool=vec3(.855,.92,1.);
    vec3 chrome=mix(cool,vec3(1.),.65)*(.53+.27*key+.12*R.z);
    float shade=.53+.28*key+.11*R.z;
#else
    float white=softbox(R,vec3(-.8,1.23,.82),6.);
    float light=softbox(R,vec3(.93,-.24,.32),10.);
    float strip=exp(-sq((R.y-.47)/.105))*.42+exp(-sq((R.x+.73)/.065))*.22;
    float shade=.42+.28*key+.09*N.y+.11*R.z+.36*white+.21*light+strip;
    vec3 warm=vec3(1.,.982,.959),cool=vec3(.855,.92,1.);
    vec3 chrome=mix(cool,warm,.59+.31*R.y)*(.38+.12*R.y+.21*R.z+.30*key+strip+white*.5+light*.38
          +.41*exp(-sq((R.x-.56)/.075))+.16*sin(11.*R.x+3.*R.y)+.078*cos(R.y*17.));
#endif
    vec3 tint=paint;
    bool k70=finish==4;
    if(k70) chrome*=.52+.18*f;
    else if(finish!=0) {
        vec3 metal=finish==1 ? vec3(.33,.35,.38) : finish==2 ? vec3(.63,.33,.38) : vec3(.48,.73,.86);
        // Anodised metal reflects some white light even on a dark frame.
        chrome*=mix(metal,vec3(1.),.21+.17*f);
        if(surface==PEARL) {
            vec3 low=finish==1 ? vec3(.123,.137,.155) : finish==2 ? vec3(.30,.145,.17) : vec3(.20,.365,.445);
            vec3 high=finish==1 ? vec3(.36,.38,.405) : finish==2 ? vec3(.66,.41,.46) : vec3(.71,.90,1.);
            float sweep=smoothstep(-.51,.72,p.y/132.-p.x/116.+.19*R.x+.07*R.y);
            tint=mix(low,high,sweep);
            if(finish==3) {
                // Fine ordered checks follow the back panel as it turns.
                vec2 weave=cos(p.xy*2.83);
                tint+=.022*weave.x*weave.y*(1.-sweep)*smoothstep(.32,.87,nv);
            }
        } else if(surface==ISLAND || surface==GRILLE) {
            tint=metal+(.085+(p.y-56.)*.006-p.x*.002+.045*R.x);
        } else if(surface==RAIL || surface==EDGE || surface==PORCELAIN || (surface==RED && finish!=1)) {
            tint=metal;
        } else if(surface==ANTENNA || surface==STEEL) tint=metal*.64;
        else if(surface==GAP) tint=metal*.29;
        else if(surface==LOGO) tint=mix(metal,vec3(.96),.58);
        else if(surface==BOSE) tint=metal*.38;
    }
    vec3 C=tint*shade;
    float noise=grain(gl_FragCoord.xy);
    if(k70 && surface==PEARL){
        float d=max(0.,pill(p.xy-vec2(0.,54.56),vec2(32.48,20.68),4.23));
        float angle=smoothstep(-.26,1.,-p.y/72.+p.x/175.+.56*R.x);
        float silk=basalt(p.xy);
        C=tint*(.68+.18*key+.28*angle+.54*white-.44*exp(-d*1.2));
        C+=vec3(.95,.98,1.)*(silk*(.031+.158*angle+.06*white)+.022*noise+.09*f+.043*strip);
    } else if(k70 && surface==ISLAND){
        vec2 q=p.xy-vec2(p.x< -11.525?-21.05:-2.,p.y>54.56?64.:45.12);
        float sheen=smoothstep(-.38,.54,(p.y-54.)/55.-p.x/83.+.57*R.x);
        C=tint*(.36+.66*key)+cool*(.14*sheen+.08*f+.062*strip+.09*white);
        C*=1.-.46*exp(-max(length(q)-8.,0.)*1.24);
    } else if(k70 && surface==GRILLE){
        C=tint*(.36+.6*key)+.26*chrome+.13*strip;
    } else if(surface==PEARL||surface==PORCELAIN){
        float d=max(0.,pill(p.xy-vec2(.1,56.4),vec2(35.5,21.88),10.58));
        float ao=(surface==PEARL)?(.143*exp(-d*1.42)+.044*exp(-d*.28)):0.;
        C=tint*vec3(.989,1.,1.011)*(.736+.185*key+.061*nv+.034*white+.027*R.y-ao);
        C+=.032*strip+(.014*noise)+.065*white+.092*f;
        if(surface==PORCELAIN) C=mix(C,chrome,.31);
    } else if(surface==RAIL || surface==STEEL || surface==EDGE || surface==RED){
#ifdef LIGHT
        C=tint*(.58+.23*key+.13*R.z);
#else
        C=tint*(.50+.115*N.y+.102*key+.085*R.z+strip*.53+.41*white+.19*light-.077*cos(R.x*7.));
        C+=vec3(.14*exp(-sq((R.y+.34)/.086))+.105*exp(-sq((R.x-.89)/.064)));
#endif
        if(surface==EDGE) C=mix(C,chrome+(finish==0 ? .18 : .085),.78);
        if(surface==RAIL) C+=.075*smoothstep(-.7,1.,N.x)+.02*noise;
        if(surface==RED) C=tint*(.61+.26*key+.18*shade)+.15*white+.12*strip;
    } else if(surface==CHROME) C=chrome;
    else if(surface==ISLAND||surface==GRILLE){
        vec2 q=p.xy-vec2(17.16,56.69);
        float dist=length(q);
        float az=atan(q.y,q.x);
        C=tint*vec3(.998,1.008,1.018)*(.835+.110*key+.033*R.y+.019*R.x+.059*white)+.088*strip+.037*noise;
        C+=.066*spot(p.xy-vec2(-28,71),vec2(28,24));
        if(surface==GRILLE) {
#ifdef LIGHT
            C+=.02+.06*R.y;
#else
            float lathe=.075*cos(az*2.+R.x*4.9)+.022*sin(az*6.-R.x*3.)+.009*sin(dist*89.);
            C+=lathe+.025-.135*exp(-sq((dist-9.92)/.15))+.058*R.y;
#endif
        } else {
            C-=.093*exp(-abs(dist-11.5)*1.64);
            C-=.025*exp(-sq((p.x-19.)/22.));
        }
    } else if(surface==GAP||surface==ANTENNA) C=tint*(.67+.27*key+.09*white)+strip*.105;
    else if(surface==LOGO) C=tint*(.91+.25*R.x+.15*white)+.018*noise;
    else if(surface==BOSE) C=tint*(k70 ? .91+.06*white : .72);
    else if(surface==SCREEN) {
        vec2 pos=gl_FragCoord.xy/resolution;
        vec3 uv=toImage*vec3(pos.x*1080.,(1.-pos.y)*1440.,1.);
        vec2 photo=uv.xy/uv.z;
        vec2 edge=min(photo,1.-photo);
        float opacity=smoothstep(0.,.009,min(edge.x,edge.y));
        C=mix(texture(backdrop,vec2(pos.x,1.-pos.y)).rgb,texture(picture,photo).rgb,opacity);
        C=C*(1.-.19*f)+(.022+.08*white)*f*cool;
    } else if(surface==FRONT) C=paint*(.5+shade*.48)+.023*strip+.11*f;
    else if(surface==SELFIE) {
        vec2 q=p.xy-vec2(0.,k70?74.51:75.03);
        C=vec3(.115,.12,.16)+cool*(.53*spot(q-vec2(-.26,.52),vec2(.41,.25))+.18*spot(q+.4,vec2(.46)));
    } else if(k70 && p.z>5.39){
        bool left=p.x< -11.525, upper=p.y>54.56;
        vec2 q=p.xy-vec2(left?-21.05:-2.,upper?64.:45.12);
        float r=length(q);
        C=paint*(.61+.36*key);
        if(surface==FLASH){
            // Cool and warm halves under a shared ribbed diffuser.
            float split=smoothstep(-.075,.075,q.x);
            vec2 u=q-vec2(mix(-1.14,1.14,split),0.);
            float glint=spot(u-R.xy*.38,vec2(.42,.64));
            C=mix(vec3(.89,.905,.92),vec3(.91,.834,.737),split);
            C+=vec3(.045,-.025,-.18)*split*spot(u,vec2(.94,1.1))+.23*glint;
            C+=.065*cos(2.*atan(u.y+.001,u.x)+R.x*3.)+.023*noise-.12*pow(r/2.43,4.);
            C-=.095*exp(-sq(q.x/.072));
        } else if(left || upper){
            vec2 v=q/(upper?(left?1.:.58):.81);
            vec2 off=R.xy*.7;
            C+=vec3(.13,.31,.69)*spot(v-vec2(-.82,.68)-off,vec2(.53,.81));
            C+=vec3(.31,.5,.83)*spot(v-vec2(.78,-.78)-off*.68,vec2(.46,.36));
            C+=vec3(.29,.18,.35)*spot(v-vec2(.52,.74)+off*.7,vec2(.43));
            C+=vec3(.85,.93,1.)*spot(v-vec2(-.62,1.02)-off,vec2(.25,.32));
            C+=vec3(.05,.11,.25)*exp(-sq((length(v)-1.71)/.17))*max(0.,-v.x*.47);
        }
        C+=cool*(.019+.078*spot(q/7.2+vec2(.2,-.72)-R.xy*.83,vec2(1.1,.55))
                +.074*exp(-sq((r-7.03)/.085))+.046*white+.043*f);
    } else if(p.z>7.01 && p.y>35. && p.x<4.){
        bool left=p.x < -13.6, upper=p.y>56.5;
        vec2 q=p.xy-vec2(left?-22.8:-4.42,upper?65.7:47.28);
        float r=length(q);
        C=paint*vec3(.89,.89,.99)*(.58+.26*key)+.035*white;
        vec2 u=q/7.74;
        float glaze=.026*spot(u+vec2(.3,.4)-R.xy*.68,vec2(.85,.6))
          +.041*spot(u-vec2(.04,.61)-R.xy*.9,vec2(.92,.184))+.012;
        if(surface==BARREL) C+=.105*pow(max(0.,dot(normalize(q+.001),vec2(-.63,.776))),5.);
        if(upper) {
            float sc=left?1.:.643;
            vec2 v=q/sc;
            vec2 off=R.xy*.85;
            C+=vec3(.17,.32,.75)*spot(v-vec2(-.86,.91)-off,vec2(.42,.67));
            C+=vec3(.31,.54,.92)*spot(v-vec2(.85,-.93)-off*.66,vec2(.57,.26));
            C+=vec3(.59,.26,.52)*spot(v-vec2(.64,.44)+off*.8,vec2(.32));
            C+=vec3(.82,.94,1.)*spot(v-vec2(-.68,1.08)-off,vec2(.245,.216));
            C+=vec3(.06,.16,.36)*exp(-sq((length(v)-2.25)/.15))*max(.0,-v.x*.42);
        } else if(left){
            C+=vec3(.08,.22,.52)*spot(q-vec2(-1.46,.18)-R.xy*.37,vec2(.29,1.36));
            C+=vec3(.13,.25,.62)*spot(q-vec2(1.41,-.73)+R.xy*.3,vec2(.24,.8));
            C+=.061*spot(q+vec2(.27,2.43),vec2(1.7,.23));
        } else if(surface==FLASH) {
            C=mix(vec3(1.,.97,.85),vec3(.92,.714,.44),smoothstep(-.6,1.4,q.y-.28*q.x));
            C+=noise*.045-.14*pow(r/1.55,4.);
        }
        C+=glaze*cool+(.066+.17*white)*exp(-sq((r-7.56)/.055));
    } else if(surface==BLACK||surface==IRIS||surface==SHADOW) C=paint*.71;
    rgba=vec4(clamp(C,0.,1.),1.);
}
