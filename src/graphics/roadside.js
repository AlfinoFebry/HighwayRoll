import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rng, rampLength, rampHalfWidth, rampHeight, sakura } from '../course.js'
import { add, group, at, geometry, canvasTexture, paint, vec, basic, glow, box, rod } from './math.js'

function rail(parent, material, start, road) {
  const vertices = [],
    colors = [],
    uv = [],
    idx = []
  const profile = [
    [0.075, 0.39, 0.32],
    [-0.04, 0.45, 0.31],
    [-0.055, 0.51, 0.61],
    [0.034, 0.574, 0.88],
    [0.034, 0.603, 0.39],
    [-0.055, 0.676, 0.45],
    [-0.055, 0.733, 0.65],
    [0.063, 0.792, 1],
    [0.13, 0.793, 0.97],
  ]
  for (let i = 0; i <= 80; i++) {
    for (let j = 0; j < profile.length; j++) {
      const [x, y, c] = profile[j]
      const p = road(start + i, 5.93 + x, y)
      vertices.push(p.x, p.y, p.z)
      colors.push(c * 0.93, c * 0.94, c)
      uv.push(i * 0.13, y)
      const v = vertices.length / 3 - 1,
        n = profile.length
      if (i && j) idx.push(v - n - 1, v - n, v, v, v - 1, v - n - 1)
    }
  }
  const mesh = add(parent, geometry(vertices, idx, uv, colors), material)
  mesh.castShadow = true
}

function metalTexture() {
  return canvasTexture(1024, 128, (ctx, w, h) => {
    const rand = rng(247)
    ctx.fillStyle = '#b0aca9'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 6000; i++) {
      ctx.fillStyle = rand() > 0.56 ? '#3a241a22' : '#ebe7dc23'
      ctx.fillRect(rand() * w, rand() * h, 1 + rand() ** 6 * 94, 0.65 + rand() * 1.1)
    }
    ctx.fillStyle = '#211b187a'
    ctx.fillRect(10, 0, 2, h)
    for (const y of [30, 56, 84]) {
      ctx.fillRect(20, y, 6, 4)
      ctx.fillStyle = '#dfd7cd'
      ctx.fillRect(20, y, 5, 1.7)
      ctx.fillStyle = '#211b187a'
    }
  })
}

function signTexture(side) {
  return canvasTexture(256, 320, (ctx, w, h) => {
    ctx.fillStyle = '#18191a'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ffb21d'
    ctx.fillRect(6, 6, w - 12, h - 12)
    if (side > 0) {
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
    }
    ctx.fillStyle = '#1e1916'
    ctx.beginPath()
    ctx.moveTo(168, 9)
    ctx.lineTo(27, 160)
    ctx.lineTo(168, h - 9)
    ctx.lineTo(251, h - 9)
    ctx.lineTo(109, 160)
    ctx.lineTo(251, 9)
    ctx.fill()
  })
}

// All repetitive roadside hardware is batched into two instanced draws per cell.
function hardware(parent, start, materials) {
  const steel = [],
    reflectors = []
  const block = (list, s, x, y, w, h, d, color) => {
    const o = at(new T.Object3D(), materials.road(s, x, y))
    o.scale.set(w, h, d)
    o.updateMatrix()
    list.push([o.matrix, new T.Color(color)])
  }
  for (let i = 0; i < 80; i += 4) {
    const s = start + i
    block(steel, s, 6.07, 0.37, 0.147, 0.94, 0.135, 0x726963)
    block(steel, s, 6.001, 0.578, 0.18, 0.31, 0.066, 0x534741)
    if (i % 8 === 0) {
      block(steel, s, 5.91, 0.741, 0.115, 0.202, 0.05, 0x483a35)
      block(reflectors, s, 5.91, 0.77, 0.088, 0.116, 0.065, 0xff9f32)
      for (const sign of [-1, 1]) {
        block(steel, s, sign * 4.65, 0.01, 0.104, 0.022, 0.132, 0x5b5852)
        block(reflectors, s, sign * 4.65, 0.024, 0.083, 0.018, 0.126, 0xffe3a2)
      }
      block(steel, s, 0, 0.009, 0.083, 0.014, 0.137, 0x76623c)
      block(reflectors, s - 0.045, 0, 0.021, 0.059, 0.014, 0.034, 0xffcf55)
      block(steel, s + 0.014, 0, 0.018, 0.077, 0.014, 0.081, 0xf4b93d)
    }
    if (i % 16 === 0) {
      block(steel, s, -5.95, 0.42, 0.1, 0.89, 0.1, 0xaca69e)
      block(steel, s, -5.95, 0.732, 0.114, 0.203, 0.11, 0x141517)
      block(reflectors, s, -5.95, 0.752, 0.084, 0.084, 0.135, 0xffc971)
    }
  }
  for (const [j, arr] of [steel, reflectors].entries()) {
    const mesh = new T.InstancedMesh(materials.cube, j === 0 ? materials.steel : materials.glints, arr.length)
    arr.forEach(([matrix, c], k) => {
      mesh.setMatrixAt(k, matrix)
      mesh.setColorAt(k, c)
    })
    mesh.castShadow = j === 0
    parent.add(mesh)
  }
}

