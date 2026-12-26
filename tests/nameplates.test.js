import test from 'node:test'
import assert from 'node:assert/strict'
import { fitPlates } from '../src/nameplates.js'

const plate = (slot, x, distance = slot) => ({ slot, x, y: 150, full: 96, distance })

test('a full pack of riders fits across a phone with compact race numbers', () => {
  const pack = [273, 311, 348, 445, 493].map((x, i) => plate(i, x))
  fitPlates(pack, 844, 11)
  assert.ok(pack.every((p) => p.show && p.compact))
  for (let i = 1; i < pack.length; i++) assert.ok(pack[i].x - pack[i - 1].x > pack[i].width)
  pack[0].x = 100
  fitPlates(pack, 844, 11)
  assert.equal(pack[0].compact, false)
})

test('a name needs breathing room to reappear, even on a vibrating camera', () => {
  const a = plate(2, 140)
  const b = plate(3, 242)
  fitPlates([a, b], 568, 11)
  assert.equal(b.compact, false)
  b.x -= 2
  fitPlates([a, b], 568, 11)
  assert.equal(b.compact, true)
  b.x += 2
  fitPlates([a, b], 568, 11)
  assert.equal(b.compact, true)
  b.y += 45
  fitPlates([a, b], 568, 11)
  assert.equal(b.compact, false)
})

test('occluded labels give way to the nearer rider and screen edges clip no text', () => {
  const near = plate(5, 100, 10)
  const far = plate(4, 120, 25)
  const edge = plate(1, 551)
  fitPlates([far, near, edge], 568, 11)
  assert.ok(near.show && !far.show && edge.show && edge.compact)
  edge.x += 1
  fitPlates([edge], 568, 11)
  assert.equal(edge.show, false)
})
