import * as T from 'three'
import { clamp, sunset, vehicleAt } from '../course.js'
import { add, at, group, vec, sun, canvasTexture, outputGLSL } from './math.js'
import { bodywork } from './bodywork.js'
import { environment, skyMap } from './lighting.js'

const colors = [0x28475a, 0x9c271d, 0xdedbd1, 0x45505e]
const vertexShader = /* glsl */ `
attribute vec3 finish;
attribute vec3 color;
uniform vec3 uPaint;
uniform float uTravel;
varying vec3 vPos,vN,vColor;
varying float vFinish;
varying vec2 vUv;
void main(){
  vec3 p=position,n=normal;
  if(abs(finish.z)>.01){
    vec2 center=vec2(.338,finish.z);
    float a=uTravel/.338;
    mat2 roll=mat2(cos(a),-sin(a),sin(a),cos(a));
    p.yz=center+roll*(p.yz-center);
    n.yz=roll*n.yz;
  }
  vN=mat3(modelMatrix)*n;
  vec4 world=modelMatrix*vec4(p,1.);
  vPos=world.xyz;
  vColor=color*mix(vec3(1.),uPaint,finish.y);
  vFinish=finish.x;
  vUv=uv;
  gl_Position=projectionMatrix*viewMatrix*world;
}
`

const fragmentShader = /* glsl */ `
uniform vec3 uSun;
uniform sampler2D uPlate;
uniform float uVisibility;
varying vec3 vPos,vN,vColor;
varying float vFinish;
varying vec2 vUv;
${environment}
void main(){
  // Screen-door fade only beyond the normal sightline or when overtaken
  // directly under the chase camera. The main body stays opaque.
  if(uVisibility<.999 && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))>uVisibility) discard;
  vec3 V=cameraPosition-vPos;
  float dist=length(V);
  V/=dist;
  vec3 N=normalize(vN);
  if(dot(N,V)<0.)N=-N;
  vec3 R=reflect(-V,N);
  float ndv=max(0.,dot(N,V));
  float polish=clamp(vFinish,0.,1.);
  float fres=pow(1.-ndv,4.);
  vec3 env=reflectedCoast(R,uSun,1.-polish);
  float light=max(0.,dot(N,uSun));
  vec3 base=vColor;
  if(vFinish>1.94) {
    vec2 st=vUv;
    if(!gl_FrontFacing) st.x=1.-st.x;
    base=sRGBTransferOETF(texture2D(uPlate,st)).rgb;
    polish=.27;
  }
  vec3 fill=vec3(.47,.54,.68)*(.81+.29*N.y)+vec3(.26,.17,.11)*max(0.,-N.y);
  vec3 col=base*(fill+light*vec3(.81,.48,.195));
  col+=env*pow(polish,2.)*(.46+fres*.53);
  if (abs(vFinish-.97)<.006){
    float edge=min(min(vUv.x,1.-vUv.x),min(vUv.y,1.-vUv.y));
    float border=1.-smoothstep(.014,.034,edge);
    vec2 seat=vec2(abs(vUv.x-.5)-.25,vUv.y-.33)*vec2(10.,5.6);
    float inside=1.-smoothstep(.73,1.14,length(seat));
    col=mix(col,col*.51,border);
    col*=1.-.23*inside;
    col+=vec3(.045,.03,.014)*smoothstep(.0,.64,1.-vUv.y)*smoothstep(.21,.24,abs(vUv.x-.5));
  }
  col+=vec3(1.,.74,.45)*pow(max(0.,dot(R,uSun)),180.)*polish;
  if(vFinish>1. && vFinish<1.94)col=vColor*(vFinish-.11);
  float fog=1.-exp(-dist*dist*.000019);
  col=mix(col,vec3(.81,.55,.47),fog);
  ${outputGLSL}
}
`