function lamp(parent, materials, s) {
  const stand = at(group(parent), materials.road(s, -5.97))
  const grey = materials.pole
  rod(stand, grey, vec(), vec(0, 7), 0.068, true)
  rod(stand, grey, vec(0, 6.9), vec(0.48, 7.47), 0.066)
  rod(stand, grey, vec(0.45, 7.45), vec(2.6, 7.64), 0.058)
  box(stand, grey, 2.67, 7.62, 0, 1, 0.146, 0.375)
  box(stand, materials.light, 2.67, 7.539, 0, 0.83, 0.043, 0.312)
  glow(stand, materials.glow, 0xffab57, 2.69, 7.39, 0.07, 2.7, 2.33, 0.61)
}
function marker(parent, materials, s, dir) {
  const stand = at(group(parent), materials.road(s, dir < 0 ? 6.21 : -6.07))
  rod(stand, materials.pole, vec(), vec(0, 1.94, 0), 0.041)
  const face = add(stand, materials.sign, materials[dir < 0 ? 'left' : 'right'], 0, 1.75, 0.067)
  face.rotation.y = dir * 0.26
  face.castShadow = true
}

// Bake fixed posts and direction boards in each culling cell. Sharing the
// ordinary materials also avoids compiling extra shader variants at startup.
function batchSigns(part) {
  const batches = new Map()
  part.updateMatrixWorld(true)
  part.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return
    if (!batches.has(o.material)) batches.set(o.material, [])
    batches.get(o.material).push(o)
  })
  for (const [material, list] of batches) {
    if (list.length < 2) continue
    const buffers = list.map((o) => o.geometry.clone().applyMatrix4(o.matrixWorld))
    const mesh = add(part, mergeGeometries(buffers), material)
    mesh.castShadow = list.some((o) => o.castShadow)
    list.forEach((o) => o.removeFromParent())
    buffers.forEach((g) => g.dispose())
  }
}

function rampTexture() {
  return canvasTexture(512, 1024, (ctx, w, h) => {
    const rand = rng(237)
    ctx.fillStyle = '#34353a'
    ctx.fillRect(0, 0, w, h)
    for (let i = 0; i < 6000; i++) {
      ctx.fillStyle = '#171b2088'
      ctx.fillRect(rand() * w, rand() * h, 2, 4)
    }
    ctx.fillStyle = '#ffac24'
    for (const y of [150, 370, 590]) {
      ctx.beginPath()
      ctx.moveTo(86, y + 122)
      ctx.lineTo(256, y)
      ctx.lineTo(426, y + 122)
      ctx.lineTo(426, y + 191)
      ctx.lineTo(256, y + 69)
      ctx.lineTo(86, y + 191)
      ctx.fill()
    }
    for (const x of [12, 463]) ctx.fillRect(x, 0, 37, h)
    for (let y = 0; y < h; y += 128) {
      ctx.fillStyle = '#16181e'
      ctx.fillRect(0, y, w, 4)
      for (const x of [61, 451]) {
        ctx.fillStyle = '#d1bb98'
        ctx.fillRect(x, y + 8, 5, 5)
        ctx.fillStyle = '#16181e'
        ctx.fillRect(x + 2, y + 10, 3, 3)
      }
    }
  })
}

