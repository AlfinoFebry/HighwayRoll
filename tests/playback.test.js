import assert from 'node:assert/strict'
import { test } from 'node:test'
import { racePlayback } from '../src/playback.js'
import { packFrame, unpackFrame } from '../src/frames.js'
import { createRider, emptyInput, STEP, step } from '../src/simulation.js'
import { resolveContacts } from '../src/contacts.js'
import { LENGTH, sakura } from '../src/course.js'

const roster = [
  { slot: 0, name: 'A', online: true },
  { slot: 1, name: 'B', online: true },
]
const states = () => roster.map(({ slot }) => ({ slot, r: createRider(slot), input: emptyInput(), ack: 0 }))

test('Sakura prediction uses the room ramps and cannot run the timer past its finish', () => {
  const play = racePlayback(0, roster, 0, sakura)
  const set = states()
  const [s, x] = sakura.ramps[0]
  Object.assign(set[0].r, { s: s - 0.1, x, speed: 23 })
  play.receive({ tick: 300, states: structuredClone(set) }, 0)
  assert.ok(play.sample(50).me.height > 0.85)
  Object.assign(set[0].r, { s: sakura.length - 0.1, speed: 30 })
  play.receive({ tick: 6000, states: set }, 95000)
  const { me } = play.sample(95100)
  assert.equal(me.s, sakura.length)
  assert.equal(me.finish, 0)
  assert.ok(me.displayTime > 100 && me.displayTime < 100.0034)
})

test('server scheduling lag is independent of arrival jitter and fades from the recent maximum', () => {
  const play = racePlayback(0, roster, 0)
  const set = states()
  const receive = (n, delay, lag) => play.receive({ tick: 3 * n, states: set, lag }, n * 50 + delay)
  receive(0, 23)
  assert.equal(play.stats(23).serverLag, null)
  receive(1, 135, 110)
  for (let i = 2; i <= 40; i++) receive(i, Math.max(135 - 50 * (i - 1), i % 2 ? 39 : 14), 1)
  assert.equal(play.stats(2040).serverLag, 110)
  receive(41, 39, 1)
  assert.equal(play.stats(2090).serverLag, 1)
  assert.ok(play.stats(2090).jitter > 10)
})

test('120 Hz playback stays smooth through delayed, bunched packets for both riders', () => {
  const set = states(),
    playback = racePlayback(0, roster, 0),
    queue = []
  let arrival = 0
  for (let tick = 0; tick <= 360; tick++) {
    if (tick % 3 === 0) {
      const delay = [24, 37, 62, 24, 101, 27, 31, 25][(tick / 3) % 8]
      arrival = Math.max(arrival, tick * STEP * 1000 + delay)
      queue.push({ arrival, message: unpackFrame(packFrame({ tick, states: set })) })
    }
    for (const p of set) step(p.r, p.input, tick * STEP)
    resolveContacts(set.map((p) => ({ ...p, online: true })))
  }
  let prev
  for (let i = 0; i < 660; i++) {
    const now = (i * 1000) / 120
    while (queue.length && queue[0].arrival <= now) {
      const { message, arrival } = queue.shift()
      playback.receive(message, arrival, 48)
    }
    const f = playback.sample(now)
    if (i > 60) {
      const stepTime = f.time - prev.time
      assert.ok(Math.abs(stepTime - 1 / 120) < 0.00024, String(stepTime))
      for (const [current, last] of [
        [f.me, prev.me],
        [f.others[0].r, prev.others[0].r],
      ]) {
        const ratio = (120 * (current.s - last.s)) / current.speed
        assert.ok(ratio > 0.92 && ratio < 1.08, 'relative velocity ' + ratio + ' at ' + f.time)
      }
    }
    prev = f
  }
  assert.ok(playback.stats(5500).jitter > 10)
})
test('pending input responds immediately, replays across snapshots and expires on acknowledgement', () => {
  const play = racePlayback(0, roster, 0),
    set = states()
  play.receive({ tick: 0, states: structuredClone(set) }, 0)
  play.sample(0)
  const input = { ...emptyInput(), turn: 1, jump: true }
  play.control(input, 1)
  assert.ok(play.sample(12).me.height > 0)
  play.receive({ tick: 3, states: structuredClone(set) }, 50)
  assert.ok(play.sample(55).me.height > 0.1)
  for (let i = 0; i < 6; i++) step(set[0].r, input, i * STEP)
  set[0].ack = 1
  set[0].input = emptyInput()
  play.receive({ tick: 6, states: structuredClone(set) }, 100)
  const snapshot = structuredClone(set)
  const frame = play.sample(200)
  assert.ok(frame.me.height > 0.55)
  assert.ok(frame.me.lean < 0.55)
  assert.deepEqual(set, snapshot)
})
test('a delayed finish packet cannot wind back the stopwatch or change the official time', () => {
  for (const speed of [9, 28, 45]) {
    const play = racePlayback(0, roster, 0)
    const set = states()
    const r = Object.assign(set[0].r, { s: LENGTH - 0.28, x: -5.5, speed })
    play.receive(unpackFrame(packFrame({ tick: 6000, states: set })), 0)
    for (let tick = 6000; tick < 6003; tick++) step(r, set[0].input, tick * STEP)
    assert.ok(r.finish > 100 && r.finish < 100.05)
    let displayed = 0
    for (let now = 0; now <= 160; now += 5) {
      if (now === 120) play.receive(unpackFrame(packFrame({ tick: 6003, states: set })), now)
      const { me, time } = play.sample(now)
      const next = me.finish || me.displayTime
      assert.ok(next >= displayed && next <= r.finish)
      if (now < 120) assert.equal(me.finish, 0)
      if (now === 105) assert.ok(time > r.finish)
      displayed = next
    }
    assert.equal(displayed, r.finish)
  }
})

