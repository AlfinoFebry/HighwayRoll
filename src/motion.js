import { clamp, mix } from './course.js'

// World yaw remains continuous across a spin, even when the simulation
// trades an accumulated angle for its landing residual at touchdown.
export function heading(r) {
  const f = clamp(r.land / 0.32, 0, 1)
  return r.spin + r.landingTurn * f * f * (3 - 2 * f)
}
export function rotationBetween(a, b) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a))
}

const ease = (x, lo, hi) => {
  const t = clamp((x - lo) / (hi - lo), 0, 1)
  return t * t * (3 - 2 * t)
}
// A drafting rider can pass directly between the lens and the player.
// Keep them visible beside us, fade only the part of the approach that
// obstructs our view, and never feed visibility back to simulation.
export function peerVisibility(me, peer, cameraX) {
  const behind = me.s - peer.s
  const center = mix(me.x, cameraX, clamp(behind / 3.9, 0, 1))
  const beside = ease(Math.abs(peer.x - center), 0.35, 0.86)
  const above = ease(Math.abs(peer.height + peer.ramp - me.height - me.ramp), 0.82, 1.67)
  const occlusion = ease(behind, 0.09, 0.95) * (1 - beside) * (1 - above)
  return (1 - occlusion) * (1 - ease(behind, 1.98, 3.1)) * (1 - ease(-behind, 101, 120))
}

const fields = [
  's',
  'x',
  'speed',
  'lateral',
  'tuck',
  'drift',
  'lean',
  'height',
  'ramp',
  'vy',
  'brake',
  'spinRate',
]
// A render sample must never be fed back to physics or score calculation.
export function rideFrame(previous, current, alpha) {
  if (current.finish || !previous) return current
  const frame = { ...current }
  for (const key of fields) frame[key] = mix(previous[key], current[key], alpha)
  const start = heading(previous)
  frame.yaw = start + rotationBetween(start, heading(current)) * alpha
  return frame
}
