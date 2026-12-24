import * as T from 'three'
import { group, add, box } from './math.js'
import { loft } from './tailor.js'
import { batch } from './gear.js'

// A remote athlete always uses the same articulated rig, even at the
// horizon. Simplify hardware and stitching, never replace a moving pose.
function wheel(parent, m, x, z, inline) {
  const w = add(
    parent,
    new T.CylinderGeometry(0.046, 0.046, inline ? 0.034 : 0.066, 10),
    inline ? m.rubber : m.wheel,
    x,
    0.047,
    z
  )
  w.rotation.z = Math.PI / 2
}
export function raceBoard(parent, m) {
  const b = group(parent)
  box(b, m.rubber, 0, 0.105, 0, 0.24, 0.022, 1.08)
  for (const s of [-1, 1]) {
    box(b, m.rubber, 0, 0.13, s * 0.55, 0.19, 0.021, 0.085).rotation.x = -s * 0.31
    box(b, m.silver, 0, 0.053, s * 0.42, 0.23, 0.037, 0.029)
    for (const x of [-0.12, 0.12]) wheel(b, m, x, s * 0.42, false)
  }
  batch(b)
  return b
}
export function raceBoot(parent, m, inline) {
  const boot = group(parent)
  add(
    boot,
    loft(
      [
        [0, 0.058, 0.157, -0.034],
        [0.035, 0.063, 0.16, -0.034],
      ],
      12,
      0,
      0.73
    ),
    m.white
  )
  add(
    boot,
    loft(
      [
        [0.033, 0.063, 0.158, -0.034],
        [0.074, 0.062, 0.149, -0.026],
        [0.119, 0.059, 0.091],
        [0.162, 0.058, 0.064],
        [0.167, 0.01, 0.01],
      ],
      12,
      0,
      0.8
    ),
    m.rubber
  )
  box(boot, m.color, 0, 0.085, 0.106, 0.069, 0.031, 0.023)
  if (inline) {
    const base = group(boot, 0, -0.096, 0)
    box(base, m.silver, 0, 0.067, -0.027, 0.03, 0.05, 0.32)
    for (let i = 0; i < 4; i++) wheel(base, m, 0, -0.16 + i * 0.09, true)
  }
  batch(boot)
  return boot
}
export function raceGlove(parent, m) {
  const hand = group(parent)
  const shell = add(hand, new T.SphereGeometry(1, 9, 6), m.rubber, 0, -0.071, 0)
  shell.scale.set(0.052, 0.103, 0.043)
  box(hand, m.white, 0, -0.094, -0.043, 0.063, 0.058, 0.023)
  batch(hand)
  return hand
}