test('a dropped connection coasts briefly, then recovers without inventing results', () => {
  const play = racePlayback(0, roster, 0),
    set = states()
  Object.assign(set[0].r, { s: LENGTH - 0.01, speed: 32 })
  play.receive({ tick: 6000, states: structuredClone(set) }, 0)
  const first = play.sample(50)
  assert.equal(first.me.finish, 0)
  const paused = play.sample(2000)
  assert.ok(paused.time <= 100.24)
  assert.equal(play.sample(5000).time, paused.time)
  Object.assign(set[0].r, { s: LENGTH, score: 250, finish: 100.001 })
  play.receive({ tick: 6300, states: set }, 5001)
  const now = play.sample(5010)
  assert.ok(now.time >= 105)
  assert.equal(now.me.finish, 100.001)
  assert.equal(play.results(roster)[0].r.score, 250)
})
test('predicted contact and server agree, with no collision against an offline rider', () => {
  const play = racePlayback(0, roster, 0),
    set = states()
  Object.assign(set[0].r, { x: 0, lateral: 3, s: 20 })
  Object.assign(set[1].r, { x: 0.725, lateral: -3, s: 20 })
  play.receive({ tick: 60, states: set }, 0)
  const f = play.sample(50)
  assert.ok(f.me.bump > 0 && f.others[0].r.bump > 0)
  assert.ok(f.others[0].r.x - f.me.x > 0.71)
  const left = play.sample(55, [roster[0], { ...roster[1], online: false }])
  assert.equal(left.others.length, 0)
  assert.equal(left.me.bump, 0)
})

test('a confirmed bump survives a burst of packets, but expires after tab suspension', () => {
  for (const elapsed of [0.5, 3]) {
    const play = racePlayback(0, roster, 0)
    const packet = (tick, bump) => {
      const set = states()
      set[0].r.bump = bump
      play.receive({ tick, states: set }, tick * STEP * 1000)
    }
    packet(0, 0)
    play.sample(0)
    packet(3, 0.31)
    packet(6, 0.26)
    packet(elapsed * 60, 0)
    const { me } = play.sample(elapsed * 1000)
    assert.equal(me.bump > 0, elapsed < 1)
    assert.equal(play.sample(elapsed * 1000 + 220).me.bump, 0)
  }
})
