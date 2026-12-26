import * as T from 'three'
import { rng } from '../course.js'
import { basic, paint } from './math.js'
import { barkMaterial, blossoms, cherry } from './cherry.js'
import { lantern, torii } from './shrine.js'

// Leave long views across the lake between groves of cherry trees.
const gates = [
  30, 58, 209, 314, 477, 551, 709, 887, 994, 1098, 1120, 1142, 1314, 1525, 1723, 1875, 2020, 2158, 2180, 2202,
  2400, 2500, 2610, 2700, 2783,
]

// Precompute the transforms once. Upload just the small moving window of
// visible instances and only when a tree or fixture enters or leaves it.
function instances(scene, geometry, material, placements, range, shadow = false) {
  const mesh = new T.InstancedMesh(geometry, material, placements.length)
  mesh.frustumCulled = false
  mesh.castShadow = shadow
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(mesh)
  let first = -1,
    end = -1,
    nearby = 0,
    mirrored = 0
  // The shadow camera covers just the closest stretch. The road shader
  // fades its mirror out at 102 m. Draw prefixes of the same sorted buffer.
  mesh.onBeforeShadow = () => {
    mesh.count = nearby
  }
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    mesh.count = camera.layers.isEnabled(1) ? end - first : mirrored
  }
  mesh.onAfterShadow = mesh.onAfterRender = () => {
    mesh.count = end - first
  }
  return (s, quality) => {
    const reach = quality === 'low' ? range * 0.63 : quality === 'ultra' ? range * 1.28 : range
    let i = 0
    while (i < placements.length && placements[i].s < s - 15) i++
    let j = i
    while (j < placements.length && placements[j].s < s + 29) j++
    nearby = j - i
    while (j < placements.length && placements[j].s < s + 112) j++
    mirrored = j - i
    while (j < placements.length && placements[j].s < s + reach) j++
    if (first === i && end === j) return
    first = i
    end = j
    mesh.count = j - i
    mesh.visible = j > i
    for (let k = i; k < j; k++) mesh.setMatrixAt(k - i, placements[k].matrix)
    mesh.instanceMatrix.clearUpdateRanges()
    mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
    mesh.instanceMatrix.needsUpdate = true
  }
}

