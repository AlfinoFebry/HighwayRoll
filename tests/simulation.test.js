import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  LENGTH,
  courses,
  sakura,
  road,
  EDGE,
  ramps,
  vehicleAt,
  traffic,
  corners,
  rampLength,
  rampHalfWidth,
} from '../src/course.js'
import { STEP, step, createRider, emptyInput } from '../src/simulation.js'

function ride(r, seconds, control = {}, start = 0) {
  const keys = { ...emptyInput(), ...control }
  for (let i = 0; i < seconds * 60; i++) step(r, keys, start + i * STEP)
  return r
}

for (const { name, length: LENGTH, road, ramps, traffic, trafficLane, corners } of courses)
  test(name + ' descends continuously with parallel lanes and clear ramps', () => {
    let peak = 0
    for (let i = 0; i < LENGTH; i++) {
      const a = road(i),
        b = road(i + 1),
        offset = road(i, 4)
      assert.ok(b.y < a.y)
      assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 1) < 1e-6)
      assert.ok(Math.abs(Math.hypot(a.x - offset.x, a.z - offset.z) - 4) < 1e-6)
      assert.ok(Math.abs(a.heading - b.heading) < 0.032)
      assert.ok(Math.abs(a.bank - b.bank) < 0.004)
      peak = Math.max(peak, Math.abs(a.curvature))
    }
    assert.ok(1 / peak > 31 && 1 / peak < 36)
    assert.ok(corners.length >= 16 && corners.filter((c) => c.tight).length >= 6)
    for (const [s, x] of ramps) {
      assert.ok(Math.abs(x) + 1 < EDGE)
      assert.ok(s > 5 && s < LENGTH)
      assert.ok(Math.abs(road(s).curvature) < 0.008)
      for (const car of traffic)
        for (let t = s - rampLength; t <= s + 0.2; t += 0.5) {
          assert.ok(Math.abs(x - trafficLane(car, t)) > rampHalfWidth + 1)
          assert.ok(Math.abs(trafficLane(car, t)) < 5)
        }
    }
  })

test('Sakura Ridge traffic keeps left and the same inputs produce the same full solo ride', () => {
  for (const car of sakura.traffic) assert.ok(car.v * car.lane < 0)
  const input = { ...emptyInput(), tuck: true }
  const run = () => {
    const r = createRider()
    for (let i = 0; i < 60 * 220 && !r.finish; i++) step(r, input, i * STEP, STEP, sakura)
    return r
  }
  const first = run()
  assert.equal(first.s, sakura.length)
  assert.ok(first.finish > 60 && first.finish < 220)
  assert.deepEqual(run(), first)
})

