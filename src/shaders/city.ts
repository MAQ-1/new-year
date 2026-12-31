import { INK, NOISE, PALETTE } from './common.ts'

const HEAD = /* glsl */ `
precision highp float; precision highp int;
uniform float uTime;
${NOISE}${PALETTE}${INK}
`
/** Weather, light and air, shared by everything in the city. */
export const ENV = /* glsl */ `
uniform vec3 uEye,uSkyTop,uSkyLow,uKeyDir,uKey,uAmb; uniform float uFog,uWin,uSnow,uWet,uFlash,uDeep;
vec3 skyAt(vec3 d){ return mix(uSkyLow,uSkyTop,pow(clamp(d.y*1.5+.04,0.,1.),.6)); }
vec3 lit(vec3 c, vec3 N, vec3 P){
  float cap=uSnow*smoothstep(.55,.9,N.y)*smoothstep(.2,.5,vnoise(P*1.7)+.25);
  c=mix(c,vec3(.95),cap);
  vec3 l=c*(uAmb*(.55+.45*N.y)+uKey*max(dot(N,uKeyDir),0.)+vec3(uFlash)*.5*max(N.y+.3,0.));
  vec3 V=normalize(uEye-P);
  l+=uWet*pow(1.-max(dot(N,V),0.),4.)*(uSkyLow+vec3(.12))*step(.3,N.y);
  return l;
}
vec3 air(vec3 c, vec3 P){
  vec3 d=P-uEye; float r=length(d);
  // What is far away gives way to who is near.
  return mix(c,mix(uSkyLow,uSkyTop,.25)*.85,1.-exp(-r*uFog/(1.+max(uEye.y-8.,0.)*.05)))*(1.-uDeep*smoothstep(5.,16.,r));
}
`