function finishLine(scene, materials, end) {
  const groupAtEnd = at(group(scene), end)
  const flag = canvasTexture(1024, 128, (ctx, w, h) => {
    ctx.fillStyle = '#181a20'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#ffbd31'
    for (let x = 0; x < 32; x++)
      for (let y = 0; y < 4; y++)
        if ((x + y) % 2 === 0 && Math.abs(x - 15.5) > 7) ctx.fillRect(x * 32, y * 32, 32, 32)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'italic 900 98px Arial'
    ctx.textAlign = 'center'
    ctx.fillText('FINISH', w / 2, 101)
  })
  for (const sign of [-1, 1]) {
    box(groupAtEnd, materials.pole, sign * 5.8, 2.9, 0, 0.3, 6, 0.38, true)
    box(groupAtEnd, materials.light, sign * 5.78, 2.36, 0.198, 0.127, 4.72, 0.041)
  }
  box(groupAtEnd, basic(0xffffff, { map: flag }), 0, 5.62, 0, 12.2, 1.525, 0.26, true)
  const tile = canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = '#262629'
    ctx.fillRect(0, 0, 128, 128)
    ctx.fillStyle = '#fffae9'
    ctx.fillRect(64, 0, 64, 64)
    ctx.fillRect(0, 64, 64, 64)
  })
  tile.wrapS = T.RepeatWrapping
  tile.repeat.x = 14
  const line = add(groupAtEnd, new T.PlaneGeometry(11.52, 0.823), basic(0xffffff, { map: tile }), 0, 0.025)
  line.rotation.x = -Math.PI / 2
  return groupAtEnd
}
export function roadside(scene, glowMap, course) {
  const { road, length, ramps } = course
  const railMap = metalTexture()
  railMap.wrapS = railMap.wrapT = T.RepeatWrapping
  const m = {
    road,
    rail: paint(course === sakura ? 0xe8573a : 0xffffff, {
      map: railMap,
      vertexColors: true,
      roughness: 0.39,
      side: T.DoubleSide,
    }),
    pole: paint(0x575352),
    steel: paint(0xffffff),
    glints: basic(0xffffff),
    light: basic(0xffdda1),
    left: basic(0xffffff, { map: signTexture(-1) }),
    right: basic(0xffffff, { map: signTexture(1) }),
    glow: glowMap,
    cube: new T.BoxGeometry(),
    sign: new T.PlaneGeometry(0.72, 0.89),
  }
  const mat = paint(0xffffff, { map: rampTexture() })
  const chunks = []
  for (let s = -80; s < length + 160; s += 80) {
    const part = group(scene),
      detail = group(part)
    rail(part, m.rail, s, road)
    hardware(detail, s, m)
    if (course !== sakura && s % 160 === 0) lamp(part, m, s + 31)
    for (let k = s + 6; k < s + 80; k += 20) {
      const curve = road(k + 10).heading - road(k - 10).heading
      if (Math.abs(curve) > 0.127 || (course !== sakura && k === 26)) marker(part, m, k, Math.sign(curve))
    }
    batchSigns(part)
    for (const [d, x] of ramps)
      if (d >= s && d < s + 80) {
        const root = at(group(part), road(d, x))
        const panel = box(
          root,
          mat,
          0,
          rampHeight * 0.5 - 0.055,
          rampLength * 0.5,
          rampHalfWidth * 2,
          0.11,
          Math.hypot(rampHeight, rampLength),
          true
        )
        panel.rotation.x = Math.atan(rampHeight / rampLength)
        box(root, m.pole, 0, 0.36, 0.11, rampHalfWidth * 1.94, 0.72, 0.18, true)
      }
    chunks.push({ part, detail, s, mirror: null })
  }
  const finish = finishLine(scene, m, road(length))
  return (s, range) => {
    for (const c of chunks) {
      c.part.visible = c.s > s - 110 && c.s < s + Math.min(range, 400)
      c.detail.visible = c.s < s + 182
      const mirror = c.s < s + 128
      if (c.part.visible && mirror !== c.mirror) {
        c.mirror = mirror
        c.part.traverse((o) => o.layers.set(mirror ? 0 : 1))
      }
    }
    finish.visible = s > length - 500
  }
}
