import { clamp, EDGE } from './course.js'
import { TOP_SPEED } from './simulation.js'

// Resolve a pair in road coordinates. Riders take up less room across the
// lane than along it. A slide turns the board broadside.
function contact(a, b) {
  const left = a.r,
    right = b.r
  const dx = right.x - left.x,
    ds = right.s - left.s
  if (Math.abs(dx) > 1.2 || Math.abs(ds) > 1.25) return false
  const vertical = left.height + left.ramp - right.height - right.ramp
  if (Math.abs(vertical) > 1.1) return false

  const slide = Math.abs(left.drift) + Math.abs(right.drift)
  const width = 0.72 + 0.17 * slide
  const length = 1.21 - (Number(!!a.inline) + Number(!!b.inline)) * 0.12 - 0.1 * slide
  const x = dx / width,
    s = ds / length
  const squared = x * x + s * s
  if (squared >= 0.99999) return false

  // Treat coincident riders as a side contact, breaking exact ties by slot.
  const norm = Math.sqrt(squared)
  const sideOnly = norm <= 1e-5 || Math.max(left.s, right.s) < length
  const nx = sideOnly ? Math.sign(dx) || (a.slot < b.slot ? 1 : -1) : x / norm
  const ns = sideOnly ? 0 : s / norm
  const penetration = sideOnly ? Math.sqrt(1 - s * s) - Math.abs(x) : 1 - norm
  const side = nx * penetration * width
  // If a rider is pinned to the rail, give the free rider the unused part.
  const before = left.x
  left.x = clamp(left.x - side * 0.5, -EDGE, EDGE)
  const target = right.x + side + left.x - before
  right.x = clamp(target, -EDGE, EDGE)
  left.x = clamp(left.x + right.x - target, -EDGE, EDGE)
  // Move only the trailing rider back. A shove cannot skip a ramp or
  // manufacture a finish. The leader receives a small velocity impulse.
  const rear = ns < 0 ? right : left
  rear.s = Math.max(0, rear.s - Math.abs(ns) * penetration * length)

  const closing = nx * (left.lateral - right.lateral) + ns * (left.speed - right.speed)
  if (closing > 0) {
    const shove = nx * Math.min(8, closing * 0.59)
    const transfer = ns * closing * 0.52
    left.lateral = clamp(left.lateral - shove, -14, 14)
    right.lateral = clamp(right.lateral + shove, -14, 14)
    left.speed = clamp(left.speed - transfer, 4.5, TOP_SPEED)
    right.speed = clamp(right.speed + transfer, 4.5, TOP_SPEED)
    if (closing > 1.25) left.bump = right.bump = 0.34
  }
  return true
}

// Up to 15 pairs in a full room. Iterate only when somebody is touching.
// Missing, disconnected and finished riders have no physical presence.
export function resolveContacts(riders) {
  const active = riders.filter((p) => p.online && !p.r.finish)
  for (let pass = 0; pass < 40; pass++) {
    let touching = false
    for (let i = 0; i < active.length - 1; i++) {
      for (let j = i + 1; j < active.length; j++) {
        if (contact(active[i], active[j])) touching = true
      }
    }
    if (!touching || active.length <= 2) break
  }
}
