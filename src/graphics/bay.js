import * as T from 'three'
import { geometry, vec, add, sun, outputGLSL } from './math.js'
import { haze } from './lighting.js'
import { rng, clamp } from '../course.js'

// Follow the eastern shoreline. Sharing the same height function anchors the
// coastal buildings to the actual terrain instead of the water plane.
export function shore(s, t) {
  const u = s * 0.003
  const wave =
    Math.sin(2 * u) * 0.43 + Math.cos(5.2 * u) * 0.24 + Math.sin(12.7 * u) * 0.147 + Math.sin(33 * u) * 0.057
  const rise = 93 + wave * 96 + 46 * Math.cos(1.24 * u)
  const beach = 1098 + 247 * Math.cos(1.62 * u) + 111 * Math.sin(3.65 * u) + wave * 46
  const x = beach + t * 746
  // A low bench for the towns leads into a forested coastal range.
  const a = u + 0.066 * Math.sin(7 * u + 0.5) * t
  const hills =
    24 * Math.sin(4.5 * a) +
    21 * Math.sin(8.4 * a + 0.95) +
    14 * Math.sin(18 * u + 3.7 * t) +
    8 * Math.cos(27 * u - t)
  const crease = Math.abs(Math.sin(33 * u + 1.07 * Math.cos(9 * u) - t)) * 10 + Math.sin(72 * u + t) * 3
  // Spurs reach right down to the bench. Break up the silhouette with
  // smaller gullies while keeping the town elevation and waterline stable.
  const spur = u * 21.63 + Math.sin(8.7 * u + t * 1.86) * 2.18 - t * 4.1
  const ravines =
    8 * Math.sin(spur) +
    6 * Math.cos(spur * 2.31) +
    4 * Math.sin(113.3 * u + 6 * t) +
    2.1 * Math.cos(u * 193.84 + t * 6.92)
  const profile = Math.sin(Math.PI * 0.574 * t) ** 2
  const y =
    -315 +
    Math.min(t, 0.32) * 101 +
    (rise + hills + crease + ravines * clamp((t - 0.431) * 3, 0, 1)) * profile * Math.min(1, t * 1.4) -
    Math.max(0, t - 1.1) * 317
  return vec(x, y, -s)
}

