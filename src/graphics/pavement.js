import * as T from 'three'
import { environment, skyMap, haze } from './lighting.js'
import { road, LENGTH } from '../course.js'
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
uniform vec4 uTraffic[2];
varying vec3 vPos;
varying vec2 vRoad;
varying vec3 vN;
varying float vOpen;
varying vec4 vReflection;
float line(float d,float w,float blur){
  return 1.-smoothstep(w-blur,w+blur,d);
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
  float shoulder=smoothstep(5.36,6.09,x+grit.r*.214);
  float crack=(1.-smoothstep(.01,.32,mineral.a))*smoothstep(.43,.66,broad.a);
  vec3 col=mix(vec3(.171,.184,.209),vec3(.269,.274,.293),broad.a);
  col+=.094*(streaks-.5)+aggregate*.384+(grit.r-.5)*.139+(patches.a-.5)*.15;
  col-=.029*rubber+.058*wet;
  float seam=abs(mod(p.y+patches.r*.28+grit.r*.093,19.)-9.5);
  float seamWidth=.009+min(.03,fwidth(seam));
  col*=1.-.32*line(seam,.014,seamWidth)-.36*crack;
  col=mix(col,vec3(.272,.235,.204)+.361*aggregate+.211*(grit.r-.5),shoulder);
  float blur=clamp(fwidth(p.x)*.62,.002,.25);
  float broken=(grit.a-.5)*.021+aggregate*.021;
  float yellow=line(abs(x-.112)+broken,.061,blur);
  float white=line(abs(x-4.82)+broken,.09,blur);
  float chip=smoothstep(.56,.82,grit.r+.19*aggregate+.21*crack);
  float paint=max(yellow,white)*clamp(.705+.25*patches.r+.2*aggregate-.37*chip,0.,1.);
  col=mix(col,mix(vec3(.974,.635,.116),vec3(.888,.862,.83),white),paint);
  // A clear coat over rough, porous asphalt. Mip level follows surface
  // roughness so a lamp streak and a puddle reflect at different widths.
  vec2 uv=vReflection.xy/vReflection.w*.5+.5;
  vec2 distortion=vec2(grit.r+patches.a-1.,patches.r+grit.a-1.)*.022;
  distortion+=(grit.gb-.5)*vec2(.032,.084)+(mineral.rg-.5)*vec2(.012,.026);
  distortion*=mix(1.,.16,pool);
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
    vec2 st=clamp(uv,vec2(.002),vec2(.998));
    vec3 mirror=sRGBTransferOETF(textureLod(uMirror,st,mip)).rgb;
    float horizon=1.-smoothstep(47.,102.,d);
    reflected=mix(sky,mirror,horizon);
  }
  float shine=(.052+.826*fresnel)*(.31+.45*wet+.49*pool)+.104*cover;
  shine=clamp(shine+.18*aggregate,.016,.865)*(1.-.38*paint)*(1.-.79*shoulder);
  col*=mix(vec3(.54,.618,.761),vec3(1.,.973,.914),light);
  col=mix(col,reflected,shine);
  // Long, broken sunset streak. Broad specular response on damp stone
  // narrows toward the still water in the deepest patches.
  float glint=exp(-pow(along*(6.+pool*12.),2.));
  float incidence=clamp(1.-2.55*abs(R.y-uSun.y),0.,1.);
  float scatter=glint*(.121+.36*wet+.625*aggregate+.144*streaks)*(.28+.76*incidence);
  col+=vec3(1.,.586,.245)*max(0.,scatter)*light*(1.-shoulder*.7);
  col+=vec3(.359,.159,.067)*light*(.155+fresnel)*(.19+wear)*exp(-along*4.);
  col*=.925+.075*light;
  // Sodium fixtures repeat every 160 m on the inner shoulder.
  float lamp=mod(p.y-31.+80.,160.)-80.;
  float across=p.x+3.27;
  col+=vec3(.163,.085,.029)*exp(-.052*(across*across+lamp*lamp))*(1.-.38*light);
  col+=vec3(.44,.24,.09)*exp(-across*across*2.5-lamp*lamp*.029)*cover;
  float fog=1.-exp(-max(0.,d-15.)*.0054);
  col=mix(col,scatterColor(ray,uSun),fog);
  vec2 contact=(p-uBoard.xy)*vec2(3.2,1.42);
  col*=1.-exp(-dot(contact,contact))*uBoard.z*.69;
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

export function pavement(scene, noise, contacts, stone, visibility) {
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
  }
  const mat = new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, lights: true })
  const vertices = [],
    openness = [],
    uv = [],
    indices = []
  for (let s = -60; s <= LENGTH + 260; s += 1) {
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
  return {
    resize(w, h) {
      uniforms.uPlanar.value = Number(w > 0)
      if (w > 0) {
        target.setSize(w, h)
        // The road samples the lower part of the mirror. Keep a guard band
        // above the horizon for banking, choppy water and roughness mips.
        target.scissor.set(0, 0, w, Math.ceil(h * 0.74))
        target.scissorTest = true
      } else if (target.width > 1) target.setSize(1, 1)
    },
    reflect(renderer, camera, r) {
      const s = r.s
      // Four quads per metre. Only submit the visible stretch of highway.
      const first = Math.max(0, Math.floor(s) + 48)
      surface.setDrawRange(first * 24, Math.min(surface.index.count - first * 24, 470 * 24))
      uniforms.uBoard.value.set(r.x, s, Math.max(0, 1 - r.height - r.ramp))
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
