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
uniform mat3 rotation;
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
float glassLight(vec3 R){
    float u=dot(R,vec3(.80,-.60,0.))+.056;
    float panel=smoothstep(-.019,-.004,u)*(1.-smoothstep(.0,.127,u))*smoothstep(.42,.92,R.z);
    float side=dot(R,vec3(.64,.77,0.));
    return panel+.44*exp(-sq((side+.35)/.082))+.38*exp(-sq((u-.84)/.085));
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
    // Meizu 16th Plus: curved glass, central dual camera and six-LED ring.
    if(finish>=12 && surface!=SCREEN && surface!=SELFIE){
        bool snow=finish==12, blue=finish==14;
        vec3 metal=snow?vec3(.81,.82,.84):blue?vec3(.035,.38,.71):vec3(.235,.24,.26);
        vec3 C=paint*(.72+.22*key);
        if(surface==PEARL){
            float sweep=smoothstep(-.76,.63,p.y/160.-p.x/175.+.34*R.x);
            vec3 base=snow?mix(vec3(.843,.86,.886),vec3(.986),sweep):
                blue?mix(vec3(.008,.49,.426),vec3(.018,.431,.94),smoothstep(-82.,85.,p.y+R.x*16.)):
                mix(vec3(.047,.051,.064),vec3(.152,.163,.186),sweep);
            if(blue) base.g+=.166*exp(-sq((p.y+12.)/56.));
            float d=pill(p.xy-vec2(0.,53.56),vec2(5.25,10.95),5.25);
            float band=exp(-sq((p.x/49.+p.y/126.+R.x*1.6-.36)/.27));
            C=base*(.86+.14*nv-.39*exp(-1.3*max(d,0.)))+
              cool*(.057*band+.16*strip+.18*white+.23*f+.005*grain(gl_FragCoord.xy));
        } else if(surface==RAIL || surface==EDGE || surface==ANTENNA){
            C=metal*(.32+shade)+chrome*.17;
            if(surface==EDGE) C=mix(C,chrome,.6);
            if(surface==ANTENNA) C*=.71;
        } else if(surface==CHROME || surface==STEEL) C=chrome;
        else if(surface==FRONT) C=(snow?vec3(.961):vec3(.049,.049,.061))+.11*f+.054*strip;
        else if(surface==LOGO) C=vec3(snow?.49:.83)+.1*R.x+.09*white;
        else if(surface==FLASH){
            vec2 q=p.xy-vec2(0.,35.55);
            float a=atan(q.y,q.x);
            C=vec3(.68+.23*cos(2.*a+R.x*3.));
            C=mix(C,vec3(1.,.884,.603),smoothstep(.57,.77,-cos(6.*a)));
        } else if(p.z>3.8){
            vec2 q=p.xy-vec2(0.,p.y>53.56?59.26:47.86);
            C+=cool*(.031+.06*white+.075*strip+.068*exp(-sq((length(q)-2.85)/.12)));
            C+=vec3(.09,.38,.89)*spot(q+vec2(.59,-.37)-R.xy*.62,vec2(.39,.75));
            C+=vec3(.45,.74,1.)*spot(q-vec2(.57,-.32)+R.xy*.39,vec2(.26,.44));
        }
        rgba=vec4(clamp(C,0.,1.),1.);
        return;
    }
    // 17 Ultra: green, purple, white, black, then Leica black, ivory and black/silver.
    if(finish>=5 && surface!=SCREEN && surface!=FRONT && surface!=SELFIE){
        bool leica=finish>=9;
        vec3 base=finish==5?vec3(.035,.295,.27):finish==6?vec3(.826,.765,.862):
                  finish==7?vec3(.934,.932,.927):finish==8?vec3(.164,.17,.186):
                  finish==9?vec3(.098,.111,.132):finish==10?vec3(.859,.831,.801):vec3(.112,.11,.13);
        vec3 frame=finish==11?vec3(.93,.925,.91):mix(base,vec3(.67),.18);
        vec3 trim=leica?vec3(.9,.883,.835):frame;
        vec2 cam=p.xy-vec2(0.,45.35);
        float dist=length(cam);
        float sweep=smoothstep(-.62,.7,p.y/145.-p.x/100.+.18*R.x+.13*R.y);
        float noise=grain(gl_FragCoord.xy);
        vec3 C=paint*(.68+.25*key);
        if(surface==PEARL){
            float d=max(0.,dist-29.5);
            float shadow=max(0.,length(cam-vec2(4.,-5.))-27.);
            float ao=.31*exp(-d*.67)+.28*exp(-shadow*.16);
            C=base*(.68+.28*sweep+.14*key-ao)+.092*f+.044*white+.011*noise;
            if(finish==5){
                // Mineral flecks anchored to the panel, with directional sparkle.
                vec2 grid=p.xy*1.8;
                float seed=stone(floor(grid)*3.76);
                float dotLight=spot(fract(grid)-.5,vec2(.235));
                float sparkle=smoothstep(.914,.991,seed)*dotLight;
                C*=.69+.52*sweep;
                C+=vec3(.8,1.,.91)*(.086*(stone(p.xy*6.)-.5)+.63*sparkle*(.84+.7*R.y));
                C+=vec3(1.,.83,.4)*.29*sparkle;
            } else if(finish==9 || finish==10){
                float split=smoothstep(-16.85,-16.58,p.x);
                float grain1=stone(p.xy*3.7+.48*stone(p.xy*5.));
                float leather=.064*(grain1-.5)+.042*(stone(p.xy*7.6)-.5);
                C+=mix(.084+.02*sweep,leather,split)-.04*exp(-abs(p.x+16.72)*9.);
            } else if(finish==11) C+=.037*(stone(p.xy*5.)-.5);
            else C+=.059*(sweep-.41);
        } else if(surface==PORCELAIN) C=frame*(.71+.18*key)+.072*R.y;
        else if(surface==RAIL || surface==EDGE){
            C=frame*(.48+.28*key+.14*R.z+.25*white+.29*strip)+.024*noise;
            C+=chrome*(surface==EDGE?.52:.155);
            if(leica && surface==RAIL && abs(p.x)>38.) C*=.91+.12*cos(p.y*23.);
        } else if(surface==ANTENNA) C=frame*.53;
        else if(surface==LOGO){
            C=finish==9?vec3(.038):finish==11?vec3(.36):finish==7?vec3(.64):vec3(.92);
            C*=.82+.2*key+.16*R.x+.11*strip;
        } else if(surface==RED) C=vec3(.86,.056,.037)*(.89+.12*key)+.045*white;
        else if(surface==BOSE) C=p.z>8.?vec3(.8,.804,.82):vec3(1.);
        else if(surface==CHROME || surface==GRILLE || (surface==STEEL && p.z>8.)){
            float a=atan(cam.y,cam.x);
            C=trim*(.53+.27*key+.18*R.z+.21*sin(2.*a+1.17+R.x*3.))+.24*chrome;
            if(surface==GRILLE) C*=leica?.69+.23*cos(a*252.):.78;
            if(surface==STEEL && finish==8) C=vec3(.75,.064,.04);
        } else if(p.z>9.17){
            // Three lenses and a ToF window below the circular cover.
            bool upper=cam.y> -6.;
            vec2 q=cam-vec2(sign(cam.x)*(upper?14.24:9.),upper?6.:-17.87);
            vec2 v=q/(upper?(cam.x<0.?1.:1.12):(cam.x<0.?.86:.72));
            float edge=length(q)-(upper?8.97:5.36);
            float sheen=smoothstep(.45,1.32,(cam.y-cam.x)/27.+.63*R.x+.26*R.y);
            if(surface==ISLAND) C=vec3(.009,.011,.021);
            if(surface==FLASH){
                vec2 u=vec2(abs(cam.x)-1.83,cam.y-21.52);
                C=(cam.x<0.?vec3(.98,.91,.77):vec3(.89,.918,.985))*(.95-.38*dot(u,u))+.06*noise;
                C+=.24*spot(u+vec2(.24,-.2),vec2(.54));
            } else {
                C+=.061*exp(-sq(edge/.18));
                vec2 off=R.xy*.85+vec2(.024*cam.x,.011*cam.y);
                vec3 under=C;
                C+=vec3(.74,.46,.24)*spot(v-vec2(-1.02,1.3)-off,vec2(.81,.42));
                C+=vec3(.17,.32,.72)*spot(v-vec2(.97,-1.04)+off*.68,vec2(.58,.82));
                C+=vec3(.49,.16,.43)*spot(v-vec2(-1.45,.44)-off,vec2(.36,.77));
                C+=vec3(.84,.98,1.)*spot(v-vec2(-.76,1.21)-off,vec2(.36,.315));
                C+=vec3(.09,.18,.34)*exp(-sq((length(v)-2.36)/.18))*max(0.,-v.x*.34);
                if(upper && cam.x>0.){
                    float iris=.5+.5*cos(3.*atan(v.y+.001,v.x)+R.x*3.);
                    C=under+(C-under)*.09+cool*.063*iris*(1.-smoothstep(2.3,3.8,length(v)));
                } else if(!upper && cam.x>0.) C=mix(under,C.bgr,.49);
                else if(finish==11) C=mix(C,C.gbr,.62);
            }
            float arc=length(cam-vec2(37.,-41.)+R.xy*9.);
            C+=cool*(.022+.057*f+.055*white+.176*sheen+.105*exp(-sq((dist-27.61)/.19))
                     +.061*smoothstep(63.,64.,arc));
        }
        rgba=vec4(clamp(C,0.,1.),1.);
        return;
    }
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
        // Trace the tinted backing through the rounded glass, including the lens seats.
        vec3 ray=transpose(rotation)*refract(-V,N,1./1.52);
        vec2 shift=ray.xy*(p.z-4.1)/max(.4,-ray.z);
        float edge=-pill(p.xy+shift-vec2(0.,54.56),vec2(32.31,20.51),4.05);
        float seat=max(0.,length(q+shift)-8.12);
        float fresnel=.043+.957*pow(1.-nv,5.);
        vec3 backing=tint*(.72+.3*key)*(1.-.64*exp(-seat*1.45));
        backing+=cool*(.074*exp(-sq((edge-.66)/.24))+.027*exp(-sq((seat-.47)/.2)));
        // A softbox reflected across the face and a narrow rim on the curved sides.
        float box=glassLight(R);
        float rim=exp(-sq((R.y-.58)/.22))+.8*exp(-sq((R.x+.72)/.19));
        float side=dot(R,vec3(.64,.77,0.));
        float fill=exp(-sq((side-.31)/.14))+.72*exp(-sq((side+.47)/.11));
        vec3 reflected=cool*(.068+.24*white+.24*rim+1.67*box+.54*fill)+.15*max(0.,R.y);
        C=backing+reflected*min(.52,sqrt(fresnel))*(1.-.46*exp(-seat*.88));
        float bevel=1.-smoothstep(.32,.89,-pill(p.xy-vec2(0.,54.56),vec2(32.31,20.51),4.05));
        vec3 polish=cool*(.16+.23*rim+.135*fill+.16*white+.16*key);
        C=mix(C,polish,bevel*smoothstep(4.19,4.72,p.z)*.61);
    } else if(k70 && (surface==RAIL || surface==RED)){
        // Bead-blasted aluminium: broad, low-contrast light and body-fixed grain.
        float satin=softbox(R,vec3(-.52,.85,.92),2.)+.65*softbox(R,vec3(.9,-.4,.6),2.);
        float grit=grain((p.xy+p.z*vec2(1.09,-.98))*7.)*.6+noise*.4;
        C=tint*(.46+.31*key+.28*satin+.12*N.y+.12*f)+.043*grit;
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
        vec2 q=p.xy-(finish>=12?vec2(-19.,76.44):vec2(0.,k70?74.51:75.03));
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
        C+=cool*(.019+.094*glassLight(R)+.078*spot(q/7.2+vec2(.2,-.72)-R.xy*.83,vec2(1.1,.55))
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
