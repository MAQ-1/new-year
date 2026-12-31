/** Everything loose in the city's air, drawn as separate characters. */
export const WEATHER = /* glsl */ `
in vec3 position; in vec2 aKind; // 0 rain, 1 snow, 2 petals and leaves, 3 motes
uniform float uRain,uSnowing,uPetal,uMote,uCalm; uniform vec3 uEye;
void main(){
  int k=int(aKind.x); float s=aKind.y; vec3 box=vec3(13.,8.,13.);
  float speed=k==0?11.+5.*s:k==1?.55+.5*s:k==2?.45+.4*s:.06;
  float amount=k==0?uRain:k==1?uSnowing:k==2?uPetal:uMote;
  vec3 p=position*box;
  p.y-=uTime*speed;
  p.x+=k==0?p.y*.12:uTime*(k==2?.8:.25)+sin(uTime*(.6+s)+s*40.)*.5*uCalm;
  p.z+=k==0?0.:cos(uTime*(.5+s)+s*31.)*.4*uCalm;
  p=mod(p-uEye+box*.5,box)-box*.5+uEye;
  vec4 mv=viewMatrix*vec4(p,1.); vec4 c=projectionMatrix*mv; float d=-mv.z;
  float a=smoothstep(.25,1.2,d)*smoothstep(9.,4.,d)*step(s,amount)*smoothstep(0.,.15,amount)*step(-41.,p.y);
  vec3 col=k==2?mix(IVORY,GOLD,step(.5,fract(s*7.))*.8):k==3?GOLD:mix(SILVER,IVORY,s);
  float g=k==0?glyph(.45+floor(s*2.)*.1,1):k==1?(s>.55?10.:14.):k==2?float(int[4](79,12,72,7)[int(s*39.)%4]):14.;
  if(k==0) g=s<.5?15.:92.;
  put(c,clamp((k==0?105.:k==1?66.:70.)/d,5.,34.),g,col,a*(k==0?.85:k==3?.7:1.)*seen(c,.02),k==0?.12:k==2?uTime*(1.+s*2.)+s*20.:s*6.);
}
`
export const LAMPS = /* glsl */ `
in vec3 position; in vec3 aLamp; // kind (0 street, 1 string, 2 clay lamp, 3 sky lantern), seed, size
uniform float uWin,uLamp,uFest,uFog;
void main(){
  int k=int(aLamp.x); float s=aLamp.y; vec3 p=position; float on=k==0?uWin:k==1?uLamp:uFest;
  if(k==1) p.y+=sin(uTime*1.2+p.x*2.)*.02;
  if(k==3){ float u=fract(uTime*.018+s); p+=vec3(sin(uTime*.2+s*40.)*3.+u*14.,u*95.,cos(uTime*.17+s*30.)*3.); on*=smoothstep(0.,.08,u)*smoothstep(1.,.7,u); }
  float fl=k==2?.75+.25*vnoise(vec3(uTime*7.,s*90.,0.)):.9+.1*sin(uTime*2.+s*50.);
  vec4 mv=viewMatrix*vec4(p,1.); vec4 c=projectionMatrix*mv; float d=-mv.z;
  int set=k==1||k==2?2:1; float g=k==3?(s>.5?79.:47.):k==0?10.:k==1?(s>.5?79.:10.):(s>.5?10.:79.);
  put(c,clamp(aLamp.z*900./d,k==0?5.:4.,30.),g,mix(GOLD,mix(IVORY,AMBER,s),.45),on*fl*exp(-d*uFog*.55)*seen(c,.03),0.);
}
`
/** Cars exist twice: a dark body in the scene, and these lights. Both follow the same road. */
export const CAR_PATH = /* glsl */ `
vec4 car(float id, float t){ // xz, heading as unit vector
  float r=floor(hash1(id*3.1)*9.)-4.; float side=hash1(id*7.7)<.5?-1.:1.; float along=hash1(id*1.9)*420.; float v=(7.+7.*hash1(id*5.3))*side;
  float q=mod(along+t*v+210.,420.)-210.;
  if(hash1(id*9.1)<.55) return vec4(q,-14.4+r*46.+side*3.,side,0.);
  return vec4(23.+r*46.-side*3.,q,0.,side);
}
`
export const CARLIGHTS = /* glsl */ `
in vec3 position; uniform float uWin,uFog; uniform vec3 uEye;
${CAR_PATH}
void main(){
  vec4 k=car(floor(position.x),uTime); int i=int(position.y);
  vec2 h=k.zw, n=vec2(-h.y,h.x); float front=i<2?1.:-1., s=(i%2==0?1.:-1.);
  vec2 q=k.xy+h*2.*front+n*s*.7;
  vec4 mv=viewMatrix*vec4(q.x,-41.2,q.y,1.); vec4 c=projectionMatrix*mv; float d=-mv.z;
  float f=dot(normalize(uEye.xz-q),h)*front;
  put(c,clamp(420./d,4.,14.),front>0.?79.:13.,front>0.?IVORY:AMBER*.8,(.35+.65*smoothstep(-.3,.6,f))*(.35+.65*uWin)*exp(-d*uFog*.6)*seen(c,.02),0.);
}
`
export const BIRDS = /* glsl */ `
in vec3 position; uniform float uBirds;
void main(){
  float flock=floor(position.x*4.), s=position.y, k=position.z;
  float t=uTime*(.045+.012*flock)+flock*.31; float a=t*6.2832;
  vec3 c0=vec3(cos(a)*(34.+flock*16.),9.+flock*5.+sin(a*2.)*4.,sin(a)*(30.+flock*13.));
  vec3 off=vec3(sin(s*50.+uTime*.7),cos(k*41.+uTime*.9)*.5,cos(s*37.+uTime*.6))*(2.+3.5*k);
  vec4 mv=viewMatrix*vec4(c0+off,1.); vec4 c=projectionMatrix*mv; float d=-mv.z;
  float beat=sin(uTime*(8.+3.*s)+s*50.);
  put(c,clamp(520./d,6.,22.),beat>.3?86.:beat>-.4?13.:62.,IVORY,step(s,uBirds)*.85*seen(c,.02),0.);
}
`
export const VAPOUR = /* glsl */ `
in vec3 position; uniform vec3 uCup,uMouth,uAhead; uniform float uBreath,uSteam;
void main(){
  float s=position.x; bool cup=position.z<.6; vec3 p; float a;
  float u=fract(uTime*(cup?.32:.27)+s);
  if(cup){ p=uCup+vec3((vnoise(vec3(u*4.+s*9.,uTime*.5,s*20.))-.5)*.16*u+(position.y-.5)*.04+u*u*.05,u*.42,(vnoise(vec3(s*30.,u*4.,uTime*.4))-.5)*.14*u); a=sin(u*3.1416)*uSteam*.75; }
  else { float puff=smoothstep(.0,.25,sin(uTime*1.55)); p=uMouth+uAhead*(u*.34)+vec3((position.y-.5)*.16*u,u*.09+(s-.5)*.1*u,(s-.5)*.14*u); a=sin(u*3.1416)*uBreath*puff*.7; }
  vec4 mv=viewMatrix*vec4(p,1.); vec4 c=projectionMatrix*mv;
  put(c,clamp((9.+20.*u)/-mv.z,5.,22.),glyph(s*9.+floor(u*4.)*.2,u>.45?0:1),IVORY,a*seen(c,.05),s*6.+u*2.);
}
`
export const LEAVES = /* glsl */ `
in vec3 position; in vec3 aSeed; uniform float uLeaf,uBloom,uAutumn; uniform vec3 uKey,uAmb;
void main(){
  float s=aSeed.x;
  float grown=smoothstep(s*.8,s*.8+.2,uLeaf);
  vec3 p=position; p+=vec3(sin(uTime*1.7+p.y*4.+s*6.),cos(uTime*1.3+s*9.)*.4,sin(uTime*1.4+p.x*5.))*.025;
  vec4 mv=viewMatrix*vec4(p,1.); vec4 c=projectionMatrix*mv;
  bool flower=aSeed.y<uBloom*.42;
  vec3 col=flower?IVORY*1.1:mix(vec3(.62,.66,.6),mix(GOLD,AMBER,aSeed.z),uAutumn);
  float L=dot(uKey+uAmb*1.4,vec3(.33));
  put(c,clamp((flower?42.:34.)*(.7+.6*aSeed.z)/-mv.z,3.,26.)*grown,flower?(aSeed.z>.5?10.:79.):float(int[5](64,5,56,7,24)[int(aSeed.z*4.99)]),col,grown*clamp(.28+L,0.,1.)*seen(c,.05),aSeed.z*6.+sin(uTime+s*9.)*.4);
}
`
/** The mirror: characters leave the walls, the windows and the sky, and gather into a frame. */
export const MIRROR = /* glsl */ `
in vec3 position; in vec3 aFrom; uniform float uGather; uniform vec3 uMirrorAt;
void main(){
  float s=position.z; float e=smoothstep(s*.55,s*.55+.45,uGather); e=e*e*(3.-2.*e);
  float a=position.x*6.2832; bool rim=position.y<.62; float r=rim?1.+(position.y/.62-.5)*.1:sqrt((position.y-.62)/.38)*.95;
  vec3 t=uMirrorAt+vec3(cos(a)*r*.48,sin(a)*r*.66,rim?.02*sin(a*24.):0.);
  t.xy+=.006*vec2(sin(uTime*1.4+a*5.),cos(uTime*1.2+a*4.));
  vec3 p=mix(aFrom,t,e); float arc=sin(e*3.1416);
  p+=vec3(sin(e*6.+s*20.),.6+cos(e*5.+s*30.),sin(s*50.))*arc*1.4;
  vec4 mv=viewMatrix*vec4(p,1.); vec4 c=projectionMatrix*mv; float d=-mv.z;
  float vis=smoothstep(s*.5,s*.5+.08,uGather);
  float shimmer=.55+.45*sin(uTime*2.+a*3.+r*9.);
  put(c,clamp(26./d,5.,20.),glyph(s*37.+floor(uTime*1.5+s*9.)*.13,rim?2:3),mix(IVORY,GOLD,rim?.75:.2),vis*(rim?.95:.26*shimmer+.5*arc)*smoothstep(.12,.5,d),arc*6.);
}
`
