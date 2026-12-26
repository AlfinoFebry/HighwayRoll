import * as T from 'three'
import { rng } from '../course.js'
import { vec, canvasTexture, sun, outputGLSL } from './math.js'
import { haze } from './lighting.js'

// One cutout reused across every crown. Boughs are oriented in 3D, with
// the darkest, densest foliage close to the branch. The small solid corner
// of the same texture is used for the trunk and individual blades of grass.
function needles() {
  return canvasTexture(512, 320, (ctx, w, h) => {
    const rand = rng(7191)
    function shoot(x, y, angle, length, order, shade) {
      const tx = x + Math.cos(angle) * length,
        ty = y + Math.sin(angle) * length
      ctx.lineWidth = order === 2 ? 5 : order === 1 ? 3 : 1.6
      ctx.strokeStyle = 'rgb(100,92,77)'
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(tx, ty)
      ctx.stroke()
      if (order > 0) {
        for (let j = 0; j < 5; j++) {
          const t = 0.24 + j * 0.182
          const offset = (j % 2 ? 1 : -1) * (0.32 + rand() * 0.74)
          shoot(
            x + (tx - x) * t,
            y + (ty - y) * t,
            angle + offset,
            length * (0.47 + rand() * 0.22),
            order - 1,
            shade * (0.81 + rand() * 0.36)
          )
        }
        return
      }
      // Separate sprays of needles leave holes in the crown, particularly
      // at grazing angles where a continuous cutout reads as a solid plane.
      for (let j = 0; j < 33; j++) {
        const t = rand() * 1.2
        const a = angle + (rand() - 0.5) * 2.6
        const u = x + (tx - x) * t,
          v = y + (ty - y) * t
        const size = (11 + 21 * rand()) * (1 - 0.3 * t)
        const tint = Math.min(255, Math.round(shade * (103 + 87 * rand() + 53 * t)))
        ctx.strokeStyle = 'rgb(' + tint + ',' + tint + ',' + Math.floor(tint * 0.87) + ')'
        ctx.lineWidth = 1.4 + rand() * 4.2
        ctx.beginPath()
        ctx.moveTo(u, v)
        ctx.lineTo(u + Math.cos(a) * size, v + Math.sin(a) * size * 0.65 - 3)
        ctx.stroke()
      }
    }
    for (let j = 0; j < 18; j++) {
      const angle = j * 2.399
      const len = 51 + Math.abs(Math.cos(angle)) * 44 + 16 * rand()
      shoot(254 + rand() * 18, 158 + rand() * 22, angle, len, 2, 0.68 + 0.46 * rand())
    }
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, h - 36, 36, 36)
  })
}

function plantMaterial(map, range, noise) {
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: {
      uNeedles: { value: map },
      uSun: { value: sun },
      uRange: { value: range },
      uNoise: { value: noise },
    },
    vertexShader: `
      varying vec2 st;
      varying vec3 tint;
      varying vec3 dir;
      varying vec3 norm;
      uniform float uRange;
      void main(){
        mat4 m=modelMatrix*instanceMatrix;
        vec3 center=m[3].xyz;
        float d=length(center-cameraPosition);
        float fade=1.-smoothstep(uRange*.72,uRange,d);
        vec4 world=m*vec4(position*fade,1.);
        norm=normalize(mat3(m)*normal);
        dir=world.xyz-cameraPosition;
        st=uv;
        tint=color*instanceColor;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      uniform sampler2D uNeedles;
      uniform sampler2D uNoise;
      uniform vec3 uSun;
      varying vec2 st;
      varying vec3 tint;
      varying vec3 dir;
      varying vec3 norm;
      ${haze}
      void main(){
        vec4 texel=texture2D(uNeedles,st);
        if (texel.a<.28) discard;
        float d=length(dir);
        vec3 v=dir/d;
        float up=clamp(.48+norm.y*.52,0.,1.);
        float front=max(0.,dot(norm,uSun));
        float through=pow(max(0.,dot(v,uSun)),7.);
        float branch=step(.08,st.x);
        vec3 diffuse=mix(vec3(.49,.56,.71),vec3(.98,1.,1.04),up);
        diffuse+=vec3(.93,.58,.26)*front;
        vec3 col=tint*diffuse*mix(1.,.46+texel.r*1.36,branch);
        if(st.x<.07 && st.y<.04 && d<84.) {
          vec3 p=dir+cameraPosition;
          vec2 grain=vec2(p.x+p.z*.674,p.y);
          vec4 bark=texture2D(uNoise,grain*vec2(.245,.042));
          vec4 flake=texture2D(uNoise,grain*vec2(.103,-.073)+bark.ra*.06);
          float shade=.41+.66*bark.a+.52*flake.r+.38*(bark.g-.5);
          shade*=.76+.24*smoothstep(.26,.45,flake.a);
          col*=mix(shade,1.,smoothstep(40.,84.,d));
        }
        float edge=1.-smoothstep(.38,1.,texel.a);
        col+=vec3(.48,.29,.074)*through*(.12+edge*.58+.54*up)*(.3+.7*branch);
        col=mix(col,scatterColor(v,uSun),1.-exp(-max(0.,d-6.)*.00488));
        ${outputGLSL}
      }`,
  })
  // The built-in shadow pass uses the same alpha cutout as the color pass.
  material.map = map
  material.alphaTest = 0.28
  return material
}