export const BUILDING_VERT = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix,viewMatrix;
in vec3 position,normal; in vec4 iAt,iSize; // x, base, z, seed ; w, h, d, style
out vec3 vW,vN,vQ; flat out vec4 vKind;
void main(){
  vec3 p=(position+vec3(0.,.5,0.))*iSize.xyz; vW=p+iAt.xyz; vN=normal; vQ=p; vKind=vec4(iAt.w,iSize.w,iSize.y,abs(normal.x)>.5?iSize.z:iSize.x);
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}
`
export const BUILDING_FRAG = HEAD + ENV + /* glsl */ `
in vec3 vW,vN,vQ; flat in vec4 vKind; out vec4 o;
void main(){
  float seed=vKind.x, style=vKind.y; float r=length(vW-uEye);
  vec3 c=vec3(.36+.3*hash1(seed*13.)); vec3 glow=vec3(0.); float fam=INK_ANY;
  if(vN.y>.5){
    c*=.7+.35*step(.08,fract(vQ.x*.4))*step(.08,fract(vQ.z*.4));
    // Low walls around the roof catch the light.
    vec2 e=vec2(abs(vQ.x),abs(vQ.z)); c+=.22*step(vKind.w*.5-.7,max(e.x,e.y));
    c*=1.+clamp((uEye.y-20.)*.002,0.,.2);
  } else {
    float u=(abs(vN.x)>.5?vQ.z:vQ.x)+vKind.w*.5, y=vQ.y;
    float cw=mix(2.4,3.6,hash1(seed*3.7)), fh=3.2;
    vec2 id=vec2(floor(u/cw),floor(y/fh)), f=vec2(fract(u/cw),fract(y/fh));
    vec2 face=vN.xz*7.;
    float h=hash3(vec3(id+face,seed*91.));
    // Now and then somebody goes to bed, and somebody else comes home.
    float shift=floor(uTime*.11+h*13.);
    float on=step(hash3(vec3(id+face+shift*.7,seed*33.+shift)),uWin*(.42+.35*hash1(seed*5.)));
    float wide=style>.66?.42:.3, tall=style>.66?.36:.3;
    float w=step(abs(f.x-.5),wide)*step(abs(f.y-.52),tall);
    float bars=1.-.5*step(abs(f.x-.5),.03);
    float curtain=smoothstep(.0,.05,abs(f.x-.5)-(.1+.12*hash3(vec3(id,3.+seed))+.025*sin(uTime*(.6+h)+y*2.)));
    float person=step(.93,h)*smoothstep(.12,.1,length((f-vec2(.5+.18*sin(uTime*.3+h*40.),.36))*vec2(1.,.75)));
    vec3 warm=mix(IVORY,mix(GOLD,AMBER,h),.35+.65*step(.3,h));
    float far=smoothstep(170.,420.,r);
    float mask=mix(w*bars*(1.-.55*curtain)*(1.-person*.9),wide*tall*3.4,far);
    glow=warm*on*mask*(.62+.38*h)*smoothstep(1.,4.,y);
    c*=1.-.45*w; c+=.16*step(.9,f.y)+.1*step(.93,f.x);
    // A lit ground floor: shops, doors, someone waiting.
    float shop=step(y,3.6)*step(.4,hash2(vec2(floor(u/5.),seed*7.)));
    glow+=GOLD*shop*uWin*.65*step(.12,fract(u/5.))*step(.4,y);
    fam= on*w>.5 ? INK_DENSE : INK_ANY;
  }
  vec3 l=lit(c,vN,vW)+glow;
  o=vec4(air(l,vW),fam);
}
`

export const GROUND_FRAG = HEAD + ENV + /* glsl */ `
in vec3 vW,vN; out vec4 o;
const float P=46., W=12.;
void main(){
  vec2 g=vW.xz-vec2(23.,-14.4); vec2 c=mod(g+P*.5,P)-P*.5; // distance from each road's centre line
  float rx=step(abs(c.x),W*.5), rz=step(abs(c.y),W*.5), road=max(rx,rz);
  vec3 k=vec3(mix(.17,.05,road));
  float cross_=rx*rz;
  float dash=(rx*step(abs(c.x),.14)*step(.5,fract(g.y*.16))+rz*step(abs(c.y),.14)*step(.5,fract(g.x*.16)))*(1.-cross_);
  float zebra=(rx*step(abs(abs(c.y)-W*.5-1.8),1.1)*step(.5,fract(g.x*.8))+rz*step(abs(abs(c.x)-W*.5-1.8),1.1)*step(.5,fract(g.y*.8)));
  k+=vec3(.5)*dash+vec3(.35)*zebra;
  k+=.12*(1.-road)*step(max(1.-abs(abs(c.x)-W*.5),1.-abs(abs(c.y)-W*.5)),1.)*step(.0,1.-min(abs(abs(c.x)-W*.5),abs(abs(c.y)-W*.5)));
  // Pools of lamplight along the pavement.
  vec2 q=vec2(mod(g.x+5.75,11.5)-5.75,mod(g.y+5.75,11.5)-5.75);
  float pool=exp(-dot(vec2(q.x,abs(c.y)-W*.5-.6),vec2(q.x,abs(c.y)-W*.5-.6))*.055)+exp(-dot(vec2(q.y,abs(c.x)-W*.5-.6),vec2(q.y,abs(c.x)-W*.5-.6))*.055);
  vec3 l=lit(k,vec3(0.,1.,0.),vW)+GOLD*pool*uWin*(.3+uWet*.3)*(1.+clamp((uEye.y-20.)*.02,0.,2.6));
  l+=uWet*road*vec3(.12)*vnoise(vec3(vW.xz*.5,uTime*2.))*(.5+uWin);
  o=vec4(air(l,vW),road>.5?INK_SOFT:INK_ANY);
}
`
export const WORLD_VERT = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix,viewMatrix,modelMatrix; uniform float uTime;
in vec3 position,normal; out vec3 vW,vN;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }
`

