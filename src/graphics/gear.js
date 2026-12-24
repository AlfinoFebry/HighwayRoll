import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rng } from '../course.js'
import { vec, geometry, add, group, box, oval, rod, paint, canvasTexture } from './math.js'
import { loft } from './tailor.js'

// Static rigid subassemblies share a draw per finish, including the hardware.
export function batch(parent) {
  const batches = new Map()
  const finish = paint(0xffffff, { vertexColors: true, roughness: 0.66 })
  parent.updateMatrixWorld(true)
  const inverse = parent.matrixWorld.clone().invert()
  parent.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    if (!g.attributes.uv)
      g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld))
    let key = o.material
    if (
      key.isMeshStandardMaterial &&
      !key.map &&
      key.roughness >= 0.35 &&
      key.roughness < 0.97 &&
      key.side === T.FrontSide
    ) {
      const colors = new Float32Array(g.attributes.position.count * 3)
      for (let i = 0; i < colors.length; i += 3) key.color.toArray(colors, i)
      g.setAttribute('color', new T.BufferAttribute(colors, 3))
      key = finish
    }
    if (!batches.has(key)) batches.set(key, [])
    batches.get(key).push(g)
  })
  parent.clear()
  for (const [mat, geos] of batches) {
    const merged = mergeGeometries(geos)
    add(parent, merged, mat, 0, 0, 0, true)
    geos.forEach((g) => g.dispose())
  }
}

function wheels(parent, m, x, y, z, r, w, inline = false) {
  const dir = x < 0 ? -1 : 1
  const shape = inline
    ? [
        [0.27, -0.48],
        [0.78, -0.49],
        [0.96, -0.31],
        [1, 0],
        [0.96, 0.31],
        [0.78, 0.49],
        [0.27, 0.48],
      ]
    : [
        [0.25, -0.47],
        [0.834, -0.5],
        [0.969, -0.461],
        [1, -0.353],
        [1, 0.353],
        [0.969, 0.461],
        [0.834, 0.5],
        [0.64, 0.5],
        [0.557, 0.41],
      ]
  const profile = shape.map(([rad, offset]) => new T.Vector2(rad * r, offset * w))
  const tyre = add(
    parent,
    new T.LatheGeometry(profile, inline ? 14 : 22),
    inline ? m.rubber : m.wheel,
    x,
    y,
    z
  )
  tyre.rotation.z = Math.PI / 2
  const face = x + dir * w * 0.431
  const hub = add(
    parent,
    new T.CylinderGeometry(r * 0.573, r * 0.573, w * 0.927, 16),
    inline ? m.wheel : m.rubber,
    x,
    y,
    z
  )
  hub.rotation.z = Math.PI / 2
  const axle = add(parent, new T.CylinderGeometry(0.008, 0.008, 0.011, 6), m.silver, face + dir * 0.003, y, z)
  axle.rotation.z = Math.PI / 2
}