function growth(seed) {
  const rand = rng(seed)
  const positions = [],
    uv = [],
    normals = [],
    colors = [],
    indices = []
  const vertex = (p, n, tint, shade, u = 0.034, v = 0.053) => {
    positions.push(p.x, p.y, p.z)
    normals.push(n.x, n.y, n.z)
    colors.push(tint[0] * shade, tint[1] * shade, tint[2] * shade)
    uv.push(u, v)
  }
  const quad = (base) => {
    indices.push(base, base + 1, base + 2, base + 2, base + 3, base)
  }
  function stem(a, b, root, tip) {
    const forward = b.clone().sub(a).normalize()
    const right = vec(0.7, 0, 0.7).cross(forward).normalize()
    const up = right.clone().cross(forward)
    const start = positions.length / 3
    const sides = root > 0.06 ? 7 : 4
    for (let j = 0; j <= sides; j++) {
      const angle = (j * Math.PI * 2) / sides
      const n = right.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle))
      const bark = [0.225, 0.166, 0.122]
      const light = 0.65 + 0.47 * rand()
      // Overlap the rings a little at changes of direction.
      vertex(
        a
          .clone()
          .addScaledVector(n, root)
          .addScaledVector(forward, -root * 0.48),
        n,
        bark,
        light * 0.77,
        0.034,
        0.027
      )
      vertex(
        b
          .clone()
          .addScaledVector(n, tip)
          .addScaledVector(forward, tip * 0.48),
        n,
        bark,
        light,
        0.034,
        0.027
      )
      if (j) {
        const v = start + 2 * j
        indices.push(v - 2, v - 1, v, v, v - 1, v + 1)
      }
    }
  }
  function bough(c, width, height, rotation, slope, tint, shade) {
    const dx = vec(Math.cos(rotation), 0, Math.sin(rotation)).multiplyScalar(width * 0.5)
    const dy = vec(
      -Math.sin(rotation) * Math.sin(slope),
      Math.cos(slope),
      Math.cos(rotation) * Math.sin(slope)
    ).multiplyScalar(height * 0.5)
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      const p = c.clone().addScaledVector(dx, x).addScaledVector(dy, y)
      const normal = vec(p.x * 0.24, y * 0.8 + 0.31, p.z * 0.24)
        .addScaledVector(dx, x * 0.39)
        .normalize()
      vertex(p, normal, tint, shade * (y < 0 ? 0.68 : 1.19), x < 0 ? 0.08 : 1, y < 0 ? 0.04 : 1)
    }
    quad(positions.length / 3 - 4)
  }
  function blade(angle, r, h, w, bend, root, tint, seedHead) {
    const axis = vec(Math.cos(angle), 0, Math.sin(angle))
    const side = vec(-axis.z, 0, axis.x)
    const p = axis.clone().multiplyScalar(r)
    p.y = root
    const n = axis.clone().multiplyScalar(-1)
    const first = positions.length / 3
    for (const t of [0, 0.62, 1]) {
      const q = p.clone().addScaledVector(axis, bend * t * t)
      q.y += h * t * (1.27 - 0.27 * t)
      const normal = vec(n.x, t * 1.4, n.z).normalize()
      const width = w * (t === 1 ? 0.048 : 1 - t * 0.57)
      for (const s of [-1, 1])
        vertex(q.clone().addScaledVector(side, width * s), normal, tint, 0.37 + t * 0.92)
    }
    indices.push(
      first,
      first + 1,
      first + 2,
      first + 1,
      first + 3,
      first + 2,
      first + 2,
      first + 3,
      first + 4,
      first + 4,
      first + 3,
      first + 5
    )
    if (seedHead) {
      const c = p.clone().addScaledVector(axis, bend)
      c.y += h
      const tip = c.clone().addScaledVector(axis, 0.034)
      tip.y += 0.106
      const gold = [0.816, 0.614, 0.241]
      for (const s of [-1, 1]) vertex(c.clone().addScaledVector(side, 0.014 * s), axis, gold, 0.86)
      vertex(tip, axis, gold, 1)
      const k = positions.length / 3
      indices.push(k - 3, k - 2, k - 1)
    }
  }
  function finish() {
    const shape = new T.BufferGeometry()
    shape.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    shape.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
    shape.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    shape.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    shape.setIndex(indices)
    return shape
  }
  return { rand, stem, bough, blade, finish }
}

