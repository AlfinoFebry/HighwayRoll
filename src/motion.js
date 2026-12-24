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
