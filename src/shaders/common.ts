/** Noise and helpers shared by every shader. */
export const NOISE = /* glsl */ `
float sq(float x){ return x*x; } // pow() is undefined for negative numbers
float hash1(float n){ return fract(sin(n*127.1)*43758.5453); }
float hash2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float hash3(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+7.1; a*=.5; } return s; }
float fbm2(vec3 p){ return .62*vnoise(p)+.38*vnoise(p*2.1+3.7); }
mat2 rot(float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c); }
`

export const PALETTE = /* glsl */ `
const vec3 IVORY=vec3(.961,.953,.933);
const vec3 SILVER=vec3(.659,.678,.710);
const vec3 DIM=vec3(.271,.286,.322);
const vec3 GOLD=vec3(1.,.835,.580);
const vec3 AMBER=vec3(1.,.737,.408);
`

/** Which family of characters a surface prefers. Written to the alpha channel, read by the glyph search. */
export const INK = /* glsl */ `
const float INK_ANY=0.;
const float INK_SOFT=.34;
const float INK_LINE=.67;
const float INK_DENSE=1.;
`

export const FULLSCREEN_VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }
`