function pine(seed) {
  const { rand, stem, bough, finish } = growth(seed)
  let trunk = vec(0, -1.8, 0)
  const wood = [trunk]
  const bend = rand() * 1.36 - 0.68
  for (let i = 0; i < 7; i++) {
    const next = vec(0.37 * Math.sin(i) + i * bend * 0.45, i * 1.33, 0.24 * Math.sin(1.7 * i))
    stem(trunk, next, 0.261 - 0.029 * i, 0.23 - 0.029 * i)
    trunk = next
    wood.push(trunk)
  }
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4 + rand() * 1.63
    const start = wood[3 + Math.floor(i / 3)].clone().lerp(wood[2 + Math.floor(i / 3)], rand() * 0.68)
    const spread = (1 - i / 19) * (2.5 + rand() * 1.8) * (i < 4 ? 0.37 : 1)
    const elbow = start
      .clone()
      .add(vec(Math.cos(a) * spread * 0.43, 0.24 + rand() * 0.9, Math.sin(a) * spread * 0.43))
    const knuckle = start.clone().lerp(elbow, 0.45)
    knuckle.y -= 0.12 + rand() * 0.16
    knuckle.z += rand() * 0.26 - 0.13
    stem(start, knuckle, 0.112 - i * 0.004, 0.077 - i * 0.002)
    stem(knuckle, elbow, 0.079 - i * 0.002, 0.049)
    const dry = i < 4 || (i < 7 && rand() < 0.38)
    for (const sign of [-1, 1]) {
      const b = a + sign * (0.22 + rand() * 0.49)
      const reach = spread * 0.61
      const tip = elbow.clone().add(vec(Math.cos(b) * reach, 0.13 + rand() * 0.82, Math.sin(b) * reach))
      const fork = elbow.clone().lerp(tip, 0.6)
      fork.x += rand() * 0.31 - 0.155
      fork.y -= 0.12
      stem(elbow, fork, 0.053, dry ? 0.011 : 0.032)
      stem(fork, tip, dry ? 0.012 : 0.033, dry ? 0.002 : 0.016)
      if (dry) continue
      const w = 1.49 + rand() * 2.01
      const shade = 0.52 + rand() * 0.33 + 0.024 * i
      const tint = rand() > 0.51 ? [0.129, 0.177, 0.093] : [0.186, 0.211, 0.129]
      for (let j = 0; j < 4; j++) {
        const c = tip.clone().add(vec(rand() * 1.16 - 0.58, rand() - 0.15, rand() * 1.16 - 0.58))
        bough(
          c,
          w * (0.81 + rand() * 0.43),
          w * (0.39 + rand() * 0.33),
          b + j * 1.75,
          j === 2 ? 1.1 : rand() * 1.76 - 0.88,
          tint,
          shade
        )
      }
    }
  }
  // Clearance envelope for overhanging boughs above the shoulder. Trim
  // the lower trunk in model space so it also holds in the shadow pass.
  const geometry = finish()
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const width = 1.18 + 3.55 * T.MathUtils.smoothstep(y, 2.95, 6.8)
    const scale = (1 + (Math.hypot(x, z) / width) ** 4) ** -0.25
    p.setXYZ(i, x * scale, y, z * scale)
  }
  return geometry
}

