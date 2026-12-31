/** Surfaces, all procedural except the coastlines, which are real. n is the direction from the planet's centre. */
export const EARTH_MAP = /* glsl */ `
uniform sampler2D uMap;
/** r: land, g: borders, b: city lights */
vec3 earthMap(vec3 n){
  vec2 uv=vec2(atan(-n.z,n.x)/6.283185+.5, asin(clamp(n.y,-1.,1.))/3.141593+.5);
  return textureLod(uMap,uv,0.).rgb;
}
float clouds(vec3 n, float t){
  n.xz=rot(t*.012)*n.xz;
  vec3 q=n*2.6+vec3(0.,t*.004,0.);
  float w=fbm(q+vec3(4.,1.,8.));
  float c=fbm(q*vec3(1.,1.9,1.)+w*1.5);
  return smoothstep(.5,.76,c);
}
/** Lit surface as seen from space. light is the sun's direction, day runs 0..1. */
vec3 earthLook(vec3 n, vec3 light, float t, out float fam){
  vec3 m=earthMap(n);
  float land=smoothstep(.35,.65,m.r);
  float coast=1.-abs(m.r*2.-1.);
  float relief=fbm(n*9.);
  float ice=smoothstep(.9,.97,abs(n.y)+.05*(relief-.5));
  float s=dot(n,light), day=smoothstep(-.12,.3,s);
  float forest=fbm(n*5.+11.);
  vec3 c=mix(SILVER*.12+SILVER*.05*vnoise(n*38.+t*.2), mix(IVORY,GOLD,.18)*(.36+.55*relief*relief*1.6+.12*forest), land);
  c+=IVORY*coast*.13;
  c=mix(c,IVORY*.92,ice*.8);
  float cl=clouds(n,t);
  c*=1.-.35*clouds(n+light*.02,t);
  c=mix(c,vec3(.93,.94,.96),cl*.8);
  vec3 lit=c*(.05+1.05*day*(.35+.65*max(s,0.)));
  lit+=GOLD*m.b*(1.-day)*(1.-cl*.6)*1.15;
  lit+=SILVER*land*(1.-day)*.045;
  fam= cl>.45 ? INK_SOFT : land>.5 ? INK_DENSE : INK_SOFT;
  return lit;
}
`

export const SUN_SURFACE = /* glsl */ `
float sunBoil(vec3 n, float t){
  float a=fbm(n*3.2+vec3(0.,t*.12,t*.05));
  float b=fbm(n*8.+a*2.4+vec3(t*.16,0.,-t*.1));
  float cell=abs(vnoise(n*15.+b*2.+t*.2)*2.-1.);
  return a*.55+b*.55+cell*.22;
}
`

/** One planet per program: KIND is defined by whoever includes this, so only that surface has to be compiled. */
export const PLANETS = /* glsl */ `
vec3 planetLook(vec3 n, float t, out float fam){
  fam=INK_ANY;
  float lat=n.y;
#if KIND==0 // Mercury: cratered
    float k=fbm(n*6.), c=smoothstep(.62,.7,vnoise(n*7.));
    fam=INK_DENSE; return SILVER*(.45+.7*k)-c*.22;
#endif
#if KIND==1 // Venus: thick, slow, sheared cloud
    vec3 q=n; q.xz=rot(t*.05+lat*1.4)*q.xz;
    float k=fbm(q*vec3(2.,5.,2.)+fbm(q*3.)*1.3);
    fam=INK_LINE; return mix(IVORY,GOLD,.4)*(.5+.62*k);
#endif
#if KIND==3 // Mars: dark basins, bright deserts, a polar cap, one long canyon
    float k=fbm(n*2.7+5.), f=fbm(n*8.);
    float basin=smoothstep(.47,.6,k);
    float canyon=exp(-sq((lat+.12+.05*sin(n.x*7.))*24.))*smoothstep(.1,.5,n.z);
    float cap=smoothstep(.87,.92,lat+.03*f)+smoothstep(.92,.96,-lat);
    vec3 c=mix(vec3(1.,.73,.52)*(.62+.45*f),vec3(.62,.46,.36)*(.4+.3*f),basin);
    c=mix(c,vec3(.24,.17,.13),canyon*.8);
    fam=INK_DENSE; return mix(c,IVORY,min(cap,1.));
#endif
#if KIND==4 // Jupiter: bands sliding past each other, and the storm
    float drift=sin(lat*19.)*.5;
    vec3 q=n; q.xz=rot(t*(.1+.05*drift))*q.xz;
    float w=fbm(q*vec3(4.,9.,4.)+t*.03);
    float band=sin(lat*17.+w*2.2+sin(lat*41.)*.35);
    vec3 c=mix(vec3(.55,.44,.35),IVORY,smoothstep(-.55,.55,band));
    c*=.72+.42*fbm(q*vec3(6.,20.,6.));
    vec3 g=n; g.xz=rot(t*.1)*g.xz;
    vec2 s=vec2(atan(g.x,g.z)*1.1,(lat+.34)*2.6); float e=length(s*vec2(1.,1.25));
    float storm=smoothstep(.42,.3,e);
    c=mix(c,vec3(1.,.66,.45)*(.62+.38*sin(e*36.-t*1.5+atan(s.y,s.x))),storm);
    fam=INK_ANY; return c;
#endif
#if KIND==5 // Saturn: soft, narrow bands
    float w=fbm(n*vec3(3.,8.,3.)+t*.02);
    float band=sin(lat*24.+w*1.2)*.5+.5;
    return mix(GOLD*.62,mix(IVORY,GOLD,.4),band)*(.78+.3*w);
#endif
#if KIND==6
  fam=INK_SOFT; return mix(SILVER,IVORY,.35)*(.72+.16*sin(n.x*7.)+.18*fbm(n*3.));
#endif
#if KIND==8 // our Moon
    float maria=smoothstep(.46,.6,fbm(n*2.2+2.)), k=fbm(n*9.);
    fam=INK_DENSE; return IVORY*(.55+.55*k)*(1.-.5*maria);
#endif
#if KIND==7 // Neptune: streaks and a dark spot
  float nw=fbm(n*vec3(3.,9.,3.)+t*.05);
  float spot=smoothstep(.34,.2,length(vec2(n.x-.2,(n.y+.25)*1.7)))*step(0.,n.z);
  fam=INK_LINE; return mix(SILVER*.8,IVORY,smoothstep(.5,.72,nw))*(.62+.45*nw)*(1.-.6*spot);
#endif
}
`
