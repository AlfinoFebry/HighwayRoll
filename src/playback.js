import { clamp, EDGE, sunset } from './course.js'
import { createRider, emptyInput, STEP, step, TOP_SPEED } from './simulation.js'
import { resolveContacts } from './contacts.js'
import { heading, rideFrame, rotationBetween } from './motion.js'

const coastLimit = 0.24
const corrections = ['s', 'x', 'height', 'ramp', 'lean', 'drift', 'tuck', 'lateral', 'speed', 'yaw']
const authoritative = ['score', 'points', 'combo', 'event', 'finish']

// Replay one world, including contact pairs, from a server snapshot. Every
// rider and all traffic use the same time. A separate interpolation delay for
// rivals would make an opponent at 40 m/s miss the collision by several metres.
function project(frame, riders, slot, pending, time, course) {
  const players = []
  for (const state of frame.states) {
    const p = riders.find((rider) => rider.slot === state.slot)
    if (!p?.online) continue
    players.push({
      ...p,
      r: { ...state.r },
      base: state.r,
      control: state.input || emptyInput(),
      ack: state.ack || 0,
    })
  }
  const target = time / STEP
  const end = Math.floor(target)
  for (let tick = Math.max(0, frame.tick); tick <= end; tick++) {
    for (const p of players) {
      if (tick === end) p.before = { ...p.r }
      if (p.r.finish) continue
      let tap = false
      if (p.slot === slot) {
        for (const change of pending) {
          if (change.seq <= p.ack || change.tick > tick) continue
          tap ||= change.input.jump && !p.control.jump
          p.control = change.input
          p.ack = change.seq
        }
      }
      step(p.r, tap ? { ...p.control, jump: true } : p.control, tick * STEP, STEP, course)
    }
    resolveContacts(players)
  }
  for (const p of players) {
    if (p.before) p.r = rideFrame(p.before, p.r, target - end)
    const r = p.r
    r.yaw ??= heading(r)
    // Don't announce predicted points or a win before the host confirms it.
    if (r.score !== p.base.score) r.notice = 0
    for (const key of authoritative) r[key] = p.base[key]
  }
  return players
}

// The server clock advances continuously between packets. The fastest recent
// delivery estimates its phase. A late packet can neither rewind the clock
// nor teleport the camera every time Wi-Fi delivers several frames at once.
export function racePlayback(slot, riders, startMs, course = sunset) {
  let base = {
    tick: -180,
    states: riders.map((p) => ({ slot: p.slot, r: createRider(p.slot) })),
  }
  let latest = base,
    time = -3,
    last = startMs,
    latestMs = startMs
  let earliestFinish = Infinity,
    jitter = 0,
    latency = 0,
    contactAt = -Infinity,
    showUntil = -Infinity
  const offsets = [],
    delays = [],
    queued = [],
    pending = [],
    errors = new Map()

  function receive(frame, nowMs, pingMs = 0) {
    if (frame.tick < latest.tick) return
    const interval = (frame.tick - latest.tick) * STEP * 1000
    if (interval > 0) jitter += (Math.abs(nowMs - latestMs - interval) - jitter) * 0.12
    // A whole contact can arrive between two draws on a slow device or
    // in a burst of packets. Preserve a fresh hit for the local rider.
    const self = frame.states.find((p) => p.slot === slot)?.r
    if (self?.bump && !latest.states.find((p) => p.slot === slot)?.r.bump) contactAt = frame.tick * STEP
    // The display can be ahead of the packet that confirms the finish.
    // Its stopwatch must never pass the earliest time we could have crossed
    // since this packet, even taking the inside line at full speed. Allow
    // one unit of snapshot rounding. Leave traffic and prediction untouched.
    if (self) {
      const left = Math.max(0, course.length - self.s - 0.0001)
      earliestFinish = self.finish || frame.tick * STEP + (left * course.minimumPathRatio) / TOP_SPEED
    }
    latestMs = nowMs
    latest = frame
    if (Number.isFinite(frame.lag)) {
      delays.push(frame.lag)
      if (delays.length > 40) delays.shift()
    }
    latency = clamp(pingMs / 2000, 0, 0.12)
    offsets.push(frame.tick * STEP - nowMs * 0.001)
    if (offsets.length > 48) offsets.shift()
    queued.push(frame)
    if (queued.length > 8) queued.shift()
  }
  function control(input, seq) {
    pending.push({ input, seq, tick: Math.max(0, Math.floor(time / STEP)) })
    if (pending.length > 48) pending.shift()
  }
  function sample(nowMs, roster = riders) {
    const dt = Math.max(0, (nowMs - last) * 0.001)
    last = nowMs
    const target = offsets.length ? nowMs * 0.001 + Math.max(...offsets) + latency : time + dt
    const phase = target - (time + dt)
    const catchUp = phase > 0.3 || dt > 0.3
    const rate = time < 0 ? 0.12 : 0.025
    const next = catchUp ? target : time + dt + clamp(phase, -rate * dt, rate * dt)
    time = Math.max(time, Math.min(next, latest.tick * STEP + coastLimit))
    let current = base
    while (queued.length && queued[0].tick * STEP <= time + 1e-8) current = queued.shift()

    // Only reconcile the *difference* between two predictions at the same
    // instant. Ordinary forward movement and steering are never low-passed.
    const stale = time - base.tick * STEP > coastLimit + 0.05
    if (catchUp || stale || time <= 0) errors.clear()
    const compare = current !== base && !catchUp && !stale && time > 0
    const old = compare ? project(base, roster, slot, pending, time, course) : null
    const players = project(current, roster, slot, pending, time, course)
    const others = []
    let me
    for (const p of players) {
      const r = p.r
      const prior = old?.find((a) => a.slot === p.slot)?.r
      if (r.finish) errors.delete(p.slot)
      else if (prior || errors.has(p.slot)) {
        const error = errors.get(p.slot) || {}
        const decay = Math.exp(-dt * (r.bump || r.hit ? 24 : 15))
        for (const key of corrections) {
          const difference = !prior
            ? 0
            : key === 'yaw'
              ? rotationBetween(r.yaw, prior.yaw)
              : prior[key] - r[key]
          error[key] = (error[key] || 0) * decay + difference
          if (Math.abs(error[key]) < 1e-5) error[key] = 0
          r[key] += error[key]
        }
        errors.set(p.slot, error)
        r.x = clamp(r.x, -EDGE, EDGE)
        r.height = Math.max(0, r.height)
        r.ramp = Math.max(0, r.ramp)
        if (!r.air && r.height < 0.014) r.height = 0
      }
      if (p.slot === slot) me = r
      else others.push({ slot: p.slot, name: p.name, inline: p.inline, gear: p.gear, r })
    }
    if (me && !me.finish) {
      if (contactAt <= time && contactAt !== -Infinity) {
        if (time - contactAt < 0.85) showUntil = time + 0.18
        contactAt = -Infinity
      }
      me.bump = Math.max(me.bump, showUntil - time)
      me.displayTime = Math.min(time, earliestFinish)
    }
    base = current
    const ack = base.states.find((s) => s.slot === slot)?.ack || 0
    while (pending.length && pending[0].seq <= ack) pending.shift()
    return { time, me, others, remaining: latest.remaining }
  }
  return {
    receive,
    control,
    sample,
    results: (roster) => roster.map((p) => ({ ...p, r: latest.states.find((s) => s.slot === p.slot)?.r })),
    stats: (nowMs) => ({
      jitter: Math.round(jitter),
      age: Math.round(nowMs - latestMs),
      serverLag: delays.length ? Math.max(...delays) : null,
    }),
  }
}
