import * as T from 'three'
import { add, vec } from './math.js'
import { clamp, mix } from '../course.js'

// Profiles run shoulder to wrist, hip to ankle, and hem to collar. A row
// gives the station, half width, depth, wrinkle amplitude and ambient light.
// The tighter pairs are folded hems, cuffs and gathered fabric.
const sleeve = [
  [-0.24, 0.023, 0.022, 0.001, 0.8],
  [-0.19, 0.063, 0.061, 0.002, 0.95],
  [-0.091, 0.087, 0.083, 0.003, 1],
  [0.02, 0.094, 0.09, 0.003, 1],
  [0.142, 0.093, 0.085, 0.003, 1],
  [0.214, 0.09, 0.087, 0.006, 0.94],
  [0.31, 0.096, 0.093, 0.005, 1],
  [0.39, 0.089, 0.087, 0.006, 0.84],
  [0.41, 0.094, 0.094, 0.006, 1],
  [0.56, 0.09, 0.086, 0.006, 0.97],
  [0.61, 0.093, 0.091, 0.004, 1],
  [0.65, 0.09, 0.088, 0.005, 0.86],
  [0.66, 0.094, 0.091, 0.004, 1],
  [0.72, 0.093, 0.09, 0.005, 0.95],
  [0.74, 0.069, 0.071, 0.003, 0.46],
  [0.805, 0.062, 0.062, 0.002, 0.68],
  [0.92, 0.065, 0.063, 0.002, 0.82],
  [1, 0.062, 0.057, 0.001, 0.91],
  [1.09, 0.063, 0.061, 0.001, 0.94],
  [1.2, 0.066, 0.059, 0.003, 1],
  [1.34, 0.064, 0.059, 0.002, 1],
  [1.5, 0.054, 0.054, 0.002, 1],
  [1.74, 0.042, 0.044, 0.002, 0.94],
  [1.77, 0.048, 0.046, 0.001, 0.92],
  [1.89, 0.047, 0.045, 0.001, 0.98],
  [1.91, 0.043, 0.044, 0.001, 0.75],
  [2.06, 0.035, 0.04, 0.001, 0.8],
]
const jeans = [
  [-0.14, 0.017, 0.018, 0.001, 0.46],
  [-0.088, 0.04, 0.045, 0.002, 0.59],
  [-0.054, 0.068, 0.068, 0.003, 0.67],
  [0.006, 0.079, 0.077, 0.004, 0.78],
  [0.081, 0.094, 0.099, 0.004, 0.88],
  [0.24, 0.107, 0.115, 0.006, 0.96],
  [0.32, 0.105, 0.108, 0.005, 0.83],
  [0.366, 0.107, 0.111, 0.007, 0.96],
  [0.51, 0.101, 0.104, 0.004, 0.98],
  [0.65, 0.096, 0.098, 0.006, 0.95],
  [0.714, 0.089, 0.094, 0.005, 0.89],
  [0.744, 0.084, 0.089, 0.005, 0.79],
  [0.779, 0.091, 0.097, 0.006, 0.98],
  [0.873, 0.082, 0.088, 0.004, 1],
  [0.95, 0.081, 0.085, 0.003, 0.9],
  [1, 0.08, 0.084, 0.002, 1],
  [1.056, 0.08, 0.079, 0.004, 0.9],
  [1.112, 0.077, 0.079, 0.004, 0.84],
  [1.155, 0.079, 0.082, 0.005, 1],
  [1.2, 0.077, 0.081, 0.006, 0.91],
  [1.29, 0.081, 0.085, 0.004, 0.97],
  [1.43, 0.078, 0.082, 0.005, 0.97],
  [1.59, 0.07, 0.071, 0.005, 0.92],
  [1.681, 0.064, 0.068, 0.005, 0.92],
  [1.75, 0.065, 0.067, 0.005, 0.91],
  [1.792, 0.072, 0.074, 0.007, 0.99],
  [1.83, 0.063, 0.064, 0.005, 0.77],
  [1.87, 0.068, 0.067, 0.005, 0.97],
  [1.914, 0.067, 0.067, 0.006, 0.85],
  [1.93, 0.064, 0.064, 0.004, 0.93],
  [1.956, 0.066, 0.068, 0.003, 1],
  [2.01, 0.064, 0.063, 0.003, 0.82],
  [2.02, 0.051, 0.051, 0.001, 0.5],
]
const jersey = [
  [-0.142, 0.17, 0.142, 0.003, 0.54],
  [-0.141, 0.2, 0.164, 0.005, 0.74],
  [-0.121, 0.202, 0.166, 0.004, 0.86],
  [-0.072, 0.2, 0.16, 0.006, 0.94],
  [-0.052, 0.203, 0.166, 0.006, 0.86],
  [-0.024, 0.212, 0.166, 0.008, 0.97],
  [0.009, 0.208, 0.165, 0.009, 0.96],
  [0.067, 0.201, 0.16, 0.007, 0.75],
  [0.095, 0.193, 0.15, 0.007, 0.87],
  [0.138, 0.203, 0.157, 0.009, 1],
  [0.173, 0.19, 0.145, 0.008, 0.9],
  [0.206, 0.192, 0.151, 0.007, 0.95],
  [0.278, 0.19, 0.143, 0.007, 0.97],
  [0.358, 0.19, 0.143, 0.006, 0.95],
  [0.42, 0.2, 0.149, 0.005, 1],
  [0.48, 0.205, 0.143, 0.005, 0.99],
  [0.54, 0.212, 0.15, 0.004, 0.98],
  [0.6, 0.217, 0.152, 0.005, 1],
  [0.68, 0.222, 0.154, 0.004, 0.98],
  [0.75, 0.229, 0.154, 0.004, 1],
  [0.805, 0.238, 0.147, 0.004, 1],
  [0.88, 0.249, 0.146, 0.004, 0.98],
  [0.94, 0.25, 0.146, 0.005, 1],
  [0.98, 0.248, 0.141, 0.004, 1],
  [1.03, 0.238, 0.133, 0.003, 0.94],
  [1.062, 0.217, 0.122, 0.003, 0.92],
  [1.102, 0.168, 0.111, 0.004, 0.84],
  [1.129, 0.124, 0.103, 0.003, 0.79],
  [1.141, 0.105, 0.093, 0.002, 0.77],
  [1.176, 0.104, 0.092, 0.002, 0.72],
  [1.184, 0.068, 0.072, 0.001, 0.43],
]

