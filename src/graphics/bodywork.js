import * as T from 'three'
import { geometry } from './math.js'
import { mix } from '../course.js'

// Two body styles, each a single indexed mesh. Paint, rubber, glazing,
// LED lenses, trim and spinning rims share the same draw and lighting.
const body = -1
const glass = 0x182332,
  tire = 0x13131a,
  trim = 0x20202a,
  chrome = 0xc5c4c0
const wheelbase = 1.426,
  axle = 0.338
const square = (x) => x * x
const arch = (z) => Math.sqrt(Math.max(0, 0.396 ** 2 - square(Math.abs(z) - wheelbase)))
const roundEnd = (z) => Math.max(0, Math.abs(z) - 1.93) / 0.35
const belt = (z) => 0.949 + z * 0.04 - 0.157 * square(roundEnd(z)) * (z < 0 ? 1 : 0.42)
const width = (z) =>
  0.936 + 0.035 * Math.exp(-square((Math.abs(z) - wheelbase) * 4)) - 0.106 * square(roundEnd(z))

export function bodywork(wagon) {
  const points = [],
    faces = [],
    colors = [],
    finish = [],
    uv = []
  // Surface lattice. The final channel tags local wheel coordinates for
  // vertex rotation, so the wheels do not need independent scene nodes.
  function patch(c, gloss, columns, rows, sample, wheel = 0) {
    const rgb = new T.Color(c === body ? 0xffffff : c).convertLinearToSRGB()
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= columns; i++) {
        const u = i / columns,
          v = j / rows
        const [x, y, z, ao = 1] = sample(u, v, i, j)
        const k = points.length / 3
        points.push(x, y, z)
        colors.push(rgb.r * ao, rgb.g * ao, rgb.b * ao)
        finish.push(gloss, c === body ? 1 : 0, wheel)
        uv.push(u, v)
        if (i && j) faces.push(k - columns - 2, k - columns - 1, k, k, k - 1, k - columns - 2)
      }
  }
  function tube(c, gloss, from, to, radius, scale = 1) {
    const a = new T.Vector3(...from),
      b = new T.Vector3(...to)
    const d = b.clone().sub(a).normalize()
    const n = new T.Vector3(Math.abs(d.x) > 0.9 ? 0 : 1, Math.abs(d.x) > 0.9 ? 1 : 0, 0)
      .cross(d)
      .normalize()
      .multiplyScalar(radius)
    const h = d.clone().cross(n).multiplyScalar(scale)
    const p = new T.Vector3()
    patch(c, gloss, 6, 1, (u, v) =>
      p
        .copy(a)
        .lerp(b, v)
        .addScaledVector(n, Math.cos(u * 6.283))
        .addScaledVector(h, Math.sin(u * 6.283))
        .toArray()
    )
  }

  const long = [-2.28, -2.26, -2.18, -2.09, -1.92]
  for (let side of [-1, 1]) {
    for (let i = 0; i <= 16; i++) long.push(side * wheelbase - 0.396 * Math.cos((i * Math.PI) / 16))
    if (side < 0) long.push(-0.95, -0.48, 0, 0.56, 0.95)
  }
  long.push(1.92, 2.09, 2.18, 2.26, 2.28)
  // Hood, shoulders and inset panels. The bottom contour is cut around
  // each tire instead of hiding a cylinder inside an unbroken body.
  for (const side of [-1, 1]) {
    const profile = [
      [0, 0, 1],
      [0.55, -0.008, 1],
      [0.72, 0.003, 0.98],
      [0.83, -0.005, 1],
      [0.924, -0.023, 1],
      [0.981, -0.066, 1],
      [1, -0.104, 0.86],
      [0.997, -0.127, 0.84],
      [0.993, -0.144, 1],
      [0.998, -0.174, 0.99],
      [0.983, -0.191, 0.94],
    ]
    patch(body, 0.83, long.length - 1, profile.length + 3, (u, v, i, j) => {
      const z = long[i],
        w = width(z),
        y = belt(z),
        cut = arch(z)
      const floor = cut > 0.00001 ? axle + cut : 0.178
      const [a, b, ao] =
        profile[j] ??
        [
          [0.98, mix(y - 0.191, floor, 0.58) - y, 0.83],
          [0.99, mix(y - 0.191, floor, 0.88) - y, 0.72],
          [0.98, floor - y, 0.57],
          [0.78, floor - y - 0.012, 0.21],
        ][j - profile.length]
      return [side * a * w, y + b, z, ao]
    })
    for (const sign of [-1, 1]) {
      const tireZ = sign * wheelbase
      const rimProfile = [
        [0.72, 0.142],
        [0.73, 0.316],
        [0.91, 0.338],
        [0.945, 0.33],
        [0.96, 0.301],
        [0.961, 0.228],
        [0.952, 0.219],
        [0.952, 0],
      ]
      patch(tire, 0.09, 24, rimProfile.length - 1, (u, v, i, j) => {
        const [x, r] = rimProfile[j],
          a = u * 2 * Math.PI
        return [side * x, axle + Math.cos(a) * r, tireZ + Math.sin(a) * r, 0.69 + 0.31 * v]
      })
      patch(chrome, 0.68, 24, 2, (u, v, i, j) => {
        const r = [0.204, 0.218, 0.228][j],
          a = u * 2 * Math.PI
        return [side * (0.965 - 0.007 * Math.abs(j - 1)), axle + Math.cos(a) * r, tireZ + Math.sin(a) * r]
      })
      for (let k = 0; k < 10; k++) {
        patch(
          k % 2 === 0 ? chrome : 0x626775,
          0.72,
          1,
          2,
          (u, v) => {
            const r = 0.023 + 0.184 * v,
              a = (k + 0.41 * u + 0.24 * v) * Math.PI * 0.2
            return [
              (0.968 + v * 0.006) * side,
              axle + Math.cos(a) * r,
              tireZ + Math.sin(a) * r,
              0.6 + v * 0.29,
            ]
          },
          tireZ
        )
      }
      patch(trim, 0.33, 18, 1, (u, v) => {
        const a = Math.PI * u,
          r = 0.397 + 0.018 * v
        const z = tireZ + Math.cos(a) * r
        return [side * (width(z) * 0.991), axle + Math.sin(a) * r, z]
      })
    }
    tube(trim, 0.36, [0.917 * side, 0.195, -1.03], [0.917 * side, 0.195, 1.03], 0.039)
    tube(chrome, 0.7, [0.934 * side, 0.23, -1.03], [0.934 * side, 0.23, 1.03], 0.006)
  }
  const top = wagon ? 1.57 : 1.39
  const hood = -1.22,
    trunk = wagon ? 2.02 : 1.78
  const front = -0.33,
    rear = wagon ? 1.51 : 0.985
  // Glasshouse. A cambered roof, tapered pillars and curved windscreens.
  for (const side of [-1, 1]) {
    const pane = (u, v) => {
      const z = mix(mix(hood, trunk, u), mix(front, rear, u), v)
      const x = mix(0.877, 0.676, v) + 0.021 * Math.sin(v * Math.PI) + 0.013 * Math.sin(u * Math.PI)
      return [side * x, mix(0.882 + z * 0.043, top - 0.044, v), z]
    }
    patch(glass, 0.97, 8, 4, pane)
    for (const u of [0, 0.505, 1]) {
      const inset = u === 1 ? (wagon ? 0.051 : 0.088) : u === 0 ? 0.027 : 0.018
      patch(u === 0.505 ? trim : body, 0.8, 3, 4, (a, t) => {
        const p = pane(u === 0 ? inset * a : u === 1 ? 1 - inset * (1 - a) : u + inset * (a * 2 - 1), t)
        p[0] += side * (0.009 + 0.004 * Math.sin(a * Math.PI))
        return p
      })
    }
    tube(
      chrome,
      0.94,
      [0.886 * side, 0.89 + hood * 0.043, hood],
      [0.886 * side, 0.89 + trunk * 0.043, trunk],
      0.011
    )
    tube(
      trim,
      0.55,
      [0.891 * side, 0.865 + hood * 0.043, hood],
      [0.891 * side, 0.865 + trunk * 0.043, trunk],
      0.014
    )
    for (const z of [-0.941, 0.3]) {
      tube(0x11121a, 0.09, [side * 0.925, 0.269, z], [side * 0.936, 0.853 + 0.045 * z, z], 0.006)
      const x = side * width(z + 0.97) * 1.004
      tube(
        chrome,
        0.73,
        [x, belt(z + 0.9) - 0.111, z + 0.805],
        [x, belt(z + 0.9) - 0.108, z + 0.989],
        0.018,
        0.67
      )
    }
    tube(trim, 0.35, [side * 0.85, 0.929, -0.845], [side * 1.014, 0.996, -0.81], 0.034)
    patch(body, 0.75, 12, 6, (u, v) => {
      const r = Math.sin(v * Math.PI)
      return [
        side * 1.013 + 0.146 * Math.cos(u * 6.283) * r,
        0.998 + 0.064 * Math.cos(v * Math.PI),
        -0.81 + 0.08 * Math.sin(u * 6.283) * r,
      ]
    })
    patch(glass, 0.94, 10, 5, (u, v) => {
      const r = Math.sin(v * Math.PI)
      return [
        side * 1.016 + 0.126 * Math.cos(u * 6.283) * r,
        0.998 + 0.049 * Math.cos(v * Math.PI),
        -0.768 + 0.052 * Math.sin(u * 6.283) * r,
      ]
    })
    if (wagon)
      tube(0x33313a, 0.63, [side * 0.567, top + 0.024, -0.08], [side * 0.567, top + 0.034, 1.45], 0.023)
  }
  patch(body, 0.8, 10, 6, (u, v) => {
    const x = u * 2 - 1
    return [
      x * 0.69,
      top + 0.047 * (1 - x * x) + 0.03 * Math.sin(v * Math.PI) - 0.09 * Math.pow(x, 8),
      mix(front - 0.032, rear + 0.052, v),
    ]
  })
  for (const sign of [-1, 1]) {
    const back = sign > 0
    const a = back ? trunk : hood,
      b = back ? rear : front
    function window(u, v) {
      const x = 2 * u - 1
      const z = mix(a, b, v) + sign * (1 - x * x) * (0.024 + 0.095 * (1 - v))
      return [
        x * mix(0.877, 0.676, v),
        mix(0.882 + a * 0.043, top + 0.036 - 0.076 * x * x, v) + 0.017 * Math.sin(v * Math.PI),
        z,
      ]
    }
    patch(glass, 0.96, 12, 5, window)
    for (const side of [-1, 1]) {
      patch(body, 0.89, 3, 5, (u, v) => {
        const p = window(side < 0 ? u * 0.055 : 1 - u * 0.055, v)
        p[2] += sign * (0.007 + Math.sin(Math.PI * u) * 0.011)
        return p
      })
    }
    if (back) {
      patch(0xff1906, 1.25, 4, 1, (u, v) => {
        const p = window(0.393 + u * 0.214, 0.884 + v * 0.046)
        p[2] += 0.01
        return p
      })
      tube(trim, 0.57, [-0.632, top - 0.016, rear + 0.076], [0.632, top - 0.016, rear + 0.076], 0.024, 1.5)
    }
    const z = sign * 2.28,
      h = belt(z)
    const bumper = [
      [0.136, 0.75, -0.121, 0.26],
      [0.202, 0.82, -0.054, 0.41],
      [0.25, 0.855, 0.02, 0.4],
      [0.33, 0.873, 0.029, 0.78],
      [0.39, 0.88, 0.046, 1],
      [0.463, 0.89, 0.046, 0.85],
      [0.53, 0.863, 0.022, 0.84],
      [0.548, 0.845, 0, 0.74],
      [h - 0.05, 0.846, 0, 0.88],
      [h, 0.83, -0.004, 1],
    ]
    patch(body, 0.69, 12, bumper.length - 1, (u, v, i, j) => {
      const [y, w, d, occ] = bumper[j],
        x = u * 2 - 1
      return [w * x, y, z + sign * (d + 0.012 * (1 - x * x)), occ]
    })
    // Details are conformed to the end caps, with no separate transforms.
    const strip = (color, shine, xa, xb, ya, yb, depth, slant = 0, taper = 0) => {
      patch(color, shine, 6, 1, (u, v) => [
        mix(xa, xb, u) * (1 - taper * (1 - v)),
        mix(ya, yb, v) + slant * u,
        z + sign * (depth + 0.005 * Math.sin(Math.PI * u)),
      ])
    }
    strip(trim, 0.2, -0.799, 0.799, 0.174, 0.298, 0.058, 0, 0.09)
    if (back) {
      strip(0x290e18, 0.76, -0.79, 0.79, 0.718, 0.814, 0.023)
      strip(0xb90c0b, 1.24, -0.79, 0.79, 0.786, 0.807, 0.032)
      strip(trim, 0.7, -0.302, 0.302, 0.47, 0.672, 0.061, 0, 0.037)
      strip(chrome, 0.76, -0.31, 0.31, 0.667, 0.682, 0.068)
      strip(0xbcb0a3, 2.0, -0.221, 0.221, 0.491, 0.638, 0.074)
      strip(chrome, 0.84, -0.056, 0.056, 0.838, 0.871, 0.026, 0, 0.22)
    } else {
      strip(trim, 0.4, -0.86, 0.86, 0.481, 0.713, 0.063)
      strip(tire, 0.31, -0.614, 0.614, 0.252, 0.458, 0.077, 0, -0.12)
      for (let i = 0; i < 4; i++)
        strip(0x60616a, 0.89, -0.431, 0.431, 0.511 + i * 0.054, 0.524 + i * 0.054, 0.077)
      strip(0xccc6c4, 2.0, -0.218, 0.218, 0.317, 0.439, 0.092)
      strip(chrome, 0.88, -0.062, 0.062, 0.561, 0.624, 0.088, 0, 0.19)
    }
    for (const side of [-1, 1]) {
      const near = side * 0.48,
        far = side * 0.853
      if (back) {
        strip(0x650d11, 0.83, 0.39 * side, far, 0.611, 0.789, 0.049, 0.028)
        strip(0xff230b, 1.4, 0.435 * side, 0.83 * side, 0.736, 0.78, 0.059, 0.025)
        strip(0xff1b0a, 1.3, 0.58 * side, 0.83 * side, 0.656, 0.685, 0.06, 0.024)
        strip(0xff270c, 1.41, 0.786 * side, 0.83 * side, 0.676, 0.798, 0.068)
        strip(0xcb280e, 1.13, 0.56 * side, 0.763 * side, 0.379, 0.402, 0.073)
        strip(0x8a8178, 0.76, 0.504 * side, 0.752 * side, 0.2, 0.253, 0.068)
        strip(0x141218, 0.09, 0.518 * side, 0.739 * side, 0.208, 0.246, 0.078)
      } else {
        strip(0x727984, 0.98, near, 0.835 * side, 0.542, 0.664, 0.075, 0.035)
        strip(0xffebc8, 1.63, near, 0.837 * side, 0.604, 0.658, 0.084, 0.036)
        strip(0xfff7ea, 1.4, 0.65 * side, 0.837 * side, 0.563, 0.589, 0.087, 0.033)
        strip(0xff912a, 1.3, 0.824 * side, far, 0.579, 0.701, 0.095)
        strip(tire, 0.32, 0.656 * side, 0.829 * side, 0.28, 0.437, 0.08)
      }
    }
  }
  const mesh = geometry(points, faces, uv, colors)
  mesh.setAttribute('finish', new T.Float32BufferAttribute(finish, 3))
  return mesh
}
