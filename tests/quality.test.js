import { test } from 'node:test'
import assert from 'node:assert/strict'
import { automaticQuality } from '../src/quality.js'

test('one slow shader compile or tab suspension leaves High intact', () => {
  const q = automaticQuality()
  for (const dt of [0.76, 4.7, ...Array(120).fill(0.016)]) assert.equal(q.sample(dt, 2000000), false)
  assert.equal(q.tier, 'high')
  assert.equal(q.cap, Infinity)
})

test('sustained load lowers the scene resolution and recovers under spare capacity', () => {
  const q = automaticQuality()
  for (let i = 0; i < 60; i++) q.sample(0.12, Math.min(q.cap, 262144))
  assert.equal(q.tier, 'low')
  assert.equal(q.cap, 480 * 270)
  // The resolution returns in stages before the redundant cap is removed.
  for (let i = 0; i < 540; i++) q.sample(0.015, Math.min(q.cap, 262144))
  assert.equal(Math.min(q.cap, 262144), 262144)
  for (let i = 0; i < 200; i++) q.sample(0.015, Math.min(q.cap, 262144))
  assert.equal(q.cap, Infinity)
  q.reset('medium')
  assert.equal(q.tier, 'medium')
  assert.equal(q.cap, Infinity)
})

test('a slow display switches presets before applying a pixel cap', () => {
  const q = automaticQuality()
  for (let i = 0; i < 12; i++) q.sample(0.041, 2073600)
  assert.equal(q.tier, 'medium')
  for (let i = 0; i < 190; i++) q.sample(0.041, 600000)
  assert.equal(q.tier, 'low')
  assert.equal(q.cap, Infinity)
})