test('repeatable runs reach the line in both stances and freeze their time', () => {
  for (const tuck of [false, true]) {
    const r = ride(createRider(), 270, { tuck })
    assert.equal(r.s, LENGTH)
    assert.ok(r.finish > 90 && r.finish < 220)
    const duplicate = ride(createRider(), 270, { tuck })
    assert.deepEqual(r, duplicate)
    const done = { ...r }
    ride(r, 1, { jump: true })
    assert.deepEqual(done, r)
  }
})
test('tuck increases roll speed and braking slows the rider', () => {
  const fast = ride(createRider(), 4, { tuck: true })
  const slow = ride(createRider(), 4)
  assert.ok(fast.speed > slow.speed)
  const initial = fast.speed
  ride(fast, 1, { brake: true }, 4)
  assert.ok(fast.speed < initial)
})
test('holding jump does not auto-repeat, releasing and landing builds a combo', () => {
  const r = ride(createRider(), 1.5, { jump: true })
  assert.equal(r.height, 0)
  assert.equal(r.combo, 1)
  assert.equal(r.score, 80)
  ride(r, 0.2, {}, 1.5)
  ride(r, 1, { jump: true, turn: -1 }, 1.7)
  assert.equal(r.combo, 2)
  assert.match(r.event, /spin/)
  assert.ok(r.score > 400)
  // Isolate expiry from a close call with the first oncoming car.
  ride(r, 4, { brake: true }, 2.7)
  assert.equal(r.combo, 0)
})
test('ramps launch from the lip, and missed ramps leave wheels on the road', () => {
  const [s, x] = ramps[0]
  const r = Object.assign(createRider(), { s: s - 0.1, x, speed: 21 })
  const other = { ...r, x: -x }
  step(r, emptyInput(), 1)
  step(other, emptyInput(), 1)
  assert.ok(r.height > 0.85 && r.vy > 5)
  assert.equal(other.height, 0)
})
test('drifting, rail impacts and cars have distinct scoring consequences', () => {
  const r = Object.assign(createRider(), { speed: 20 })
  ride(r, 0.54, { turn: -1, slide: true })
  step(r, emptyInput(), 0.55)
  assert.equal(r.event, 'Drift')
  assert.ok(r.score > 0)
  r.x = EDGE
  r.lateral = 5
  step(r, { ...emptyInput(), turn: 1 }, 0.57)
  assert.ok(r.scrape > 0 && r.speed < 17)
  assert.equal(r.combo, 0)
  for (const car of traffic.slice(0, 2)) {
    const state = Object.assign(createRider(), { s: vehicleAt(car, 2) - 0.045, x: car.lane, speed: 22 })
    const near = { ...state, x: car.lane + 1.68 }
    step(state, emptyInput(), 2)
    assert.ok(state.hit && state.speed < 10)
    step(near, emptyInput(), 2)
    assert.equal(near.event, 'Close call')
  }
})
test('finish time interpolates inside the last fixed step and ignores score', () => {
  const a = Object.assign(createRider(), { s: LENGTH - 0.145, speed: 24 })
  const b = { ...a, score: 9999 }
  for (const r of [a, b]) step(r, emptyInput(), 110)
  assert.equal(a.finish, b.finish)
  assert.ok(a.finish > 110 && a.finish < 110 + STEP)
})

test('an anticipatory line with powerslides beats holding tuck, even using digital steering', () => {
  const pilot = createRider()
  const controls = { ...emptyInput(), tuck: true }
  let peak = 0,
    scrapes = 0
  for (let tick = 0; tick < 120 * 60 && !pilot.finish; tick++) {
    if (tick % 6 === 0) {
      const at = pilot.s + Math.max(1, pilot.speed * 0.17)
      const pull = ((road(at + 5).heading - road(at).heading) / 5) * pilot.speed ** 2
      const steer = (pull * 0.29 - pilot.x * 1.75 - pilot.lateral * 0.17) / 8.75
      controls.turn = Math.abs(steer) > 0.4 ? Math.sign(steer) : 0
      const bend = (road(at + pilot.speed * 0.62).heading - road(at).heading) / (pilot.speed * 0.62)
      controls.slide = Math.sign(bend) === controls.turn && Math.abs(bend) * pilot.speed ** 2 > 24
    }
    const before = pilot.scrape
    step(pilot, controls, tick * STEP)
    if (pilot.scrape > before) scrapes++
    peak = Math.max(peak, pilot.speed)
    assert.ok(Math.abs(pilot.x) <= EDGE)
  }
  const flat = ride(createRider(), 240, { tuck: true })
  assert.ok(pilot.finish > 0 && pilot.finish < flat.finish * 0.84)
  assert.ok(peak * 3.6 >= 145 && peak * 3.6 <= 162)
  assert.ok(scrapes < 3)
})

test('speed and entry choice affect how far a tight corner pushes the rider out', () => {
  const bend = corners.find((c) => c.tight)
  function tryArc(speed, slide) {
    const r = Object.assign(createRider(), { s: bend.apex - 20, x: 0, speed, tuck: 1 })
    ride(r, 0.77, { turn: bend.direction, tuck: true, slide })
    return -bend.direction * r.x
  }
  assert.ok(tryArc(44, false) > tryArc(28, false) + 2.5)
  assert.ok(tryArc(44, false) > tryArc(44, true) + 2.5)
})
