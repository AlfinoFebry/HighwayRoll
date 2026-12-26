import * as T from 'three'
import { environment, skyMap, haze } from './lighting.js'
import { sakura } from '../course.js'
import { vec, geometry, outputGLSL, sun, position, add } from './math.js'

const vertexShader = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vPos;
varying vec2 vRoad;
varying vec3 vN;
varying float vOpen;
varying vec4 vReflection;
uniform mat4 uReflection;
attribute float openness;
void main(){
  vRoad=uv;
  vN=normal;
  vOpen=openness;
  vPos=position;
  vReflection=uReflection*vec4(position,1.);
  vec4 worldPosition=vec4(position,1.);
  vec3 transformedNormal=normalMatrix*normal;
  gl_Position=projectionMatrix*viewMatrix*worldPosition;
  #include <shadowmap_vertex>
}`

const fragmentShader = /* glsl */ `
#include <common>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform sampler2D uMirror;
uniform sampler2D uNoise;
uniform sampler2D uStone;
${environment}
${haze}
uniform vec3 uSun;
uniform float uPlanar;
uniform vec3 uBoard;
uniform vec3 uWheels[4];
uniform vec4 uTrail[8];
uniform int uTrailLength;
uniform vec3 uRivals[5];
uniform int uCount;
uniform bool uUltra;
uniform float uTime;
uniform vec4 uTraffic[2];
varying vec3 vPos;
varying vec2 vRoad;
varying vec3 vN;
varying float vOpen;
varying vec4 vReflection;
float line(float d,float w,float blur){
  return 1.-smoothstep(w-blur,w+blur,d);
}
float distanceToTrack(vec2 p,vec2 a,vec2 b){
  vec2 ab=b-a;
  return length(p-a-ab*clamp(dot(p-a,ab)/max(.0001,dot(ab,ab)),0.,1.));
}
void main(){
  vec2 p=vRoad;
  vec3 ray=vPos-cameraPosition;
  float d=length(ray);
  ray/=d;
  float x=abs(p.x);
  vec3 N=normalize(vN);
  float light=getShadowMask()*vOpen;
  vec4 broad=texture2D(uNoise,p*vec2(.051,.025));
  vec4 patches=texture2D(uNoise,p*.191);
  vec4 grit=texture2D(uNoise,p*.62);
  vec4 grains=texture2D(uNoise,p*2.1);
  // Macro drainage, tyre-polished strips, and a fine aggregate broken
  // by tar repairs. Edge markings use derivative-aware coverage.
  vec4 mineral=texture2D(uStone,p*vec2(.134,.102)+.026*patches.ra);
  float aggregate=(grit.g-.5)*.68+(grains.g-.5)*.55+(mineral.b-.47)*.49;
  float streaks=texture2D(uNoise,p*vec2(.79,.032)).r;
  float track=abs(abs(x-2.53)-.875);
  float rubber=1.-smoothstep(.073,.46,track+.27*(streaks-.5));
  float wear=patches.r*.38+broad.r*.62;
  float wet=smoothstep(.28,.59,wear+(.5-rubber)*.084+(grit.a-.5)*.18);
  float pool=smoothstep(.489,.584,wear+.08*(grit.r-.5)+.026*aggregate-.034*rubber);
  float pebbles=0.;
  float meniscus=0.;
  float cleared=0.;
  vec2 ripple=vec2(0.);
  if(uUltra){
    // Scales in metres: a coarser mineral grain survives the grazing view
    // of the road, finer specks disappear smoothly in the distance.
    vec4 chip=texture2D(uNoise,p*vec2(.233,.168));
    vec4 dust=texture2D(uNoise,p*vec2(.435,.327));
    pebbles=(chip.g-.5)*.53+(dust.b-.5)*.38+(chip.b-.5)*.32;
    float groove=texture2D(uNoise,vec2(p.x*.29,p.y*.018)).g;
    rubber=clamp(rubber*(.91+.43*(groove-.5)),0.,1.);
    float fill=wear+.027*pebbles+.031*(grit.a-.5)-.063*rubber+.02*(groove-.5);
    pool=smoothstep(.488,.531,fill);
    meniscus=exp(-abs(fill-.502)*185.)*(1.-smoothstep(8.,27.,d));
    vec2 behind=uBoard.xy-p;
    if(uTrailLength>1 && behind.y>-.7 && behind.y<3.5 && abs(behind.x)<2.6){
      // Two wet paths in lane coordinates from actual rear wheel contacts.
      // This samples only the patch of pavement immediately under the lens.
      float nearest=1.;
      for(int i=1;i<8;i++){
        if(i>=uTrailLength) break;
        vec4 a=uTrail[i-1],b=uTrail[i];
        nearest=min(nearest,min(distanceToTrack(p,a.xy,b.xy),distanceToTrack(p,a.zw,b.zw)));
      }
      float fade=(1.-smoothstep(1.,3.2,behind.y))*(.32*wet+.68*pool);
      float width=.031+.006*grit.a;
      cleared=(1.-smoothstep(.012,width+.012,nearest))*fade;
      meniscus+=.64*fade*(1.-smoothstep(.0,.013,abs(nearest-width)));
      pool*=1.-cleared*.7;
    }
    if(pool>.01 && d<23.){
      // Occasional drops from the trees disturb the still wet patches.
      vec2 cell=floor(p*.82);
      vec3 seed=textureLod(uNoise,(cell+.5)/512.,0.).rgb;
      vec2 delta=fract(p*.82)-.22-.56*seed.gb;
      float age=fract(uTime*.42+seed.b*17.);
      float radius=length(delta);
      float front=radius-age*.53;
      float strength=exp(-abs(front)*38.)*smoothstep(.0,.08,age)*(1.-smoothstep(.19,.4,age));
      ripple=delta/(radius+.001)*sin(205.*front)*strength*.013*pool;
    }
  }
  float shoulder=smoothstep(5.36,6.09,x+grit.r*.214);
  float crack=(1.-smoothstep(.01,.32,mineral.a))*smoothstep(.43,.66,broad.a);
  vec3 col=mix(vec3(.171,.184,.209),vec3(.269,.274,.293),broad.a);
  col+=.094*(streaks-.5)+aggregate*.384+(grit.r-.5)*.139+(patches.a-.5)*.15;
  col-=.029*rubber+.058*wet;
  if(uUltra) {
    col+=pebbles*.255*(1.-.74*pool)-.015*wet-.024*rubber;
    col-=.022*smoothstep(.29,.56,pool);
    float tar=abs(abs(p.x)-3.43-.026*sin(p.y*.8)-.156*(broad.r-.5)-.054*(grit.r-.5));
    col*=1.-.22*line(tar,.017,.01+min(.08,fwidth(p.x)))*smoothstep(.24,.69,patches.a);
  }
  float seam=abs(mod(p.y+patches.r*.28+grit.r*.093,19.)-9.5);
  float seamWidth=.009+min(.03,fwidth(seam));
  col*=1.-.32*line(seam,.014,seamWidth)-.36*crack;
  col=mix(col,vec3(.272,.235,.204)+.361*aggregate+.211*(grit.r-.5),shoulder);
  float blur=clamp(fwidth(p.x)*.62,.002,.25);
  float broken=(grit.a-.5)*.021+aggregate*.021;
  #ifdef SAKURA
    float yellow=line(x+broken,.085,blur);
  #else
    float yellow=line(abs(x-.112)+broken,.061,blur);
  #endif
  float white=line(abs(x-4.82)+broken,.09,blur);
  float chip=smoothstep(.56,.82,grit.r+.19*aggregate+.21*crack);
  float paint=max(yellow,white)*clamp(.705+.25*patches.r+.2*aggregate-.37*chip,0.,1.);
  if(uUltra)paint*=clamp(.94+.33*pebbles-.13*crack,0.,1.);
  col=mix(col,mix(vec3(.974,.635,.116),vec3(.888,.862,.83),white),paint);
  // A clear coat over rough, porous asphalt. Mip level follows surface
  // roughness so a lamp streak and a puddle reflect at different widths.
  vec2 uv=vReflection.xy/vReflection.w*.5+.5;
  vec2 distortion=vec2(grit.r+patches.a-1.,patches.r+grit.a-1.)*.022;
  distortion+=(grit.gb-.5)*vec2(.032,.084)+(mineral.rg-.5)*vec2(.012,.026);
  distortion*=mix(1.,.16,pool);
  if(uUltra)distortion=distortion*(1.-.46*pool)+ripple+vec2(pebbles*.006,pebbles*.011)*(1.-pool);
  uv+=distortion;
  vec3 R=reflect(ray,N);
  float along=length(normalize(R.xz)-normalize(uSun.xz));
  float facing=clamp(dot(-ray,N),0.,1.);
  float fresnel=.041+.959*pow(1.-facing,4.);
  float cover=wet*.38+pool*.62;
  vec3 sky=reflectedCoast(R,uSun,.78-.59*cover);
  vec3 reflected=sky;
  if(uPlanar>.5){
    float mip=mix(2.97,.42,cover)+.46*abs(aggregate);
    if(uUltra)mip=mix(3.61,.23,cover)+.72*abs(pebbles);
    vec2 st=clamp(uv,vec2(.002),vec2(.998));
    vec3 mirror=sRGBTransferOETF(textureLod(uMirror,st,mip)).rgb;
    float horizon=1.-smoothstep(47.,102.,d);
    reflected=mix(sky,mirror,horizon);
  }
  float shine=(.052+.826*fresnel)*(.31+.45*wet+.49*pool)+.104*cover;
  if(uUltra)shine+=.137*pool+.08*meniscus-.051*rubber+.18*pebbles-.09*cleared;
  shine=clamp(shine+.18*aggregate,.016,.865)*(1.-.38*paint)*(1.-.79*shoulder);
  col*=mix(vec3(.54,.618,.761),vec3(1.,.973,.914),light);
  col=mix(col,reflected,shine);
  // Long, broken sunset streak. Broad specular response on damp stone
  // narrows toward the still water in the deepest patches.
  float glint=exp(-pow(along*(6.+pool*12.),2.));
  float incidence=clamp(1.-2.55*abs(R.y-uSun.y),0.,1.);
  float scatter=glint*(.121+.36*wet+.625*aggregate+.144*streaks)*(.28+.76*incidence);
  col+=vec3(1.,.586,.245)*max(0.,scatter)*light*(1.-shoulder*.7);
  if(uUltra){
    float flecks=max(0.,pebbles+.03)*(.21+.36*wet);
    col+=vec3(1.,.75,.44)*light*(glint*flecks+.097*meniscus)*(.32+.68*incidence);
  }
  col+=vec3(.359,.159,.067)*light*(.155+fresnel)*(.19+wear)*exp(-along*4.);
  col*=.925+.075*light;
  #ifdef SAKURA
    // A windrow of fallen petals collects outside each white line. Vary
    // the coverage with drainage and resolve the individual petals up close.
    float drift=smoothstep(4.72,5.97,x+(broad.r-.5)*.79+(patches.r-.5)*.54);
    vec2 grid=mat2(.92,.392,-.392,.92)*(p*vec2(8.4,9.7))+1.45*patches.ra;
    vec3 seed=textureLod(uNoise,(floor(grid)+.5)/512.,0.).rgb;
    vec2 delta=fract(grid)-.5+(seed.gb-.5)*.67;
    float angle=fract(dot(seed,vec3(2.81,1.35,3.51)))*6.283;
    vec2 local=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*delta;
    float shape=length(local*vec2(1.29,.82))+.28*max(.0,.108-abs(local.x));
    float radius=.13+.19*fract(seed.b*4.34+seed.g);
    float petals=1.-smoothstep(radius-.047,radius+.055,shape);
    float detail=1.-smoothstep(.36,1.9,length(fwidth(grid)));
    float clusters=smoothstep(.18,.73,drift+.48*seed.r+.82*(patches.a-.5));
    float coverage=mix(.17,petals,detail)*clusters*smoothstep(4.22,5.21,x);
    vec3 bloom=mix(vec3(.87,.378,.556),vec3(1.,.904,.93),seed.g);
    col=mix(col,bloom*(.74+.24*light),min(.92,coverage+.33*drift*patches.a*clusters));
  #else
    // Sodium fixtures repeat every 160 m on the inner shoulder.
    float lamp=mod(p.y-31.+80.,160.)-80.;
    float across=p.x+3.27;
    col+=vec3(.163,.085,.029)*exp(-.052*(across*across+lamp*lamp))*(1.-.38*light);
    col+=vec3(.44,.24,.09)*exp(-across*across*2.5-lamp*lamp*.029)*cover;
  #endif
  float fog=1.-exp(-max(0.,d-15.)*.0054);
  col=mix(col,scatterColor(ray,uSun),fog);
  vec2 contact=(p-uBoard.xy)*vec2(3.2,1.42);
  col*=1.-exp(-dot(contact,contact))*uBoard.z*.69;
  if(abs(p.y-uBoard.y)<1.05) {
    for(int i=0;i<4;i++){
      vec2 wheel=(p-uWheels[i].xy)*vec2(16.,13.);
      col*=1.-uWheels[i].z*(.8*exp(-dot(wheel,wheel))+.13*exp(-dot(wheel,wheel)*.18));
    }
  }
  for(int i=0;i<5;i++){
    if(i>=uCount) break;
    vec2 peer=(p-uRivals[i].xy)*vec2(3.,1.48);
    col*=1.-exp(-dot(peer,peer))*uRivals[i].z*.68;
  }
  for(int i=0;i<2;i++) {
    vec4 c=uTraffic[i];
    vec2 rel=p-c.xy;
    if(c.w>0. && abs(rel.y)<23.) {
      vec2 under=abs(rel)*vec2(.88,.422);
      col*=1.-.74*c.w*(1.-smoothstep(.63,1.44,max(under.x,under.y)));
      float back= -rel.y-2.2;
      float head=step(.0,c.z);
      vec3 tint=mix(vec3(.98,.044,.008),vec3(.97,.72,.42),head);
      float gleam=(1.-smoothstep(.09,.43+.1*head,abs(abs(rel.x)-.64)+aggregate*.3));
      gleam*=exp(-abs(back-.47)*mix(.43,.22,head));
      float bounce=exp(-abs(back-1.4)*.41-rel.x*rel.x*.51);
      col+=tint*c.w*(gleam*(.16+wet*.31+aggregate*.52) + bounce*(.12+.14*head));
    }
  }
  ${outputGLSL}
}`

export function pavement(scene, noise, contacts, stone, visibility, time, course) {
  const { road, length } = course
  const target = new T.WebGLRenderTarget(512, 256, { depthBuffer: true })
  target.texture.colorSpace = T.SRGBColorSpace
  target.texture.generateMipmaps = true
  target.texture.minFilter = T.LinearMipmapLinearFilter
  const mirror = new T.PerspectiveCamera()
  const matrix = new T.Matrix4()
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.lights),
    uNoise: { value: noise },
    uStone: { value: stone },
    uSky: skyMap,
    uTraffic: { value: contacts },
    uSun: { value: sun },
    uMirror: { value: target.texture },
    uReflection: { value: matrix },
    uPlanar: { value: 1 },
    uBoard: { value: vec() },
    uWheels: { value: [] },
    uTrail: { value: Array.from({ length: 8 }, () => new T.Vector4()) },
    uTrailLength: { value: 0 },
    uRivals: { value: Array.from({ length: 5 }, () => vec()) },
    uCount: { value: 0 },
    uTime: time,
    uUltra: { value: false },
  }
  const defines = course === sakura ? { SAKURA: 1 } : {}
  const mat = new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, lights: true, defines })
  const vertices = [],
    openness = [],
    uv = [],
    indices = []
  for (let s = -60; s <= length + 260; s += 1) {
    for (const x of [-6.18, -4.82, 0, 4.82, 6.18]) {
      const p = road(s, x)
      vertices.push(p.x, p.y, p.z)
      openness.push(visibility.measure(p, s))
      uv.push(x, s)
      const v = vertices.length / 3 - 1
      if (v > 4 && x !== -6.18) indices.push(v - 6, v - 5, v, v, v - 1, v - 6)
    }
  }
  const surface = geometry(vertices, indices, uv)
  surface.setAttribute('openness', new T.Float32BufferAttribute(openness, 1))
  const mesh = add(scene, surface, mat)
  mesh.receiveShadow = true
  mesh.renderOrder = -200
  const forward = vec(),
    normal = vec(),
    aim = vec(),
    base = vec()
  const plane = new T.Plane(),
    clip = new T.Vector4(),
    q = new T.Vector4()
  const up = vec(0, 1, 0)
  let lastWheel = -Infinity
  function trace(r, wheels, active) {
    const path = uniforms.uTrail.value
    const len = uniforms.uTrailLength
    if (!active || !uniforms.uUltra.value || r.height > 0 || r.ramp > 0) {
      len.value = 0
      return
    }
    if (r.s - lastWheel > 3 || r.s < lastWheel) len.value = 0
    // Keep the moving head separate from the samples fixed on the road.
    path[0].set(wheels[1].x, wheels[1].y, wheels[3].x, wheels[3].y)
    if (len.value === 0 || r.s - lastWheel >= 0.45) {
      for (let i = Math.min(len.value, path.length - 1); i > 1; i--) path[i].copy(path[i - 1])
      path[1].copy(path[0])
      len.value = Math.min(path.length, Math.max(2, len.value + 1))
      lastWheel = r.s
    }
  }
  return {
    resize(w, h, ultra) {
      uniforms.uUltra.value = ultra
      uniforms.uPlanar.value = Number(w > 0)
      if (w > 0) {
        target.setSize(w, h)
        // The road samples the lower part of the mirror. Keep a guard band
        // above the horizon for banking, choppy water and roughness mips.
        target.scissor.set(0, 0, w, Math.ceil(h * 0.74))
        target.scissorTest = true
      } else if (target.width > 1) target.setSize(1, 1)
    },
    reflect(renderer, scene, camera, r, wheels, others, active) {
      const s = r.s
      // Four quads per metre. Only submit the visible stretch of highway.
      const first = Math.max(0, Math.floor(s) + 48)
      surface.setDrawRange(first * 24, Math.min(surface.index.count - first * 24, 470 * 24))
      uniforms.uBoard.value.set(r.x, s, Math.max(0, 1 - r.height - r.ramp))
      uniforms.uWheels.value = wheels
      trace(r, wheels, active)
      let count = 0
      for (const { r: peer } of others) {
        if (peer.finish || peer.s < s - 3 || peer.s > s + 55) continue
        uniforms.uRivals.value[count++].set(peer.x, peer.s, Math.max(0, 1 - peer.height - peer.ramp))
      }
      uniforms.uCount.value = count
      if (!uniforms.uPlanar.value) return
      const p = road(s)
      base.copy(p)
      forward.copy(position(road(s + 1))).sub(base)
      normal
        .copy(position(road(s, 1)))
        .sub(base)
        .cross(forward)
        .normalize()
      mirror.position.copy(camera.position).sub(base).reflect(normal).add(base)
      aim.copy(camera.getWorldDirection(aim)).reflect(normal).add(mirror.position)
      mirror.up.copy(up).applyQuaternion(camera.quaternion).reflect(normal)
      mirror.lookAt(aim)
      mirror.projectionMatrix.copy(camera.projectionMatrix)
      mirror.updateMatrixWorld()
      matrix.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
      // Oblique near plane keeps the underside of the cliff out of the puddles.
      plane.setFromNormalAndCoplanarPoint(normal, base).applyMatrix4(mirror.matrixWorldInverse)
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
      const e = mirror.projectionMatrix.elements
      q.set((Math.sign(clip.x) + e[8]) / e[0], (Math.sign(clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])
      clip.multiplyScalar(2 / clip.dot(q))
      e[2] = clip.x
      e[6] = clip.y
      e[10] = clip.z + 1
      e[14] = clip.w
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
      mesh.visible = false
      renderer.setRenderTarget(target)
      renderer.render(scene, mirror)
      renderer.setRenderTarget(null)
      renderer.shadowMap.autoUpdate = false
      mesh.visible = true
    },
  }
}
