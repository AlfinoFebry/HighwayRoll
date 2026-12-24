export const LENGTH = 3200
export const COURSE = 'Sunset Pass'
export const EDGE = 5.55
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
export const mix = (a, b, t) => a + (b - a) * t
export const damp = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt))

export function rng(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

// Distance in metres along the route. Negative Z is downhill, +X faces the sea.
// Integrate unit tangents once so bends never stretch the speed or lane markings.
// Each key is a distance and a tangent angle, in radians. Run-outs leave
// room to straighten up before a jump. The most technical section is the
// double switchback at the overlook, followed by a fast run by the bay.
const keys = [
  [-150, 0],
  [8, 0],
  [74, -0.48],
  [164, 0.74],
  [246, 0.82],
  [343, -0.86],
  [396, -0.86],
  [476, 0.57],
  [571, 0.69],
  [652, -0.52],
  [727, 0.41],
  [820, 0.72],
  [918, -1.04],
  [985, -0.96],
  [1086, 0.97],
  [1210, 0.84],
  [1326, -0.68],
  [1388, -0.61],
  [1454, 0.41],
  [1520, -0.58],
  [1624, -0.97],
  [1735, 1.18],
  [1816, 1.12],
  [1931, -1.08],
  [2018, -0.9],
  [2135, 0.65],
  [2258, 0.75],
  [2339, -0.78],
  [2432, -0.66],
  [2523, 0.78],
  [2610, 0.66],
  [2685, -0.57],
  [2760, 0.27],
  [2860, 0.4],
  [2940, -0.85],
  [3015, -0.9],
  [3106, 0.56],
  [3240, 0.29],
  [3850, 0.29],
]
const points = []
let x = 0,
  y = 0,
  z = 0,
  k = 1
for (let s = -150; s <= 3800; s++) {
  while (s > keys[k][0]) k++
  const [a, ha] = keys[k - 1],
    [b, hb] = keys[k]
  const t = (s - a) / (b - a)
  const heading = mix(ha, hb, (1 - Math.cos(t * Math.PI)) * 0.5)
  const grade = 0.071 + 0.035 * Math.sin(s * 0.014 + 0.6) + 0.019 * Math.sin(s * 0.039)
  const curvature = ((hb - ha) * Math.PI * Math.sin(Math.PI * t)) / (2 * (b - a))
  const bank = -clamp(curvature * 3.1, -0.09, 0.09)
  points.push({ x, y, z, heading, grade, bank, curvature })
  const mid = heading + 0.5 * curvature
  x += Math.sin(mid)
  y -= grade
  z -= Math.cos(mid)
}

export function road(s, lane = 0, height = 0) {
  const u = clamp(s + 150, 0, points.length - 1.001),
    i = Math.floor(u),
    f = u - i
  const a = points[i],
    b = points[i + 1]
  const heading = mix(a.heading, b.heading, f),
    bank = mix(a.bank, b.bank, f)
  return {
    x: mix(a.x, b.x, f) + Math.cos(heading) * lane,
    y: mix(a.y, b.y, f) + height + bank * lane,
    z: mix(a.z, b.z, f) + Math.sin(heading) * lane,
    heading,
    grade: mix(a.grade, b.grade, f),
    bank,
    curvature: mix(a.curvature, b.curvature, f),
  }
}

export const ramps = [
  [178, 2.35],
  [353, -3.75],
  [496, 3.8],
  [744, 1.7],
  [924, -3.6],
  [1110, 2.15],
  [1336, -2.1],
  [1538, 3.8],
  [1751, -2.5],
  [1945, 2.4],
  [2170, -3.6],
  [2350, 3.1],
  [2538, -3.6],
  [2781, 2.3],
  [2954, -2.25],
  [3120, 1.45],
]
export const rampLength = 5.8,
  rampHeight = 0.85,
  rampHalfWidth = 1.16

// Both peers and the host can recover vehicle positions from race time alone.
export const traffic = []
for (let i = 0; i < 19; i++) {
  traffic.push({
    start: 186 + i * 349,
    v: -15.5,
    lane: -2.45 - (i % 3) * 0.33,
    model: i % 4,
  })
  if (i < 9)
    traffic.push({
      start: 44 + i * 237,
      v: 13.25,
      lane: 2.2 + (i % 3) * 0.54,
      model: (i + 1) % 4,
    })
}
export const vehicleAt = (car, time) => car.start + car.v * time

// Cars and collision tests follow the same smooth line around launch ramps.
export function trafficLane(car, s) {
  for (const [end, x] of ramps) {
    if (x * car.lane < 0) continue
    const d = Math.max(0, s - end, end - rampLength - s)
    if (d > 36) continue
    const blend = clamp((36 - d) / 31, 0, 1)
    const room = rampHalfWidth + 1.21
    const target = x + Math.sign(x) * (Math.abs(x) > 3 ? -room : room)
    return mix(car.lane, target, blend * blend * (3 - 2 * blend))
  }
  return car.lane
}

// A warning describes the apex, so its position is independent of frame rate.
export const corners = []
for (let i = 1; i < keys.length; i++) {
  const [start, from] = keys[i - 1],
    [end, to] = keys[i]
  const peak = ((to - from) * Math.PI) / (2 * (end - start))
  if (Math.abs(peak) < 0.016) continue
  const apex = (start + end) / 2
  corners.push({
    apex,
    direction: Math.sign(peak),
    tight: Math.abs(peak) >= 0.025,
    speed: Math.sqrt(32 / Math.abs(peak)),
  })
}
