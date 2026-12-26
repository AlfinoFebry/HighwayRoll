import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { rng } from '../course.js'
import { decks } from '../finishes.js'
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
  const tyre = add(parent, new T.LatheGeometry(profile, inline ? 14 : 22), m.wheel, x, y, z)
  tyre.rotation.z = Math.PI / 2
  const face = x + dir * w * 0.431
  const hub = add(parent, new T.CylinderGeometry(r * 0.573, r * 0.573, w * 0.927, 16), m.rubber, x, y, z)
  hub.rotation.z = Math.PI / 2
  const axle = add(parent, new T.CylinderGeometry(0.008, 0.008, 0.011, 6), m.silver, face + dir * 0.003, y, z)
  axle.rotation.z = Math.PI / 2
}

// Ink under clear grip tape. Keep identifying marks visible between the
// rider's shoes and carry each design around to the kick at both ends.
function printDeck(ctx, w, h, index) {
  const [, base, accent, edge] = decks[index]
  ctx.fillStyle = base
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = accent
  if (index === 1) {
    for (let y = -26; y < h + 45; y += 21) {
      ctx.strokeStyle = y % 2 ? edge : accent
      ctx.lineWidth = y % 2 ? 3 : 7
      ctx.beginPath()
      ctx.moveTo(-10, y)
      ctx.bezierCurveTo(34, y + 68, 79, y - 91, w + 10, y - 37)
      ctx.stroke()
    }
  } else if (index === 2) {
    const grade = ctx.createLinearGradient(0, 0, 0, h)
    grade.addColorStop(0, accent)
    grade.addColorStop(0.42, edge)
    grade.addColorStop(0.85, base)
    grade.addColorStop(1, edge)
    ctx.fillStyle = grade
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#321436'
    for (let y = 0; y < h + 32; y += 17) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(w, y - 33)
      ctx.lineTo(w, y - 27)
      ctx.lineTo(0, y + 6)
      ctx.fill()
    }
    ctx.fillStyle = '#ffe6a0'
    ctx.beginPath()
    ctx.arc(64, 222, 48, 0, Math.PI * 2)
    ctx.fill()
  } else if (index === 3) {
    ctx.save()
    ctx.transform(1, -0.55, 0, 1, 0, 0)
    for (let y = 0; y < h + 72; y += 23) {
      ctx.fillStyle = y % 2 ? edge : accent
      for (let x = y % 2 ? 0 : 23; x < w; x += 46) ctx.fillRect(x, y, 23, 23)
    }
    ctx.restore()
  } else {
    ctx.fillRect(8, 0, 5, h)
    ctx.fillRect(w - 13, 0, 5, h)
    ctx.fillRect(20, 0, 2, h)
    ctx.fillRect(w - 22, 0, 2, h)
  }
  ctx.fillStyle = '#11131c'
  ctx.fillRect(0, h / 2 - 20, w, 40)
  ctx.fillStyle = '#faf6df'
  ctx.font = 'italic 900 21px Arial'
  ctx.textAlign = 'center'
  ctx.fillText('HIGHWAY', w / 2, h / 2 + 7)
  for (const y of [16, h - 57]) {
    ctx.fillStyle = '#11131c'
    ctx.fillRect(0, y - 4, w, 43)
    ctx.fillStyle = accent
    for (let x = 20; x <= 92; x += 24) {
      ctx.beginPath()
      ctx.moveTo(x + 9, y)
      ctx.lineTo(x + 27, y)
      ctx.lineTo(x + 12, y + 34)
      ctx.lineTo(x - 6, y + 34)
      ctx.fill()
    }
  }
}