function scrub() {
  const { rand, bough, finish } = growth(743)
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4
    const r = 0.12 + 0.51 * rand()
    const c = vec(Math.cos(a) * r, 0.13 + 0.46 * (0.7 - r) + rand() * 0.12, Math.sin(a) * r)
    bough(
      c,
      0.67 + rand() * 0.55,
      0.53 + rand() * 0.5,
      a + 1.46,
      rand() - 0.25,
      i % 3 ? [0.253, 0.279, 0.11] : [0.321, 0.279, 0.115],
      0.68 + rand() * 0.49
    )
  }
  return finish()
}
function grass() {
  const { rand, blade, finish } = growth(105)
  for (let i = 0; i < 33; i++) {
    const gold = i % 9 === 1
    const r = rand() * 0.25
    const tint = gold ? [0.53, 0.39, 0.035] : rand() < 0.5 ? [0.28, 0.28, 0.038] : [0.43, 0.344, 0.041]
    blade(
      i * 2.399,
      r,
      0.18 + rand() * 0.49 - 0.42 * r,
      gold ? 0.005 : 0.007 + rand() * 0.009,
      0.1 + rand() * 0.23,
      -0.09,
      tint,
      gold
    )
  }
  return finish()
}

// Each scatter batch shares shape, material and program across the entire
// route. Only the 80 m cells overlapping its draw range are submitted.
function scatter(shape, material, range, shadows, reflect) {
  const transforms = [],
    tints = []
  const obj = new T.Object3D()
  function plant(p, x, y, z, yaw, shade, tilt = 0) {
    obj.position.copy(p)
    obj.scale.set(x, y, z)
    obj.rotation.set(tilt, yaw, -tilt * 0.35, 'YXZ')
    obj.updateMatrix()
    transforms.push(obj.matrix.clone())
    tints.push(shade)
  }
  plant.flush = (chunk, cells, s) => {
    if (!transforms.length) return
    const mesh = new T.InstancedMesh(shape, material, transforms.length)
    const color = new T.Color()
    transforms.forEach((m, i) => {
      mesh.setMatrixAt(i, m)
      mesh.setColorAt(i, color.setScalar(tints[i]))
    })
    mesh.castShadow = shadows
    if (!reflect) mesh.layers.set(1)
    mesh.computeBoundingSphere()
    chunk.add(mesh)
    cells.push({ mesh, s, range })
    transforms.length = tints.length = 0
  }
  return plant
}

function boulder(detail) {
  const g = new T.IcosahedronGeometry(1, detail)
  const positions = g.attributes.position
  const cols = []
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i),
      y = positions.getY(i),
      z = positions.getZ(i)
    const d = 0.98 + 0.09 * Math.sin(13 * x + 5 * y) + 0.105 * Math.cos(y * 7 + z * 5)
    positions.setXYZ(i, x * d, Math.min(0.76, y * d + x * 0.14), z * d)
    const shade = 0.56 + 0.49 * Math.min(1, 1 + y)
    cols.push(shade, shade, shade)
  }
  g.setAttribute('color', new T.Float32BufferAttribute(cols, 3))
  g.computeVertexNormals()
  return g
}

