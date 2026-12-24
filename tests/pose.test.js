import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rng } from '../src/course.js'
import { createRider, step, STEP, emptyInput } from '../src/simulation.js'
import { anatomy, poseFor, riderMotion } from '../src/graphics/pose.js'
import { Vector3 } from 'three'

function lengths(pose) {
  for (const l of pose.limbs) {
    for (const [a, b, length] of [
      [l.hip, l.knee, anatomy.femur],
      [l.knee, l.foot.ankle, anatomy.shin],
      [l.shoulder, l.elbow, anatomy.upper],
      [l.elbow, l.wrist, anatomy.fore],
    ]) {
      assert.ok(Math.abs(a.distanceTo(b) - length) < 1e-6, 'limb length is preserved')
    }
    assert.ok(l.knee.y > l.foot.ankle.y + 0.105, 'knee remains above ankle')
    assert.ok(l.tip.y > -0.003, 'puck clears asphalt')
  }
}

test('the rear heel can lift without pulling the ball of either foot off the deck', () => {
  for (let drift = -1; drift <= 1; drift += 0.05) {
    for (let tuck of [0, 0.5, 1]) {
      const pose = poseFor({ ...createRider(), speed: 34, tuck, drift, lean: drift }, 1)
      lengths(pose)
      for (const { foot } of pose.limbs) {
        const ball = new Vector3(0, 0, -0.103).applyQuaternion(foot.q).add(foot.position)
        ball.applyQuaternion(pose.boardQ.clone().invert())
        assert.ok(Math.abs(ball.y - 0.12) < 1e-6)
        assert.ok(Math.abs(ball.x) < 0.127 && Math.abs(ball.z) < 0.45)
      }
    }
  }
})

test('both slide directions put the inside puck on the asphalt at low and high speeds', () => {
  for (const inline of [false, true])
    for (const drift of [-1, 1])
      for (const speed of [9, 21, 43]) {
        const pose = poseFor({ ...createRider(), speed, drift, lean: drift }, 2, inline)
        lengths(pose)
        const hand = pose.limbs.find((l) => l.side === drift)
        assert.ok(Math.abs(hand.tip.y) < 0.012)
        assert.ok(hand.tip.x * drift > 0.48)
      }
})

test('alternating carves, tucks, slides, jumps and impacts preserve joints without pole flips', () => {
  for (const inline of [true, false]) {
    const r = createRider(),
      motion = riderMotion(),
      random = rng(1)
    let prev = null,
      input = emptyInput()
    for (let i = 0; i < 12000 && !r.finish; i++) {
      if (i % 38 === 0)
        input = {
          turn: Math.sign(random() - 0.5) * (random() > 0.22 ? 1 : 0),
          tuck: random() < 0.67,
          slide: random() < 0.43,
          jump: random() > 0.825,
          brake: random() < 0.09,
        }
      step(r, input, i * STEP)
      const p = poseFor(motion(r, i * STEP), i * STEP, inline)
      lengths(p)
      if (prev)
        for (let j = 0; j < 2; j++) {
          const l = p.limbs[j],
            before = prev.limbs[j]
          assert.ok(l.handQ.angleTo(before.handQ) < 0.6)
          assert.ok(l.elbow.distanceTo(before.elbow) < 0.14)
          assert.ok(l.knee.distanceTo(before.knee) < 0.095)
        }
      prev = p
    }
  }
})