function panel(parent, material, profile, n, torso = false) {
  const g = new T.BufferGeometry()
  const count = profile.length * (n + 1)
  const positions = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(T.DynamicDrawUsage)
  const uv = [],
    colors = [],
    indices = []
  const rows = profile.map(([s, w, h, amp, ao], j) => {
    const rest = []
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        a = (u - (torso ? 0.5 : 0)) * 2 * Math.PI
      const b = Math.sin(a),
        c = Math.cos(a)
      const crease = Math.cos(35 * s + Math.sin(3 * a + 4 * s) * 2.5) + 0.59 * Math.cos(56 * s + 4 * a)
      const wave = 0.62 * Math.sin(8 * a + 4 * s) + 0.43 * Math.cos(12 * a - 8 * s) + 0.48 * crease
      const fold = amp * wave
      const shade = ao * (1 + Math.min(0.12, fold * 14)) * (torso ? 1 - 0.08 * Math.abs(b) : 1)
      colors.push(shade, shade, shade)
      uv.push(u, torso ? (s + 0.142) / 1.326 : clamp(1 - s / 2, 0, 1))
      const k = j * (n + 1) + i
      if (i && j) indices.push(k - n - 2, k - n - 1, k, k, k - 1, k - n - 2)
      const round = torso ? 0.89 : 1
      const sway = torso ? clamp(1 - s * 4, 0, 1) : 0
      rest.push(
        Math.sign(b) * Math.abs(b) ** round * (w + fold),
        Math.sign(c) * Math.abs(c) ** round * (h + fold),
        amp * (0.76 * Math.sin(3 * a + 2 * s) + 0.53 * Math.cos(7 * a - 4 * s)) -
          0.012 * sway * Math.cos(a * 2 + 1)
      )
    }
    return { s, rest }
  })
  g.setAttribute('position', positions)
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  g.boundingSphere = new T.Sphere(vec(0, 0.83, 0), 1.48)
  const mesh = add(parent, g, material, 0, 0, 0, true)
  mesh.receiveShadow = true
  const center = vec(),
    axis = vec(),
    along = vec(),
    out = vec()
  const temp = vec(),
    normal = vec()
  const update = (frame) => {
    let k = 0
    for (const { s, rest } of rows) {
      frame(s, center, axis, along, out)
      for (let i = 0; i < rest.length; i += 3) {
        temp
          .copy(center)
          .addScaledVector(axis, rest[i])
          .addScaledVector(out, rest[i + 1])
          .addScaledVector(along, rest[i + 2])
        positions.setXYZ(k++, temp.x, temp.y, temp.z)
      }
    }
    positions.needsUpdate = true
    g.computeVertexNormals()
    const normals = g.attributes.normal
    for (let i = 0; i < count; i += n + 1) {
      normal
        .fromBufferAttribute(normals, i)
        .add(temp.fromBufferAttribute(normals, i + n))
        .normalize()
      normals.setXYZ(i, normal.x, normal.y, normal.z)
      normals.setXYZ(i + n, normal.x, normal.y, normal.z)
    }
  }
  return update
}