export function verge(chunks, rock, noise, road) {
  const map = needles()
  const trees = plantMaterial(map, 273, noise)
  const crown = scatter(pine(831), trees, 390, true, true)
  const smaller = scatter(pine(932), trees, 390, true, true)
  const shrub = scatter(scrub(), plantMaterial(map, 135, noise), 189, true, true)
  const grassland = scatter(grass(), plantMaterial(map, 54, noise), 88, false, false)
  const basalt = boulder(2)
  const stones = scatter(basalt, rock, 186, true, true)
  const gravel = scatter(boulder(0), rock, 57, false, false)
  const cells = []
  for (const { s, chunk, ledges } of chunks) {
    const rand = rng(34276 + s)
    const cliffPoint = (i, j) => vec().fromBufferAttribute(ledges, 11 * i + j)
    for (let i = 0; i < 80; i++) {
      const k = s + i
      const wave = Math.sin(k * 0.155) + Math.sin(k * 0.058)
      if (i % 6 === 0 && rand() > 0.19) {
        const p = cliffPoint(i, rand() > 0.38 ? 5 : 4)
        const size = 0.64 + rand() * 0.62
        const tree = rand() < 0.5 ? crown : smaller
        tree(
          p,
          size,
          size * (0.94 + rand() * 0.47),
          size,
          rand() * 6,
          0.68 + rand() * 0.57,
          0.2 * rand() - 0.1
        )
      }
      // Sparse, wind-shaped pines on the outside of the bends preserve
      // the open view of the sea. Sink the root below the shoulder.
      if (k === 34 || (k > 77 && i % 8 === 0 && wave > 0.74 && rand() > 0.36)) {
        const size = 0.67 + rand() * 0.27
        smaller(
          road(k, 7.24, -1.15),
          size,
          0.93 + 0.22 * size,
          size,
          rand() * 6.28,
          0.89 + rand() * 0.32,
          0.05
        )
      }
      if (rand() > 0.32) {
        const j = 2 + Math.floor(rand() * 6)
        const radius = 0.28 + rand() ** 1.4 * 1.17
        stones(
          cliffPoint(i, j).add(vec(-0.28 * radius, -0.22 * radius, 0)),
          Math.min(radius, 0.39 + (j - 2) * 0.4),
          radius * (0.42 + rand() * 0.54),
          radius * 1.36,
          rand() * 6.28,
          0.75 + rand() * 0.29,
          rand() - 0.5
        )
      }
      for (let j = 0; j < 2; j++) {
        const size = 0.47 + rand() ** 1.5 * 1.46
        if (rand() < 0.74 + 0.18 * wave)
          shrub(
            cliffPoint(i, 2 + Math.floor(rand() * 5)).add(vec(-0.134, -0.17 * size, 0)),
            size,
            size * (0.55 + rand() * 0.56),
            size * 1.32,
            rand() * 6.28,
            0.67 + rand() * 0.41
          )
      }
      if (rand() > 0.44) {
        const size = 0.37 + rand() * 0.94
        shrub(road(k, 6.72, -0.31), size, size, size, rand() * 6.28, 0.83 + rand() * 0.43)
      }
      for (const side of [-1, 1]) {
        if (rand() > 0.19) {
          const size = 0.41 + rand() * 0.99
          grassland(
            road(k + rand(), side * (5.99 + rand() * 0.55), -0.028),
            size,
            size,
            size,
            rand() * 6.28,
            0.67 + rand() * 0.52
          )
        }
        for (let j = 0; j < 3; j++) {
          const size = 0.018 + rand() ** 3 * (side === 1 ? 0.072 : 0.19)
          const x = 5.07 + Math.max(rand() ** 0.44, 0.32 + size * 2.2) * 1.23
          gravel(
            road(k + rand(), side * x, -size * 0.12),
            size,
            size * 0.64,
            size * 1.4,
            rand() * 6.28,
            0.56 + rand() * 0.59
          )
        }
      }
    }
    for (const field of [crown, smaller, stones, shrub, grassland, gravel]) field.flush(chunk, cells, s)
  }
  return (s, enabled) => {
    for (const cell of cells) cell.mesh.visible = enabled && cell.s < s + cell.range
  }
}
