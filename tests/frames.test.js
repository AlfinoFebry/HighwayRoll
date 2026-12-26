import { test } from 'node:test'
import assert from 'node:assert/strict'
import { packFrame, unpackFrame } from '../src/frames.js'
import { createRider, emptyInput, step, STEP } from '../src/simulation.js'
import { loadout } from '../src/loadout.js'
import { kits, decks, boots, wheels, patterns } from '../src/finishes.js'

test('compact six-rider frames preserve every simulation field and finish precision', () => {
  const states = Array.from({ length: 6 }, (_, slot) => {
    const r = createRider(slot)
    const input = {
      ...emptyInput(),
      turn: ((slot % 3) - 1) * 0.6,
      tuck: slot === 0,
      slide: slot === 1,
      brake: slot === 2,
      jump: slot === 3,
    }
    for (let i = 0; i < 39; i++) step(r, input, i * STEP)
    return { slot, r, input, ack: slot + 5 }
  })
  states[0].r.finish = 111.126400001
  states[1].r.finish = 111.126400003
  const frame = { type: 'frame', tick: 39, remaining: 44.4, states }
  const wire = JSON.stringify(packFrame(frame))
  assert.ok(wire.length < JSON.stringify(frame).length * 0.4)
  const decoded = unpackFrame(JSON.parse(wire))
  assert.equal(decoded.remaining, frame.remaining)
  for (const { slot, input, ack, r } of decoded.states) {
    const orig = states[slot]
    assert.deepEqual(input, orig.input)
    assert.equal(ack, orig.ack)
    assert.deepEqual(Object.keys(r).sort(), Object.keys(orig.r).sort())
    for (const [key, value] of Object.entries(orig.r)) {
      if (typeof value === 'number' && key !== 'finish') assert.ok(Math.abs(r[key] - value) <= 0.000051, key)
      else assert.equal(r[key], value)
    }
  }
})
test('gear is restricted to real palette indices and two-digit race numbers', () => {
  const options = {
    jersey: kits,
    helmet: kits,
    boots,
    deck: decks,
    wheels,
    rollers: wheels,
    pattern: patterns,
  }
  for (let slot = 0; slot < 6; slot++) {
    const defaults = loadout(null, slot)
    for (const [key, list] of Object.entries(options)) {
      for (let i = 0; i < list.length; i++) assert.equal(loadout({ [key]: i }, slot)[key], i)
      for (const value of [false, null, '1', NaN, 1.1, -1, list.length, {}, []])
        assert.equal(loadout({ [key]: value }, slot)[key], defaults[key])
    }
    assert.equal(loadout({ number: 100 }, slot).number, defaults.number)
    assert.equal(loadout({ number: 0 }, slot).number, 0)
  }
})
