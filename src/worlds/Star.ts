import * as THREE from 'three'
import type { ASCIIEngine } from '../ascii/ASCIIEngine.ts'
import { spriteCloud, spriteMaterial } from '../ascii/Sprites.ts'
import { rng } from '../utils/math.ts'

const BODY = /* glsl */ `
in vec3 position; in float aRole; // 0 heart, 1 orbiting, 2 tail, 3 drawn in from the dark
uniform vec2 uAt,uTail; uniform float uPower,uShow,uPale,uSpeed;
void main(){
  float q=position.x,k=position.y,w=position.z; vec2 px=2./uRes*uPx; vec2 p=uAt; int r=int(aRole);
  vec3 warm=mix(mix(GOLD,AMBER,k*.6),IVORY,uPale); float a=0.,size=9.,g=14.,spin=0.;
  if(r==0){ size=mix(30.,46.,uPower)*(1.+.06*sin(uTime*2.6))*mix(1.,.55,uPale); g=10.; a=1.; spin=uTime*.25; warm=mix(mix(GOLD,IVORY,.35+.3*uPower),IVORY,uPale); }
  else if(r==1){
    float R=mix(20.+16.*k,34.+70.*k,uPower)*(1.+.12*sin(uTime*1.7+q*20.)); float th=q*6.2832+uTime*(.7+1.9*uPower)*(1.3-k*.7);
    vec2 o=vec2(cos(th),sin(th)*(.42+.5*w)); o=rot(w*3.1)*o; p+=o*R*px;
    a=smoothstep(k*.8,k*.8+.25,uPower+.34)*(.35+.65*w); size=6.+7.*w; g=glyph(q*31.+floor(uTime*1.4+k*9.)*.13,k<.4?2:1);
  } else if(r==2){
    float u=q; p+=uTail*u*(60.+520.*uSpeed)*px+vec2(k-.5,w-.5)*(3.+26.*u*uSpeed)*px; a=(1.-u)*(1.-u)*smoothstep(0.,.12,uSpeed)*.9; size=mix(13.,5.,u); g=glyph(k*17.+floor(uTime*6.+w*7.)*.21,u<.25?2:u<.6?1:0);
  } else {
    float u=fract(uTime*(.16+.12*k)+q); float R=(1.-u)*(130.+240.*w); float th=k*6.2832+u*2.6; p+=vec2(cos(th),sin(th))*R*px;
    a=sin(u*3.1416)*smoothstep(.05,.5,uPower)*.75; size=5.+5.*w; g=glyph(w*13.,u>.7?1:0);
  }
  put(vec4(p,0.,1.),size,g,warm,a*uShow,spin);
}
`
/** The star that carries a wish. It lives on the screen, so it stays with the visitor wherever the camera goes. */
export class Star {
  readonly points: THREE.Points
  readonly at = new THREE.Vector2(0.7, 1.3)
  power = 0
  show = 0
  /** 0 gold, 1 the plain white of the first dot. */
  pale = 0
  speed = 0
  private u
  private last = new THREE.Vector2()
  constructor(engine: ASCIIEngine) {
    this.u = { uAt: { value: this.at }, uTail: { value: new THREE.Vector2(0.4, 0.9) }, uPower: { value: 0 }, uShow: { value: 0 }, uPale: { value: 0 }, uSpeed: { value: 0 } }
    const n = 1 + 230 + 150 + 170, r = rng(99), pos = new Float32Array(n * 3), role = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      pos.set([r(), r(), r()], i * 3)
      role[i] = i === 0 ? 0 : i <= 230 ? 1 : i <= 380 ? 2 : 3
    }
    this.points = spriteCloud(n, [['position', pos, 3], ['aRole', role, 1]], spriteMaterial(engine.shared, BODY, this.u))
    this.points.visible = false
    engine.overlay.add(this.points)
  }
  reset() {
    this.power = this.show = this.pale = this.speed = 0
    this.points.visible = false
  }
  update(tailX?: number, tailY?: number) {
    this.points.visible = this.show > 0.003
    if (tailX !== undefined) this.u.uTail.value.set(tailX, tailY!)
    else if (this.last.distanceToSquared(this.at) > 1e-9) this.u.uTail.value.copy(this.last).sub(this.at).normalize()
    this.last.copy(this.at)
    this.u.uPower.value = this.power
    this.u.uShow.value = this.show
    this.u.uPale.value = this.pale
    this.u.uSpeed.value = this.speed
  }
}