function settlementMaterial(lights = false) {
  return new T.ShaderMaterial({
    uniforms: { uSun: { value: sun } },
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
      varying vec3 vColor;
      varying vec3 ray;
      void main(){
        vColor=color;
        ray=position-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        gl_PointSize=clamp(1810./length(ray),1.08,2.05);
      }`,
    fragmentShader: `
      varying vec3 vColor;
      varying vec3 ray;
      uniform vec3 uSun;
      ${haze}
      void main(){
        float d=length(ray);
        float h=length(normalize(ray)-uSun);
        vec3 haze=scatterColor(normalize(ray),uSun);
        vec3 surface=vColor;
        vec3 point=ray+cameraPosition;
        if(point.x>675. && abs(point.z+2676.-.108*point.x)>18. && vColor.b<.72 && vColor.r<.94) {
          vec2 tile=vec2((point.x+point.z)/3.6,point.y/3.4);
          float rand=fract(sin(dot(floor(tile),vec2(12.99,78.23)))*43758.54);
          float area=smoothstep(.58,1.67,length(fwidth(tile)));
          vec2 lit=smoothstep(.22,.44,fract(tile));
          float window=lit.x*lit.y;
          surface*=1.-.36*mix(window,.46,area);
          vec3 lamp=vec3(.86,.622,.358);
          surface+=lamp*mix(window*step(.835,rand),.068,area);
          surface+=vec3(.17,.078,.017)*exp(-abs(point.y+295.)*.126);
        }
        vec3 col=mix(surface,haze,1.-exp(-d*${lights ? '.00027' : '.00053'}));
        col+=vec3(.32,.187,.072)*exp(-h*6.);
        ${outputGLSL}
      }`,
  })
}

export function bay(scene, lake = false) {
  // A compact shoreline survey for the water shader. Each texel covers
  // four metres of coastline. RG stores the waterline and ridge height,
  // BA stores the local distribution of lit windows and their elevation.
  const strip = new Uint8Array(2048 * 4)
  for (let i = 0; i < 2048; i++) {
    const s = i * 4 - 2048
    strip[4 * i] = Math.round(((shore(s, 0.149).x - 800) * 255) / 840)
    strip[4 * i + 1] = Math.round(clamp((shore(s, 0.855).y + 300) / 272, 0, 1) * 255)
  }
  const survey = new T.DataTexture(strip, 2048, 1)
  survey.minFilter = survey.magFilter = T.LinearFilter
  survey.needsUpdate = true
  if (lake) return survey
  const rand = rng(7561),
    verts = [],
    idx = [],
    colors = [],
    dots = [],
    bulbs = []
  function point(p, c) {
    dots.push(p.x, p.y, p.z)
    bulbs.push(...c)
  }
  // Structural members share a single static vertex buffer.
  function beam(a, b, w, d, c) {
    const v = verts.length / 3
    const axis = vec().subVectors(b, a).normalize()
    const side = vec(-axis.z, 0, axis.x)
    if (side.lengthSq() < 0.01) side.set(0, 0, 1)
    side.normalize().multiplyScalar(w * 0.5)
    const n = vec()
      .crossVectors(axis, side)
      .normalize()
      .multiplyScalar(d * 0.5)
    for (const p of [a, b]) {
      for (const [u, t] of [
        [1, 1],
        [-1, 1],
        [-1, -1],
        [1, -1],
      ]) {
        const corner = p.clone().addScaledVector(side, u).addScaledVector(n, t)
        verts.push(corner.x, corner.y, corner.z)
        const light = 0.82 + t * 0.12 + u * 0.09
        colors.push(c[0] * light, c[1] * light, c[2] * light)
      }
    }
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      idx.push(v + i, v + j, v + j + 4, v + j + 4, v + i + 4, v + i)
    }
    idx.push(v + 4, v + 5, v + 6, v + 4, v + 6, v + 7)
  }
  const steel = [0.247, 0.208, 0.212],
    concrete = [0.29, 0.281, 0.302],
    bulb = [1, 0.65, 0.26]
  const at = (x, y, z = 0) => vec(x, y - 247, -2676 + z + 0.108 * x)
  const spans = [184, 508, 1048, 1630]
  // Carry the approach into the cliff below the road at the finish.
  beam(at(70, -3), at(1650, -3), 19, 6, steel)
  for (const x of [112, 166]) beam(at(x, -65), at(x, -3), 11, 8, concrete)
  for (const x of [508, 1048]) {
    beam(at(x, -64), at(x, -10), 36, 24, concrete)
    for (const dz of [-10, 10]) {
      beam(at(x, -17, dz), at(x, 103, dz), 6, 8, steel)
      point(at(x, 104, dz), [1, 0.111, 0.044])
    }
    for (const h of [-6, 36, 69, 92]) beam(at(x, h, -13), at(x, h, 13), 6, 5, steel)
  }
  for (let i = 0; i < 3; i++) {
    const left = spans[i],
      right = spans[i + 1]
    const cable = (f) =>
      i === 0 ? 8 + 89 * f * f : i === 1 ? 11 + 86 * (2 * f - 1) ** 2 : 6 + 91 * (1 - f) ** 2
    const segments = i === 1 ? 36 : 24
    for (let j = 0; j < segments; j++) {
      const t = j / segments,
        u = (j + 1) / segments
      const x = left + (right - left) * t,
        x2 = left + (right - left) * u
      beam(at(x, cable(t)), at(x2, cable(u)), 1.9, 1.95, steel)
      beam(at(x, 0), at(x, cable(t)), 0.68, 0.68, steel)
      if (i !== 1 && j % 5 === 0) beam(at(x, -65), at(x, -3), 11, 8, concrete)
      if (j % 2 === 0) point(at(x, 1, 7), bulb)
    }
  }
  for (const center of [805, 1885, 2640, 3450]) {
    for (let i = 0; i < 188; i++) {
      const s = center + (rand() - 0.5) * 537
      const t = 0.132 + 0.29 * rand()
      const p = shore(s, t)
      const height = 5 + rand() ** 3 * 39
      if (p.y < -297 || p.y > -233) continue
      const tone = 0.32 + 0.34 * rand()
      const top = p.clone().add(vec(0, height))
      const sample = Math.round((s + 2048) * 0.25)
      for (let k = -3; k <= 3; k++) {
        const at = (sample + k) * 4
        strip[at + 2] = Math.max(strip[at + 2], (1 - Math.abs(k) / 4) * tone * 370)
        strip[at + 3] = Math.max(strip[at + 3], clamp((top.y + 300) * 2.22, 0, 255))
      }
      beam(p.clone().add(vec(0, -19)), top, 9 + rand() * 12, 9 + rand() * 12, [
        tone,
        tone * 0.83,
        tone * 0.76,
      ])
      if (i % 3 === 0) point(top.add(vec(0, 1)), bulb)
    }
  }
  const bay = add(scene, geometry(verts, idx, null, colors), settlementMaterial())
  bay.layers.set(1)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(dots, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(bulbs, 3))
  const lights = new T.Points(g, settlementMaterial(true))
  lights.layers.set(1)
  scene.add(lights)
  return survey
}
