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

export const rampLength = 5.8,
  rampHeight = 0.85,
  rampHalfWidth = 1.16

export const vehicleAt = (car, time) => car.start + car.v * time

// Integrate unit tangents once per route. Each room keeps a reference to its
// own course so switching maps never changes another race in progress.
function buildCourse({ id, name, length, keys, slope, ramps, leftHand = false }) {
  const points = []
  let x = 0,
    y = 0,
    z = 0,
    k = 1
  for (let s = -150; s <= length + 600; s++) {
    while (s > keys[k][0]) k++
    const [a, ha] = keys[k - 1],
      [b, hb] = keys[k]
    const t = (s - a) / (b - a)
    const heading = mix(ha, hb, (1 - Math.cos(t * Math.PI)) * 0.5)
    const grade = slope(s)
    const curvature = ((hb - ha) * Math.PI * Math.sin(Math.PI * t)) / (2 * (b - a))
    const bank = -clamp(curvature * 3.1, -0.09, 0.09)
    points.push({ x, y, z, heading, grade, bank, curvature })
    const mid = heading + 0.5 * curvature
    x += Math.sin(mid)
    y -= grade
    z -= Math.cos(mid)
  }

  // At the inside rail, each metre along the center line takes fewer metres
  // of actual travel. Bound the shortest possible path over every bend.
  const minimumPathRatio = points.reduce((ratio, p) => Math.min(ratio, 1 - EDGE * Math.abs(p.curvature)), 1)

  function road(s, lane = 0, height = 0) {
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

  // Both peers and the host can recover vehicle positions from race time alone.
  const traffic = []
  const side = leftHand ? -1 : 1
  for (let i = 0; i < 19; i++) {
    traffic.push({
      start: (leftHand ? 252 : 186) + i * (leftHand ? 317 : 349),
      v: -15.5,
      lane: side * (-2.45 - (i % 3) * 0.33),
      model: i % 4,
    })
    if (i < 9)
      traffic.push({
        start: (leftHand ? 83 : 44) + i * (leftHand ? 269 : 237),
        v: 13.25,
        lane: side * (2.2 + (i % 3) * 0.54),
        model: (i + 1) % 4,
      })
  }

  // Cars and collision tests follow the same smooth line around launch ramps.
  function trafficLane(car, s) {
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
  const corners = []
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

  return { id, name, length, road, minimumPathRatio, ramps, traffic, trafficLane, corners }
}

// Keys give distance in metres and tangent angle in radians. Negative Z is
// downhill, +X faces the water. Leave a run-out before each launch ramp.
export const sunset = buildCourse({
  id: 'sunset',
  name: 'Sunset Pass',
  length: 3200,
  slope: (s) => 0.071 + 0.035 * Math.sin(s * 0.014 + 0.6) + 0.019 * Math.sin(s * 0.039),
  keys: [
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
  ],
  ramps: [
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
  ],
})

// A gentler introduction through the gates, a chain of switchbacks above
// the lake and a final fast sweep down to the shrine approach.
export const sakura = buildCourse({
  id: 'sakura',
  name: 'Sakura Ridge',
  length: 2800,
  leftHand: true,
  slope: (s) => 0.081 + 0.029 * Math.sin(s * 0.011 - 0.76) + 0.024 * Math.cos(s * 0.032 + 0.57),
  keys: [
    [-150, 0],
    [34, 0],
    [103, 0.82],
    [164, 0.76],
    [259, -0.72],
    [326, -0.63],
    [401, 0.6],
    [482, -0.43],
    [553, -0.52],
    [642, 1.04],
    [720, 0.97],
    [833, -1.12],
    [896, -1.03],
    [1014, 1.13],
    [1106, 1.02],
    [1196, -0.44],
    [1262, -0.38],
    [1332, 0.57],
    [1402, -0.53],
    [1492, -0.79],
    [1595, 0.97],
    [1658, 0.84],
    [1742, -0.46],
    [1812, -0.59],
    [1888, 0.84],
    [1968, 0.73],
    [2074, -1.18],
    [2136, -1.07],
    [2252, 1.04],
    [2341, 0.91],
    [2426, -0.52],
    [2501, 0.52],
    [2575, 0.52],
    [2650, -0.69],
    [2730, 0.23],
    [2790, 0.24],
    [3450, 0.24],
  ],
  ramps: [
    [118, -2.25],
    [280, 3.7],
    [503, -3.65],
    [662, 2.3],
    [851, 3.8],
    [1035, -1.65],
    [1210, 2.2],
    [1427, -3.8],
    [1615, 2.35],
    [1767, -3.65],
    [1915, 3.75],
    [2097, -2.2],
    [2281, 3.65],
    [2527, -1.8],
    [2741, 2.25],
  ],
})

export const courses = [sunset, sakura]
export const courseById = (id) => courses.find((course) => course.id === id)

// Default route for existing tools and single-course callers.
export const {
  name: COURSE,
  length: LENGTH,
  road,
  minimumPathRatio,
  ramps,
  traffic,
  trafficLane,
  corners,
} = sunset