export function deck(parent, m, detail = true) {
  const b = group(parent)
  const sections = detail ? 60 : 22
  const vert = [],
    uv = [],
    idx = []
  for (let i = 0; i <= sections; i++) {
    const t = (2 * i) / sections - 1,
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
  const grip = canvasTexture(detail ? 128 : 64, detail ? 512 : 256, (ctx, w, h) => {
    if (!detail) {
      ctx.scale(0.5, 0.5)
      w *= 2
      h *= 2
    }
    const rand = rng(51)
    printDeck(ctx, w, h, m.deck)
    for (let j = 0; j < (detail ? 8500 : 1100); j++) {
      ctx.fillStyle = j % 2 ? '#f9f0e533' : '#00000c99'
      ctx.fillRect(w * rand(), h * rand(), 1.2, 1.4)
    }
    ctx.fillStyle = '#c6af88'
    ctx.fillRect(0, 89, w, 3)
    ctx.fillRect(0, h - 92, w, 3)
  })
  const top = geometry(vert, idx, uv)
  add(b, top, paint(0xffffff, { map: grip, roughness: 0.98 }), 0, 0.01)
  const bottom = top.clone()
  const edgeMat = m.edge
  edgeMat.side = T.DoubleSide
  add(b, bottom, edgeMat, 0, -0.008)
  const edgePos = [],
    edgeIdx = []
  for (const j of [0, 4]) {
    for (let i = 0; i <= sections; i++) {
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
      if (!detail) {
        const roller = add(b, new T.CylinderGeometry(0.048, 0.048, 0.066, 12), m.wheel, dir * 0.118, 0.048, z)
        roller.rotation.z = Math.PI / 2
        const hub = add(b, new T.CylinderGeometry(0.026, 0.026, 0.069, 10), m.rubber, dir * 0.118, 0.048, z)
        hub.rotation.z = Math.PI / 2
        continue
      }
      wheels(b, m, dir * 0.118, 0.048, z, 0.048, 0.066)
      for (const dz of [-0.025, 0.025])
        add(b, new T.CylinderGeometry(0.005, 0.005, 0.004, 7), m.silver, 0.027 * dir, 0.117, z + dz)
    }
  }
  batch(b)
  // The solid underside already casts the entire deck silhouette from
  // either side. The printed grip would draw the same shadow a second time.
  for (const mesh of b.children) if (mesh.material.map === grip) mesh.castShadow = false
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
    inline ? m.boot : m.rubber
  )
  for (let j = 0; j < 5; j++) {
    const y = 0.095 + j * 0.01,
      z = -0.13 + j * 0.017
    rod(foot, m.white, vec(-0.042, y, z), vec(0.042, y, z + 0.015), 0.004)
  }
  for (const s of [-1, 1]) {
    rod(foot, m.white, vec(s * 0.061, 0.076, -0.093), vec(s * 0.06, 0.106, 0.039), 0.008)
    rod(foot, inline ? m.buckle : m.color, vec(s * 0.062, 0.061, 0.008), vec(s * 0.054, 0.093, 0.064), 0.01)
    rod(foot, m.rubber, vec(s * 0.064, 0.021, -0.143), vec(s * 0.064, 0.021, 0.078), 0.002)
  }
  oval(foot, inline ? m.buckle : m.color, 0, 0.074, 0.107, 0.038, 0.02, 0.006)
  if (inline) {
    for (const s of [-1, 1]) {
      box(foot, m.frame, 0.022 * s, -0.013, -0.025, 0.009, 0.026, 0.302)
      box(foot, m.silver, 0.022 * s, -0.036, -0.025, 0.007, 0.006, 0.27)
    }
    for (let i = 0; i < 4; i++) {
      const z = -0.16 + i * 0.09
      wheels(foot, m, 0, -0.052, z, 0.044, 0.036, true)
      for (const side of [-1, 1]) {
        const x = side * 0.022
        for (const sign of [-1, 1]) {
          rod(foot, m.frame, vec(x, -0.022, z + sign * 0.026), vec(x, -0.054, z), 0.007)
        }
        const cap = (material, r, dx) => {
          const bolt = add(foot, new T.CylinderGeometry(r, r, 0.007, 12), material, x + side * dx, -0.052, z)
          bolt.rotation.z = Math.PI / 2
        }
        cap(m.frame, 0.012, 0)
        cap(m.silver, 0.008, 0.004)
        cap(m.rubber, 0.003, 0.008)
      }
    }
  }
  batch(foot)
  return foot
}

// The upper boot pivots with the lower leg on a real inline skate. A rigid
// cuff attached to the sole would intersect the shin every time it flexes.
export function skateCuff(parent, m) {
  const cuff = group(parent)
  const band = (profile, mat) => add(cuff, loft(profile, 28, 0, 0.88), mat)
  band(
    [
      [-0.031, 0.064, 0.073],
      [-0.015, 0.072, 0.09],
      [0.015, 0.076, 0.093],
      [0.081, 0.077, 0.082],
      [0.106, 0.074, 0.079],
      [0.113, 0.06, 0.067],
    ],
    m.boot
  )
  band(
    [
      [0.049, 0.08, 0.093],
      [0.075, 0.081, 0.09],
    ],
    m.buckle
  )
  band(
    [
      [0.098, 0.076, 0.082],
      [0.113, 0.073, 0.078],
      [0.12, 0.059, 0.062],
      [0.111, 0.047, 0.05],
    ],
    m.rubber
  )
  band(
    [
      [0.087, 0.077, 0.082],
      [0.092, 0.077, 0.083],
    ],
    m.pad
  )
  for (const s of [-1, 1]) {
    oval(cuff, m.pad, s * 0.074, 0.001, 0, 0.006, 0.026, 0.026)
    oval(cuff, m.silver, s * 0.079, 0.001, 0, 0.006, 0.017, 0.017)
    box(cuff, m.pad, s * 0.081, 0.062, -0.01, 0.011, 0.037, 0.053)
    box(cuff, m.silver, s * 0.087, 0.062, -0.014, 0.005, 0.021, 0.032)
  }
  batch(cuff)
  const up = vec(0, 1, 0),
    direction = vec()
  const turn = new T.Quaternion(),
    facing = new T.Quaternion()
  return (foot, knee) => {
    cuff.position.copy(foot.ankle)
    direction.subVectors(knee, foot.ankle).normalize()
    turn.setFromUnitVectors(up, direction)
    cuff.quaternion.copy(turn).multiply(facing.setFromAxisAngle(up, 2 * Math.atan2(foot.q.y, foot.q.w)))
  }
}
