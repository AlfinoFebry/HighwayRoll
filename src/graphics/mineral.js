import * as T from 'three'
import { rng, clamp } from '../course.js'

// One tile of fractured, stratified stone. Warp a cell field by the base
// terrain noise, then pack the relief gradient, albedo and crevice mask.
export function stoneTile(noise) {
  const { width: n, data } = noise.image
  const rand = rng(906)
  const tile = new Uint8Array(n * n * 4)
  const height = new Float32Array(n * n)
  const count = 10
  const cells = []
  for (let i = 0; i < count ** 2; i++) cells.push([rand() * 0.84 + 0.08, rand() * 0.84 + 0.08, rand()])
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = y * n + x,
        i = k * 4
      const base = data[i] / 255,
        ridge = data[i + 3] / 255,
        grain = data[i + 1] / 255 - 0.5
      const u = (x * count) / n + 0.52 * base + 0.14 * ridge
      const v = (y * count) / n + 0.36 * ridge + 0.86 * base
      const ix = Math.floor(u),
        iy = Math.floor(v)
      let a = 9,
        b = 9,
        t = 0
      for (let cy = iy - 1; cy <= iy + 1; cy++)
        for (let cx = ix - 1; cx <= ix + 1; cx++) {
          const c = cells[((cy + count) % count) * count + ((cx + count) % count)]
          const dx = cx + c[0] - u,
            dy = cy + c[1] - v
          const d = dx * dx + dy * dy
          if (d < a) {
            b = a
            a = d
            t = c[2]
          } else if (d < b) b = d
        }
      const seam = clamp((Math.sqrt(b) - Math.sqrt(a)) / 0.158, 0, 1)
      const chip = Math.sin(35 * ridge + 18 * base)
      height[k] = 0.52 * base - 0.33 * ridge + 0.021 * chip + seam * (0.04 + 0.107 * t) + grain * 0.079
      const surface = 0.48 + 0.54 * (base - 0.5) + 0.29 * (t - 0.5) + grain * 0.5 + chip * 0.049
      tile[i + 2] = clamp(surface * (0.53 + 0.47 * seam) * 255, 0, 255)
      tile[i + 3] = seam * 255
    }
  const mask = n - 1
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const k = y * n + x
      const dx = height[y * n + ((x - 1) & mask)] - height[y * n + ((x + 1) & mask)]
      const dy = height[((y - 1) & mask) * n + x] - height[((y + 1) & mask) * n + x]
      tile[k * 4] = clamp(128 + dx * 704, 0, 255)
      tile[k * 4 + 1] = clamp(128 + dy * 704, 0, 255)
    }
  const tex = new T.DataTexture(tile, n, n)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}