// Sweep continuous fabric through the joint, using the flexion plane as
// the seam reference. A short quadratic fillet rounds the bent knee/elbow.
const tuckedJeans = jeans.map(([s, w, h, fold, ao]) => {
  const taper = 1 - 0.33 * T.MathUtils.smoothstep(s, 1.66, 1.82)
  return [s, w * taper, h * taper, fold * taper, ao]
})
export function limbCloth(parent, material, arm, detail = true, inline = false) {
  const update = panel(
    parent,
    material,
    arm ? sleeve : inline ? tuckedJeans : jeans,
    detail ? (arm ? 18 : 24) : 10
  )
  const first = vec(),
    last = vec(),
    across = vec()
  return (a, joint, b) => {
    first.subVectors(joint, a)
    last.subVectors(b, joint)
    across.crossVectors(last, first).normalize()
    update((s, center, axis, along, out) => {
      const t = clamp((s - 0.799) / 0.402, 0, 1)
      if (t <= 0) center.copy(joint).addScaledVector(first, s - 1)
      else if (t >= 1) center.copy(joint).addScaledVector(last, s - 1)
      else
        center
          .copy(joint)
          .addScaledVector(first, -0.201 * (1 - t) ** 2)
          .addScaledVector(last, 0.201 * t * t)
      axis.copy(across)
      along.copy(first).lerp(last, t).normalize()
      out.crossVectors(axis, along)
      const bend = 4 * t * (1 - t)
      out.multiplyScalar(1 + 0.19 * bend)
    })
  }
}

export function shirt(parent, material, detail = true) {
  const update = panel(parent, material, jersey, detail ? 42 : 18, true)
  const q = new T.Quaternion()
  return (pose, t) => {
    const { pelvis, hipQ, chestQ, shoulders, tuck, slide } = pose
    update((s, center, axis, along, out) => {
      // The waistband stays around the hips as the upper back folds forward.
      // Concentrate the twist at the loose hem during a deep slide. The
      // printed number follows the shoulder blades without folding in half.
      const f = T.MathUtils.smoothstep(s, 0.02 - 0.21 * slide, 0.64 - 0.32 * slide)
      q.copy(hipQ).slerp(chestQ, f)
      along.set(0, 1, 0).applyQuaternion(q)
      axis.set(1, 0, 0).applyQuaternion(q)
      out
        .set(0, 0, 1)
        .applyQuaternion(q)
        .multiplyScalar(1 + 0.048 * slide * (1 - f))
      center.copy(pelvis)
      if (s < 0) center.addScaledVector(along, 0.432 * s)
      else center.lerp(shoulders, s)
      const curve = Math.sin(Math.PI * clamp(s, 0, 1))
      center.addScaledVector(out, (0.032 + 0.018 * tuck) * curve)
      center.addScaledVector(out, (0.016 + 0.005 * Math.sin(t * 11.4 + s * 24)) * clamp(1 - s * 4, 0, 1))
    })
  }
}
