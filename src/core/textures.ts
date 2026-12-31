import * as THREE from 'three'
import { NOISE } from './glsl.ts'

/** Draws a full-frame shader into a texture once, so nothing has to be downloaded or evaluated per pixel later. */
export function bake(renderer: THREE.WebGLRenderer, w: number, h: number, body: string, o: { repeat?: boolean; srgb?: boolean } = {}): THREE.Texture {
  const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
  if (o.repeat) rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping; else rt.texture.wrapS = rt.texture.wrapT = THREE.MirroredRepeatWrapping
  rt.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  const m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: `varying vec2 v; ${NOISE} ${body}` })
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), s = new THREE.Scene(); s.add(q); q.frustumCulled = false
  const old = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(s, new THREE.Camera()); renderer.setRenderTarget(old)
  m.dispose(); q.geometry.dispose()
  return rt.texture
}

/** r: fibres, g: slow cloudiness, b: creased wrinkles, a: fine tooth */
export const paperTexture = (r: THREE.WebGLRenderer) => bake(r, 1024, 1024, /* glsl */ `
float fibre(vec2 p, float n, float s){ vec2 i=floor(p*n),f=fract(p*n); float m=0.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(x,y),c=mod(i+g,n),o=h22(c+s); float a=6.283*h21(c+s+3.1); vec2 d=g+o-f,t=vec2(cos(a),sin(a)); float l=dot(d,t); d+=.22*vec2(-t.y,t.x)*l*l; float w=abs(dot(d,vec2(-t.y,t.x))); m=max(m,smoothstep(.055,.0,w)*smoothstep(.75,.35,abs(l))*(.4+.6*o.x)); } return m; }
float ridge(vec2 p, float n){ vec2 i=floor(p*n),f=fract(p*n); float a=9.,b=9.; vec2 ca; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(x,y),c=mod(i+g,n); vec2 o=h22(c); float d=dot(g+o-f,g+o-f); if(d<a){ b=a; a=d; ca=c; } else if(d<b) b=d; } return mix(sqrt(b)-sqrt(a), h21(ca+9.),.45); }
void main(){
  float F=max(max(fibre(v,14.,1.),fibre(v+.31,23.,5.)*.8),fibre(v+.13,37.,9.)*.6);
  float C=tfbm(v*5.,vec2(5.)), W=.6*ridge(v,7.)+.3*ridge(v+.37,15.)+.1*tfbm(v*30.,vec2(30.)), G=.55*tn(v*256.,vec2(256.))+.45*tn(v*512.,vec2(512.));
  gl_FragColor=vec4(F,C,W,G);
}`, { repeat: true })

/** Oiled wooden boards. The texture spans 14 units of desk. */
export const woodTexture = (r: THREE.WebGLRenderer, size: number) => bake(r, size, size, /* glsl */ `
float n2(vec2 p){ return tn(p,vec2(4096.)); }
float f2(vec2 p){ return tfbm(p,vec2(4096.)); }
void main(){
  vec2 p=v*14.; float board=2.35, k=floor(p.y/board+.31), y=fract(p.y/board+.31), id=h21(vec2(k,3.));
  vec2 q=vec2(p.x+id*37.,(y-.5)*board+id*11.);
  float warp=f2(vec2(q.x*.32,q.y*1.1)+9.)*1.7+f2(vec2(q.x*.9,q.y*3.)+31.)*.35;
  float rings=length(vec2(q.y*1.35+warp-.9-id, .55+.25*n2(vec2(q.x*.22,id*50.))))*9.5;
  float g=fract(rings), late=smoothstep(.15,.92,g)*smoothstep(1.,.93,g);
  float streak=f2(vec2(q.x*.8,q.y*34.)), fine=n2(vec2(q.x*5.,q.y*230.)), pore=smoothstep(.80,.93,n2(vec2(q.x*9.,q.y*120.)))*smoothstep(.35,.7,streak);
  vec3 lightw=vec3(.720,.560,.425), midw=vec3(.625,.470,.345), darkw=vec3(.420,.300,.215);
  vec3 c=mix(lightw,midw,streak*1.15); c=mix(c,darkw,late*.30+pore*.55); c*=.86+.26*fine; c*=.90+.20*id;
  float knot=0.; for(int i=0;i<3;i++){ vec2 kp=vec2(h21(vec2(float(i),k))*14.,.22+.56*h21(vec2(k,float(i)+7.))); vec2 d=vec2((p.x-kp.x)*.8,(y-kp.y)*board*1.5); knot=max(knot,smoothstep(.17,.02,length(d)+.03*n2(p*14.))*step(.62,h21(vec2(k+4.,float(i))))); }
  c=mix(c,darkw*.72,knot*.75);
  float edge=min(y,1.-y)*board, seam=smoothstep(.010,.022,edge); c*=mix(.32,1.,seam)*mix(.86,1.,smoothstep(.02,.09,edge));
  gl_FragColor=vec4(c,late*.5+streak*.5);
}`)

/** Any canvas drawing as a texture. */
export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, renderer?: THREE.WebGLRenderer): THREE.CanvasTexture {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')!)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; if (renderer) t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  return t
}
