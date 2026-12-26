import { test } from 'node:test'
import assert from 'node:assert/strict'
import { heading, rideFrame, rotationBetween, peerVisibility } from '../src/motion.js'
import { riderMotion } from '../src/graphics/pose.js'
import { STEP, createRider, step, emptyInput } from '../src/simulation.js'

test('a rear rider cannot obscure the camera, while a rival beside us stays visible', () => {
  const r = { ...createRider(), s: 68 }
  const peer = { ...r, s: 67 }
  assert.equal(peerVisibility(r, peer, r.x), 0)
  assert.equal(peerVisibility(r, { ...peer, x: r.x + 1 }, r.x), 1)
  assert.equal(peerVisibility(r, { ...peer, s: 70 }, r.x), 1)
  assert.equal(peerVisibility(r, { ...peer, height: 2 }, r.x), 1)
  let last = 0
  for (let i = 0; i <= 100; i++) {
    const next = peerVisibility(r, { ...peer, s: r.s - 1 + i / 100 }, r.x)
    assert.ok(next >= last && next - last < 0.02)
    last = next
  }
  assert.equal(last, 1)
})

test('120 Hz camera samples advance evenly without modifying the 60 Hz simulation', () => {
  const a = createRider()
  const b = { ...a }
  step(b, { ...emptyInput(), tuck: true }, 0)
  const copy = { ...b }
  const mid = rideFrame(a, b, 0.5)
  assert.ok(mid.s > a.s && mid.s < b.s)
  assert.ok(Math.abs(mid.s - a.s - (b.s - mid.s)) < 1e-10)
  mid.s = -1
  assert.deepEqual(b, copy)
  assert.equal(a.s, 0)
})

test('touchdown never interpolates backwards through a whole rotation', () => {
  for (const dir of [-1, 1]) {
    const a = { ...createRider(), spin: dir * 6.19, height: 0.02, vy: -4, air: 0.76 }
    const b = { ...a }
    step(b, emptyInput(), 1)
    assert.equal(b.height, 0)
    const mid = rideFrame(a, b, 0.5)
    assert.ok(Math.abs(mid.yaw - a.spin) < 0.1)
    assert.ok(Math.abs(rotationBetween(heading(a), heading(b))) < 0.1)
    assert.ok(Math.abs(mid.height - 0.01) < 1e-8)
  }
})

test('half-turn recovery stays below the peak rotation rate of a jump', () => {
  const state = { ...createRider(), land: 0.32, landingTurn: Math.PI }
  const filter = riderMotion()
  let angle = filter(state, 0).yaw
  for (let i = 1; i < 72; i++) {
    state.land = Math.max(0, state.land - STEP)
    const next = filter(state, i * STEP).yaw
    assert.ok(Math.abs(next - angle) <= 8.6 * STEP + 1e-7)
    angle = next
  }
  assert.ok(Math.abs(angle) < 1e-6)
})