export function deck(parent, m) {
  const b = group(parent)
  const vert = [],
    uv = [],
    idx = []
  for (let i = 0; i <= 60; i++) {
    const t = (2 * i) / 60 - 1,
      a = Math.abs(t)
    const w =
      0.132 *
      (1 - 0.125 * a * a) *
      Math.sqrt(1 - Math.pow(a, 12)) *
      (1 - 0.43 * Math.exp(-Math.pow((a - 0.77) / 0.099, 2)))
    const y = 0.104 + Math.pow(a, 8) * 0.054
    for (let j = 0; j <= 4; j++) {
      const u = (j - 2) / 2
      vert.push(u * w, y + 0.012 * u * u, t * 0.595)
      uv.push(0.5 + 0.5 * u, 0.5 + 0.5 * t)
      const v = vert.length / 3 - 1
      if (i && j) idx.push(v - 6, v - 1, v, v, v - 5, v - 6)
    }
  }
  const grip = canvasTexture(128, 512, (ctx, w, h) => {
    const rand = rng(51)
    ctx.fillStyle = '#22232a'
    ctx.fillRect(0, 0, w, h)
    for (let j = 0; j < 8500; j++) {
      ctx.fillStyle = j % 2 ? '#f9f0e533' : '#00000c99'
      ctx.fillRect(w * rand(), h * rand(), 1.2, 1.4)
    }
    ctx.fillStyle = '#e85a21'
    for (let x = 24; x <= 96; x += 24) {
      ctx.beginPath()
      ctx.moveTo(x + 3, 22)
      ctx.lineTo(x + 19, 22)
      ctx.lineTo(x + 9, 33)
      ctx.lineTo(x - 7, 33)
      ctx.fill()
    }
    ctx.fillStyle = '#c6af88'
    ctx.fillRect(0, 89, w, 3)
    ctx.fillRect(0, h - 92, w, 3)
  })
  const top = geometry(vert, idx, uv)
  add(b, top, paint(0xffffff, { map: grip, roughness: 0.98 }), 0, 0.01)
  const bottom = top.clone()
  const edgeMat = paint(0xf8aa4f, { side: T.DoubleSide })
  add(b, bottom, edgeMat, 0, -0.008)
  const edgePos = [],
    edgeIdx = []
  for (const j of [0, 4]) {
    for (let i = 0; i <= 60; i++) {
      const k = (i * 5 + j) * 3
      const [x, y, z] = vert.slice(k, k + 3)
      edgePos.push(x, y + 0.011, z, x, y - 0.009, z)
      const v = edgePos.length / 3 - 1
      if (i) edgeIdx.push(v - 3, v - 2, v, v, v - 1, v - 3)
    }
  }
  add(b, geometry(edgePos, edgeIdx), edgeMat)
  for (const s of [-1, 1]) {
    const z = 0.422 * s
    box(b, m.silver, 0, 0.078, z, 0.07, 0.042, 0.09)
    box(b, m.rubber, 0, 0.111, z, 0.079, 0.012, 0.11)
    rod(b, m.silver, vec(-0.139, 0.05, z), vec(0.139, 0.05, z), 0.014)
    for (const dir of [-1, 1]) {
      wheels(b, m, dir * 0.118, 0.048, z, 0.048, 0.066)
      for (const dz of [-0.025, 0.025])
        add(b, new T.CylinderGeometry(0.005, 0.005, 0.004, 7), m.silver, 0.027 * dir, 0.117, z + dz)
    }
  }
  batch(b)
  return b
}
export function shoe(parent, m, inline) {
  const foot = group(parent)
  const sole = loft(
    [
      [0, 0.01, 0.01],
      [0.001, 0.059, 0.155, -0.034],
      [0.011, 0.064, 0.16, -0.034],
      [0.033, 0.063, 0.161, -0.034],
      [0.04, 0.058, 0.156, -0.034],
      [0.04, 0, 0],
    ],
    24,
    0,
    0.7
  )
  add(foot, sole, inline ? m.rubber : m.white)
  add(
    foot,
    loft(
      [
        [0.03, 0.061, 0.153, -0.036],
        [0.055, 0.063, 0.15, -0.036],
        [0.082, 0.059, 0.14, -0.032],
        [0.105, 0.057, 0.103, -0.008],
        [0.135, 0.057, 0.078, 0.007],
        [0.15, 0.064, 0.077, 0.01],
        [0.16, 0.058, 0.06, 0.01],
        [0.162, 0.02, 0.03, 0.01],
      ],
      28,
      0.016,
      0.8
    ),
    inline ? m.pad : m.rubber
  )
  for (let j = 0; j < 5; j++) {
    const y = 0.095 + j * 0.01,
      z = -0.13 + j * 0.017
    rod(foot, m.white, vec(-0.042, y, z), vec(0.042, y, z + 0.015), 0.004)
  }
  for (const s of [-1, 1]) {
    rod(foot, m.white, vec(s * 0.061, 0.076, -0.093), vec(s * 0.06, 0.106, 0.039), 0.008)
    rod(foot, m.color, vec(s * 0.062, 0.061, 0.008), vec(s * 0.054, 0.093, 0.064), 0.01)
    rod(foot, m.rubber, vec(s * 0.064, 0.021, -0.143), vec(s * 0.064, 0.021, 0.078), 0.002)
  }
  oval(foot, m.color, 0, 0.074, 0.107, 0.038, 0.02, 0.006)
  if (inline) {
    for (const s of [-1, 1]) box(foot, m.silver, 0.021 * s, -0.027, -0.025, 0.009, 0.046, 0.34)
    for (let i = 0; i < 4; i++) wheels(foot, m, 0, -0.052, -0.16 + i * 0.09, 0.044, 0.036, true)
    add(
      foot,
      loft(
        [
          [0.098, 0.068, 0.083],
          [0.197, 0.071, 0.077],
          [0.205, 0.066, 0.068],
        ],
        18
      ),
      m.pad
    )
    add(
      foot,
      loft(
        [
          [0.147, 0.073, 0.087],
          [0.17, 0.074, 0.086],
        ],
        18
      ),
      m.color
    )
  }
  batch(foot)
  return foot
}
