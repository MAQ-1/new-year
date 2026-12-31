/** Tileable noise shared by the baked textures. */
export const NOISE = /* glsl */ `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ return vec2(h21(p),h21(p+17.7)); }
float tn(vec2 p, vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); vec2 a=mod(i,per),b=mod(i+1.,per); return mix(mix(h21(a),h21(vec2(b.x,a.y)),f.x),mix(h21(vec2(a.x,b.y)),h21(b),f.x),f.y); }
float tfbm(vec2 p, vec2 per){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*tn(p,per); p*=2.; per*=2.; a*=.5; } return s; }
`
/** Studio backdrop in display colour, from normalised screen position. One function for wall and floor, so they never show a seam. */
export const STUDIO = /* glsl */ `
uniform vec4 uGlowAt; // xy centre, z radius, w aspect
vec3 studio(vec2 q){
  vec2 d=(q-uGlowAt.xy)*vec2(uGlowAt.w,1.); float r=length(d)/uGlowAt.z;
  vec3 warm=vec3(.976,.945,.878), mid=vec3(.925,.880,.796), edge=vec3(.826,.752,.640), sky=vec3(.790,.862,.846);
  vec3 c=mix(warm,mid,smoothstep(0.,1.25,r)); c=mix(c,edge,smoothstep(.9,2.7,r)*.85);
  return mix(c,sky,smoothstep(.35,1.15,q.y)*.42*(1.-smoothstep(1.4,2.8,r)*.5));
}
`
