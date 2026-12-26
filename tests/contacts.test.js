import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRider, TOP_SPEED } from '../src/simulation.js'
import { EDGE, LENGTH } from '../src/course.js'
import { resolveContacts } from '../src/contacts.js'
import { newRace, advance } from '../server/races.js'

const player = (slot, patch) => ({ slot, online: true, r: { ...createRider(slot), s: 200, ...patch } })
test('side contact separates, transfers lateral speed and leaves style points intact', () => {
  const a = player(0, { x: 0, lateral: 4, score: 50, combo: 2 })
  const b = player(1, { x: 0.57, lateral: -3 })
  resolveContacts([a, b])
  assert.ok(b.r.x - a.r.x >= 0.719)
  assert.ok(b.r.lateral > 0 && a.r.lateral < 0)
  assert.ok(a.r.bump > 0 && b.r.bump > 0)
  assert.equal(a.r.combo, 2)
  assert.equal(a.r.score, 50)
  assert.equal(a.r.hit, 0)
  const before = structuredClone([a, b])
  resolveContacts([a, b])
  assert.deepEqual([a, b], before)
})
test('the faster trailing rider slows without pushing a rival past the finish', () => {
  const a = player(0, { x: 0, s: LENGTH - 0.5, speed: TOP_SPEED })
  const b = player(1, { x: 0, s: LENGTH - 0.01, speed: 14 })
  resolveContacts([b, a])
  assert.ok(b.r.s - a.r.s >= 1.2)
  assert.ok(b.r.speed > 14 && b.r.speed <= TOP_SPEED && a.r.speed < TOP_SPEED)
  assert.equal(b.r.s, LENGTH - 0.01)
  assert.equal(b.r.finish, 0)
})
test('airborne passes, offline and finished riders do not block the road', () => {
  const a = player(0, { x: 1, lateral: 6 })
  const b = player(1, { x: 1, height: 1.25 })
  const c = player(2, { x: 1, finish: 10 })
  const d = player(3, { x: 1 })
  d.online = false
  const pack = [a, b, c, d],
    initial = structuredClone(pack)
  resolveContacts(pack)
  assert.deepEqual(pack, initial)
})
test('coincident riders at either rail split within bounds, independent of pair order', () => {
  for (const x of [-EDGE, EDGE]) {
    const pack = Array.from({ length: 6 }, (_, i) => player(i, { x }))
    for (let i = 0; i < 2; i++) resolveContacts(pack)
    const xs = pack.map((p) => p.r.x).sort((a, b) => a - b)
    assert.ok(xs.every((p, i) => Math.abs(p) <= EDGE + 1e-8 && (!i || p - xs[i - 1] > 0.718)))
    const a = player(0, { x }),
      b = player(1, { x }),
      copy = structuredClone([a, b])
    resolveContacts([a, b])
    resolveContacts([copy[1], copy[0]])
    assert.deepEqual([a, b], copy)
  }
})
test('server applies contact after both players move, before producing the room frame', () => {
  const roster = [0, 1].map((slot) => ({ slot, socket: { readyState: 3 } }))
  const room = { roster }
  newRace(room)
  room.tick = 2
  Object.assign(roster[0].r, { x: 0, s: 2, lateral: 4 })
  Object.assign(roster[1].r, { x: 0.73, s: 2, lateral: -3 })
  advance(room)
  assert.ok(roster[0].r.bump > 0 && roster[1].r.bump > 0)
  assert.ok(roster[1].r.x - roster[0].r.x > 0.71)
})

test('a full mixed pack can contest the same line and finish the entire course', () => {
  const roster = Array.from({ length: 6 }, (_, slot) => ({
    slot,
    inline: !!(slot % 2),
    compact: true,
    socket: { readyState: 3 },
  }))
  const room = { roster }
  newRace(room)
  const contacts = new Set()
  while (room.phase === 'race' && room.tick < 60 * 250) {
    for (const p of roster) {
      p.input.turn = Math.max(-1, Math.min(1, -p.r.x * 0.64))
      p.input.tuck = true
      p.input.jump = (room.tick + 20 * p.slot) % 180 === 0
    }
    advance(room)
    for (const { slot, r } of roster) {
      if (r.bump > 0) contacts.add(slot)
      assert.ok(Math.abs(r.x) <= EDGE)
      assert.ok(r.s >= 0 && r.s <= LENGTH)
      assert.ok(r.speed > 0 && r.speed <= TOP_SPEED)
    }
  }
  assert.ok(contacts.size >= 4)
  assert.equal(room.phase, 'results')
  assert.ok(roster.every((p) => p.r.finish > 0 && p.r.s === LENGTH))
})