// Petals live at fixed points along the road, independent of camera and
// speed. Wind and gravity are evaluated on the GPU, including while waiting.
function showers(scene, { road, length }, time) {
  const rand = rng(7037)
  const material = new T.ShaderMaterial({
    uniforms: { uTime: time },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec3 origin,seed;
      attribute vec2 across;
      varying vec2 shape;
      varying vec4 tint;
      uniform float uTime;
      void main(){
        float period=5.2+seed.y*4.1;
        float life=fract(uTime/period+seed.x);
        float phase=6.283*seed.z;
        float gust=uTime*(1.24+seed.y)+phase;
        float drift=.63*sin(gust)+.33*cos(2.37*gust)-.7*life;
        vec3 p=origin;
        p.xz+=drift*across+vec2(.37,-.48)*sin(phase+life*5.2);
        p.y+=(1.-life)*(5.1+2.3*seed.z)+.055*sin(gust*3.);
        vec4 eye=viewMatrix*vec4(p,1.);
        float angle=phase+uTime*(1.18+seed.y*2.);
        float size=(.074+.087*seed.z);
        vec2 petal=position.xy*vec2(.47+.41*abs(cos(gust*2.)),1.);
        eye.xy+=mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*petal*size;
        gl_Position=projectionMatrix*eye;
        shape=position.xy*2.;
        float fade=smoothstep(.0,.08,life)*(1.-smoothstep(.91,1.,life));
        fade*=smoothstep(.78,2.42,-eye.z)*(1.-smoothstep(24.,54.,-eye.z));
        tint=vec4(mix(vec3(1.,.19,.4),vec3(1.,.866,.89),seed.y),fade);
      }`,
    fragmentShader: `
      varying vec2 shape;
      varying vec4 tint;
      void main(){
        vec2 p=shape;
        p.x*=1.18-.32*p.y;
        p.y+=max(0.,.23-abs(p.x)*1.36)*smoothstep(.21,.74,p.y);
        float edge=1.-smoothstep(.76,1.,length(p));
        gl_FragColor=vec4(tint.rgb,tint.a*edge);
        #include <colorspace_fragment>
      }`,
  })
  const cells = []
  const quad = new T.PlaneGeometry(1, 1)
  for (let s = -40; s < length + 80; s += 40) {
    const g = new T.InstancedBufferGeometry()
    g.setAttribute('position', quad.attributes.position)
    g.setIndex(quad.index)
    const origins = [],
      directions = [],
      seeds = []
    for (let i = 0; i < 720; i++) {
      const side = i % 2 ? 1 : -1
      const p = road(s + rand() * 40, side * (4.92 + rand() * 2.57), 0.04)
      origins.push(p.x, p.y, p.z)
      directions.push(side * Math.cos(p.heading), side * Math.sin(p.heading))
      seeds.push(rand(), rand(), rand())
    }
    g.setAttribute('origin', new T.InstancedBufferAttribute(new Float32Array(origins), 3))
    g.setAttribute('across', new T.InstancedBufferAttribute(new Float32Array(directions), 2))
    g.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(seeds), 3))
    const mesh = new T.Mesh(g, material)
    mesh.frustumCulled = false
    mesh.layers.set(1)
    scene.add(mesh)
    cells.push({ s, mesh })
  }
  return (s, q) => {
    for (const cell of cells) {
      cell.mesh.visible = cell.s > s - 48 && cell.s < s + 56
      cell.mesh.geometry.instanceCount = q === 'low' ? 320 : q === 'ultra' ? 720 : 520
    }
  }
}

export function shrineLayout({ road, length, ramps }) {
  const rand = rng(491242)
  function placement(s, x, y = 0, angle = 0, size = 1, height = 1) {
    const p = road(s, x, y)
    const m = new T.Matrix4().makeRotationY(angle - p.heading)
    m.scale(new T.Vector3(size, height, size))
    m.setPosition(p.x, p.y, p.z)
    return { s, matrix: m }
  }
  const lamps = []
  const grove = Array.from({ length: 4 }, (_, i) => ({ seed: 235 + i * 713, trees: [] }))
  const nearGate = (s, radius) => gates.some((d) => Math.abs(s - d) < radius)
  const nearJump = (s) => ramps.some(([end]) => s > end - 9 && s < end + 70)
  // Raise the ropes and paper streamers on gates above ramp landings.
  const portals = gates.map((s) => placement(s, 0, 0, 0, 1, nearJump(s) ? 1.18 : 1))
  for (let s = 12; s < length; s += 20) {
    if (nearGate(s, 2)) continue
    for (const side of [-1, 1]) lamps.push(placement(s, side * 6.41, -0.14))
  }
  for (let s = 7; s < length + 100; s += 9) {
    for (const side of [-1, 1]) {
      const k = s + rand() * 3
      const outlook = Math.sin(0.018 * k) + 0.49 * Math.cos(0.037 * k)
      if (
        (k > 12 && k < 33) ||
        nearGate(k, 4.4) ||
        (side > 0 && outlook < -0.36) ||
        (s > 38 && rand() < 0.14)
      )
        continue
      const size = 0.83 + rand() * 0.41
      const x = side * (6.94 + rand() * 0.64)
      // Give jumps a high canopy so limbs stay clear of airborne riders.
      const height = Math.max(size, nearJump(k) ? 1.57 : 1.03)
      const { trees } = grove[Math.floor(rand() * grove.length)]
      trees.push(placement(k, x, side > 0 ? -1.25 : -0.56, rand() * 6.28, size, height))
    }
  }
  return { portals, lamps, grove }
}

export function springScenery(scene, course, time, noise) {
  const { portals, lamps, grove } = shrineLayout(course)
  const wood = paint(0xffffff, { vertexColors: true, side: T.DoubleSide })
  const bark = barkMaterial(noise)
  const petals = blossoms(time)
  const update = [
    instances(scene, torii(), wood, portals, 320, true),
    instances(scene, lantern(), basic(0xffffff, { vertexColors: true }), lamps, 213, true),
    showers(scene, course, time),
  ]
  for (const { seed, trees } of grove) {
    const { trunk, flowers, detail } = cherry(seed)
    update.push(detail)
    update.push(instances(scene, trunk, bark, trees, 245, true))
    update.push(instances(scene, flowers, petals, trees, 245))
  }
  return (s, quality) => {
    for (const show of update) show(s, quality)
  }
}
