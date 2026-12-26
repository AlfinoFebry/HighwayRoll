import { clamp, mix } from '../course.js'
import { sun } from './math.js'

export function cliff(s) {
  return 11.5 + 4.8 * Math.sin(0.022 * s + 1) + 3.7 * Math.cos(0.041 * s) + 1.7 * Math.sin(0.118 * s)
}

// Project the crest into the sun's vertical plane. This is a one-time,
// soft visibility field, even on low settings. The moving shadow map can
// then spend all its resolution on the rider, vehicles and nearby props.
export function exposureField({ road, length }) {
  const horizon = []
  const lateral = (p) => -sun.z * p.x + sun.x * p.z
  const reach = (p) => sun.x * p.x + sun.z * p.z
  const altitude = (p) => p.y - (reach(p) * sun.y) / (sun.x ** 2 + sun.z ** 2)
  for (let s = -80; s < length + 520; s += 2) {
    const p = road(s, -13.2, cliff(s) * 0.93)
    horizon.push({ x: lateral(p), z: reach(p), y: altitude(p) })
  }
  function measure(p, s) {
    const x = lateral(p),
      z = reach(p),
      y = altitude(p)
    const k = Math.floor((s + 80) / 2)
    let shadow = 0
    for (let i = k - 1; i < k + 94; i++) {
      const a = horizon[i],
        b = horizon[i + 1]
      if (a.z <= z) continue
      const dx = Math.max(0, Math.min(a.x, b.x) - x, x - Math.max(a.x, b.x))
      if (dx > 2.8) continue
      const value = clamp((0.5 * (a.y + b.y) - y + 1.15) * 0.32, 0, 1) * (1 - dx / 2.8)
      shadow = Math.max(value, shadow)
      if (shadow >= 1) break
    }
    return 1 - shadow * shadow * (3 - 2 * shadow)
  }
  const center = []
  for (let i = 0; i < length + 5; i++) center.push(measure(road(i), i))
  return {
    measure,
    at(s) {
      const d = clamp(s, 0, length),
        i = Math.floor(d)
      return mix(center[i], center[i + 1], d - i)
    },
  }
}