// Both lights and their halos are evaluated together, including in the
// mirrored view. The glare falls off continuously as a car turns away.
const lamps = /* glsl */ `
uniform vec3 uLamp;
uniform float uGlow;
varying vec2 v;
void main() {
  vec2 p=vec2(abs(v.x)-.66,v.y);
  float halo=exp(-length(p*vec2(3.68,4.69)))*.51;
  halo+=.3*exp(-length(p*vec2(1.7,38.)));
  halo+=.63*exp(-length(p*vec2(5.1,17.)));
  gl_FragColor=vec4(uLamp,uGlow*halo);
  #include <colorspace_fragment>
}
`
export function vehicles(scene) {
  const pool = [],
    shells = []
  const quad = new T.PlaneGeometry(4.6, 2.35)
  const plate = canvasTexture(192, 64, (ctx, w, h) => {
    ctx.fillStyle = '#141721'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#f2e4ca'
    ctx.fillRect(3, 4, w - 6, h - 8)
    ctx.fillStyle = '#28323d'
    ctx.font = 'bold 43px Arial'
    ctx.textAlign = 'center'
    ctx.fillText('HR  0784', w / 2, 49)
    ctx.fillStyle = '#b94321'
    ctx.fillRect(86, 24, 7, 8)
  })
  function build(wagon) {
    const root = group(scene)
    const uniforms = {
      uSun: { value: sun },
      uSky: skyMap,
      uPlate: { value: plate },
      uPaint: { value: new T.Color() },
      uTravel: { value: 0 },
      uVisibility: { value: 1 },
      uGlow: { value: 1 },
      uLamp: { value: vec() },
    }
    const shell = (shells[+wagon] ??= bodywork(wagon))
    const body = add(
      root,
      shell,
      new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: T.DoubleSide })
    )
    body.castShadow = true
    const light = add(
      root,
      quad,
      new T.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        vertexShader: `
        varying vec2 v;
        void main(){
          v=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
        fragmentShader: lamps,
      })
    )
    return { root, body, light, uniforms, wagon }
  }

  // The pavement uses road coordinates to cast soft contacts and light
  // streaks without a separate decal draw, even with planar reflections off.
  const contacts = [new T.Vector4(), new T.Vector4()]
  function update(s, time, x, { road, traffic, trafficLane } = sunset) {
    for (const car of pool) car.root.visible = false
    for (const p of contacts) p.set(0, -1000, 0, 0)
    function show(d, lane, model, up, slope = 0) {
      const wagon = model === 0 || model === 2
      let car = pool.find((v) => !v.root.visible && v.wagon === wagon)
      if (!car) pool.push((car = build(wagon)))
      const { root, body, light, uniforms } = car
      const gap = d - s
      const far = clamp((245 - gap) / 85, 0, 1)
      const behind = clamp((gap + 4) / 2 + (Math.abs(lane - x) - 1.25), 0, 1)
      const alpha = far * far * (3 - 2 * far) * behind * behind * (3 - 2 * behind)
      root.visible = alpha > 0
      if (!root.visible) return
      at(root, road(d, lane))
      root.rotateY(-Math.atan(slope))
      body.rotation.y = up ? Math.PI : 0
      uniforms.uVisibility.value = alpha
      uniforms.uPaint.value.setHex(colors[model]).convertLinearToSRGB()
      uniforms.uTravel.value = d * (up ? -1 : 1)
      light.position.set(0, up ? 0.642 : 0.752, 2.4)
      uniforms.uLamp.value.set(...(up ? [1, 0.778, 0.452] : [1, 0.022, 0.003]))
      uniforms.uGlow.value = (up ? 1.34 : 0.82) * alpha
      const p = contacts[up ? 1 : 0]
      if (Math.abs(p.y - s) > Math.abs(gap)) p.set(lane, d, up ? 1 : -1, alpha)
    }
    for (const car of traffic) {
      const d = vehicleAt(car, time)
      if (d < s - 8 || d > s + 245) continue
      const slope = (trafficLane(car, d + 1) - trafficLane(car, d - 1)) * 0.5
      show(d, trafficLane(car, d), car.model, car.v < 0, slope)
    }
  }
  return { update, contacts }
}
