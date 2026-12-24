import * as T from 'three'
import { road, rng } from '../course.js'
import { vec, glow } from './math.js'

// A fixed-size line buffer renders both the truck spray and the slide pucks.
// Each particle follows a world-space ballistic path, independent of frame rate.
export function spray(scene, map) {
  const count = 240,
    rand = rng(1917)
  const particles = Array.from({ length: count }, () => ({ p: vec(), v: vec(), life: 0, hot: false }))
  const positions = new T.BufferAttribute(new Float32Array(count * 6), 3).setUsage(T.DynamicDrawUsage)
  const colors = new T.BufferAttribute(new Float32Array(count * 6), 3).setUsage(T.DynamicDrawUsage)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', positions)
  geo.setAttribute('color', colors)
  const line = new T.LineSegments(
    geo,
    new T.LineBasicMaterial({
      transparent: true,
      vertexColors: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      fog: false,
    })
  )
  line.frustumCulled = false
  scene.add(line)
  const spark = glow(scene, map, 0xff8621, 0, 0, 0, 0.51, 0.28)
  let index = 0,
    credit = 0
  return (r, rider, dt, visible) => {
    const hot = (Math.abs(r.drift) > 0.51 && rider.tip.y < 0.062) || r.scrape > 0
    const emit = visible && !r.height && !r.ramp && r.speed > 4.8
    const origin = road(r.s, r.x, 0.04)
    const spot = vec().copy(rider.tip).applyQuaternion(rider.anchor.quaternion)
    const dx = r.scrape ? Math.sign(r.x) * 0.24 : spot.x
    const dz = r.scrape ? 0 : spot.z
    spark.visible = emit && hot
    spark.position.set(origin.x + dx, origin.y + (r.scrape ? 0 : spot.y), origin.z + dz)
    spark.material.opacity = rand() * 0.42 + 0.48
    credit = emit ? Math.min(41, credit + dt * (hot ? 430 : r.speed * 2.4)) : 0
    while (credit >= 1) {
      credit--
      const a = particles[index++ % count]
      a.p.copy(hot ? spark.position : road(r.s - 0.39, r.x + (rand() - 0.5) * 0.29, 0.042))
      const v = rand() * r.speed * (hot ? 0.57 : 0.12)
      a.v.set(
        -Math.sin(origin.heading) * v + (rand() - 0.5) * 2,
        rand() * (hot ? 1.95 : 0.88),
        Math.cos(origin.heading) * v
      )
      a.life = rand() * 0.119 + (hot ? 0.052 : 0.048)
      a.hot = hot
    }
    let i = 0
    for (const a of particles) {
      if (a.life <= 0) continue
      a.life -= dt
      a.p.addScaledVector(a.v, dt)
      a.v.y -= dt * 12
      const { x, y, z } = a.p
      const l = a.hot ? 0.021 : 0.014
      positions.setXYZ(i, x, y, z)
      positions.setXYZ(i + 1, x + a.v.x * l, y + a.v.y * l, z + a.v.z * l)
      const f = Math.max(0, a.life) * 7
      if (a.hot) {
        colors.setXYZ(i, 1, f * 0.9, f * 0.41)
        colors.setXYZ(i + 1, f * 0.82, f * 0.13, 0.004)
      } else {
        colors.setXYZ(i, 0.26 * f, 0.22 * f, 0.185 * f)
        colors.setXYZ(i + 1, 0.07 * f, 0.075 * f, 0.08 * f)
      }
      i += 2
    }
    geo.setDrawRange(0, i)
    line.visible = visible && i > 0
    if (line.visible) positions.needsUpdate = colors.needsUpdate = true
  }
}