export const PROP_VERT = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix,viewMatrix,modelMatrix; uniform float uTime;
in vec3 position,normal; in vec4 color; // albedo, emission, wind, texture
out vec3 vW,vN; out vec4 vC;
void main(){
  vec4 w=modelMatrix*vec4(position,1.); vC=color; vN=normalize(mat3(modelMatrix)*normal);
  float a=color.z*sin(uTime*1.9+w.x*2.3+w.y*1.7)*.5+color.z*sin(uTime*3.1+w.x*5.)*.2;
  w.z+=a; w.x+=a*.25; vN=normalize(vN+vec3(a*2.,0.,0.));
  vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w;
}
`
export const PROP_FRAG = HEAD + ENV + /* glsl */ `
uniform float uLamp; in vec3 vW,vN; in vec4 vC; out vec4 o;
void main(){
  vec3 N=normalize(gl_FrontFacing?vN:-vN); vec3 c=vec3(vC.x);
  if(vC.w>.5&&N.y>.5){ // roof tiles, and puddles that hold the sky
    vec2 t=abs(fract(vW.xz*.9)-.5); c*=1.-.45*step(.46,max(t.x,t.y)); c*=.8+.4*vnoise(vW*3.);
    float pud=smoothstep(.5,.62,vnoise(vec3(vW.xz*.7,2.)))*uWet;
    vec2 rp=vW.xz*3.; vec2 ri=floor(rp); float ph=fract(uTime*1.3+hash2(ri)); float rg=abs(length(fract(rp)-.5)-ph*.45);
    vec3 l=lit(c,N,vW); vec3 V=normalize(vW-uEye);
    vec3 mir=skyAt(reflect(V,vec3(0.,1.,0.)))*1.6+GOLD*uLamp*.3*vnoise(vec3(vW.x*2.,vW.z*5.,uTime));
    l=mix(l,mir+vec3(.5)*(1.-smoothstep(.0,.06,rg))*(1.-ph),pud*.85);
    l+=GOLD*uLamp*.13*exp(-dot(vW.xz-vec2(1.,3.),vW.xz-vec2(1.,3.))*.05);
    o=vec4(air(l,vW),INK_ANY); return;
  }
  vec3 l=lit(c,N,vW)+GOLD*vC.y;
  l+=c*GOLD*uLamp*.35*exp(-length(vW-vec2(1.4,2.2).xyx)*.35);
  o=vec4(air(l,vW),vC.y>.3?INK_DENSE:INK_ANY);
}
`

export const PERSON_VERT = /* glsl */ `
precision highp float;
uniform mat4 projectionMatrix,viewMatrix,modelMatrix; uniform float uTime,uWind; uniform int uSkin;
${NOISE}
in vec3 position,normal; out vec3 vW,vN,vL;
void main(){
  vec3 p=position; vL=position;
  if(uSkin==4){ // hair lifts more the further it is from the scalp
    float f=smoothstep(.12,-.02,p.y)*.9+smoothstep(.2,.26,p.y)*.6+.15;
    float w=sin(uTime*2.3+p.x*30.+p.y*18.)*.5+sin(uTime*3.7+p.z*42.)*.3;
    p+=vec3(.011*w+.006,.0045*w,-.009*w-.007)*f*uWind;
  }
  if(uSkin==1){ float w=vnoise(p*24.+vec3(0.,uTime*1.8,uTime*.9))-.5; p+=normal*w*.011*uWind; }
  vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w;
}
`
export const PERSON_FRAG = HEAD + ENV + /* glsl */ `
uniform int uSkin; uniform float uFace,uBlink,uSmile,uLamp,uStudio,uHero; uniform vec2 uGaze; uniform vec3 uMirrorLight;
in vec3 vW,vN,vL; out vec4 o;
void main(){
  vec3 N=normalize(vN), V=normalize(uEye-vW); vec3 p=vL;
  vec3 c; float fam=INK_ANY;
  if(uSkin==0) c=vec3(.78,.70,.62);
  else if(uSkin==1){ c=vec3(.5)*(.86+.2*sin(p.y*230.)*.3); fam=INK_ANY; }
  else if(uSkin==2){ c=vec3(.3); fam=INK_ANY; }
  else if(uSkin==3) c=vec3(.62);
  else { c=vec3(.44+.17*sin(p.x*160.+p.y*50.+p.z*70.)); fam=INK_LINE; }
  float feature=1.; vec3 add=vec3(0.);
  if(uFace>.5&&p.z>.035){
    float ax=abs(p.x), sx=sign(p.x);
    // Eyes
    float open=1.-uBlink; float squint=1.-.28*uSmile;
    vec2 e=vec2(ax-.0315,p.y-.1115);
    float lidTop=.0078*open*squint*sqrt(max(1.-sq(e.x/.0152),0.)), lidLow=-.0052*open*(1.-.35*uSmile)*sqrt(max(1.-sq(e.x/.0152),0.));
    if(abs(e.x)<.0152){
      if(e.y<lidTop&&e.y>lidLow){
        c=vec3(.95); vec2 g=vec2(e.x*sx,e.y)-uGaze*vec2(.0045,.0025); float ir=length(g);
        c=mix(c,vec3(.1),smoothstep(.0072,.0060,ir)); c=mix(c,vec3(1.4),smoothstep(.0026,.0015,length(g-vec2(.0024,.0026))));
        N=normalize(mix(N,V,.6));
      }
      feature*=1.-.8*smoothstep(.0030,.0012,abs(e.y-lidTop-.0010))*smoothstep(.0152,.012,abs(e.x));
      feature*=1.-.3*smoothstep(.0025,.001,abs(e.y-lidLow));
    }
    feature*=1.-.26*exp(-dot(e*vec2(60.,85.),e*vec2(60.,85.)));
    // Brows lift a little with a smile.
    float by=.1315+.0025*uSmile-.0045*sq((ax-.028)/.018)+.0012*(ax-.02)/.02;
    feature*=1.-.72*smoothstep(.0046,.0022,abs(p.y-by))*smoothstep(.050,.043,ax)*smoothstep(.009,.014,ax);
    // Mouth: the corners do the talking.
    float mw=.0205*(1.+.24*uSmile); float mx=ax/mw;
    float my=.0535-.0018*uSmile+uSmile*.0088*mx*mx;
    if(mx<1.12){
      float th=.0024*(1.-.5*mx*mx);
      feature*=1.-.86*smoothstep(th+.0014,th*.5,abs(p.y-my))*smoothstep(1.12,.96,mx);
      float lips=smoothstep(.0085,.0055,abs(p.y-my))*smoothstep(1.02,.8,mx); c=mix(c,vec3(.58,.40,.36),lips*.6);
      add+=c*.16*smoothstep(.004,.0,abs(p.y-my+.0075))*(1.-mx*mx)*step(mx,1.);
    }
    float fold=smoothstep(.0035,.0,abs(length(vec2(ax-.012,p.y-.047))-.0265))*step(.018,ax)*step(.05,p.y)*step(p.y,.074);
    feature*=1.-.34*fold*uSmile;
    add+=c*.2*uSmile*exp(-dot(vec2(ax-.04,p.y-.079)*70.,vec2(ax-.04,p.y-.079)*70.));
    // Beneath the nose, and beside it.
    feature*=1.-.4*exp(-dot(vec2(ax-.0065,p.y-.0755)*vec2(220.,300.),vec2(ax-.0065,p.y-.0755)*vec2(220.,300.)));
    fam=INK_ANY;
  }
  vec3 l=lit(c,N,vW)*feature+add*(uAmb+uKey);
  float rim=pow(1.-max(dot(N,V),0.),2.6);
  l+=(uKey*.8+vec3(.30,.31,.34))*rim*(.35+.65*smoothstep(-.4,.5,dot(N,uKeyDir)));
  // The string of bulbs behind, and the cup's small warmth from below.
  vec3 L=normalize(vec3(1.6,2.5,2.4)-vW); l+=c*feature*GOLD*uLamp*.62*max(dot(N,L),0.);
  l+=c*feature*GOLD*uLamp*.42*max(dot(N,normalize(uEye+vec3(0.,.5,0.)-vW)),0.);
  l+=c*feature*uHero*(.35+.65*max(dot(N,normalize(V+vec3(0.,.35,0.))),0.));
  if(uStudio>0.){
    float k=max(dot(N,normalize(uMirrorLight)),0.);
    vec3 s=c*feature*(.36+.62*k+.14*max(N.y,0.))+add*.7+vec3(.4)*rim*.7; l=mix(l,s,uStudio);
  }
  o=vec4(l,fam);
}
`

export const SKY = /* glsl */ `
uniform float uStars,uSunDisc,uCloud,uVeil; uniform vec3 uSunDir;
void shade(vec3 ro, vec3 rd){
  vec3 c=skyAt(rd); float fam=INK_SOFT;
  float h=max(rd.y,0.);
  if(rd.y>0.){
    vec2 q=rd.xz/(rd.y+.12);
    float cl=smoothstep(.45,.8,fbm(vec3(q*.9+uTime*.012,uTime*.01)));
    c+=cl*uCloud*(uSkyLow*.55+vec3(.03))*smoothstep(0.,.2,rd.y);
  }
  float a=acos(clamp(dot(rd,uSunDir),-1.,1.));
  vec3 disc=mix(IVORY,GOLD,uSunDisc);
  float R=mix(.032,.085,uSunDisc);
  float face=smoothstep(R,R*.93,a);
  float maria=1.-.35*(1.-uSunDisc)*smoothstep(.45,.6,vnoise(rd*70.));
  c+=disc*(face*maria*.95+exp(-a*mix(16.,5.,uSunDisc))*mix(.12,.5,uSunDisc)*length(uKey))*step(-.06,rd.y);
  c+=vec3(.8,.84,.95)*uFlash*(.3+.9*fbm(rd*3.+9.))*smoothstep(-.1,.4,rd.y+.1);
  if(face>.5) fam=INK_DENSE;
  o=vec4(c,fam);
}
`
export const VEIL = /* glsl */ `
uniform float uVeil,uTime; out vec4 o;
${NOISE}
void main(){
  vec2 s=(vUv-.5)*vec2(1.6,1.);
  float f=fbm(vec3(s*(2.6+uVeil),uTime*.5))*.62+.38*fbm(vec3(s*7.,uTime*.9+4.));
  float w=smoothstep(1.-uVeil*1.05,1.32-uVeil*.95,f+.32);
  o=vec4(vec3(.5,.52,.56)*(.35+f*.95)*w,w);
}
`
