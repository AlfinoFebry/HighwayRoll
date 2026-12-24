import { createRider, STEP, step } from './simulation.js'
import { damp, clamp } from './course.js'
import { heading, rotationBetween } from './motion.js'

export function online(events) {
  let socket,
    connecting,
    slot = 0,
    room = null,
    stamp = 0,
    tick = 0,
    lastInput = '',
    lastSent = 0,
    jump = false
  let snapshots = new Map(),
    visuals = new Map(),
    remaining = null
  const send = (data) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(data))
  }
  function leave() {
    clearTimeout(connecting)
    if (socket) {
      socket.onclose = socket.onmessage = socket.onopen = null
      socket.close()
    }
    room = null
    socket = null
    tick = 0
    remaining = null
    jump = false
    lastInput = ''
    snapshots.clear()
    visuals.clear()
  }
  function connect(request) {
    leave()
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (socket = new WebSocket(protocol + '//' + location.host + '/race'))
    connecting = setTimeout(() => {
      leave()
      events.error('The race server took too long to respond. Try again.')
    }, 8500)
    ws.onopen = () => send(request)
    ws.onclose = () => {
      const hadRoom = !!room
      leave()
      events.error(
        hadRoom
          ? 'Lost connection to the room.'
          : 'Cannot reach the race server. Check the connection and retry.'
      )
    }
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data)
      if (msg.type === 'error') {
        leave()
        events.error(msg.message)
      }
      if (msg.type === 'joined') {
        clearTimeout(connecting)
        slot = msg.slot
      }
      if (msg.type === 'room') {
        const before = room?.phase
        room = msg
        if (room.phase === 'race' && before !== 'race') {
          stamp = performance.now()
          tick = -180
          remaining = null
          snapshots.clear()
          visuals.clear()
          for (const entry of room.riders) snapshots.set(entry.slot, createRider(entry.slot))
        }
        events.room(room, slot, before)
      }
      if (msg.type === 'frame') {
        tick = msg.tick
        stamp = performance.now()
        remaining = msg.remaining
        for (const { slot, r } of msg.states) snapshots.set(slot, r)
        events.frame?.(msg)
      }
    }
  }

  function update(input, dt) {
    const current = performance.now()
    const packet = JSON.stringify(input)
    if (packet !== lastInput && (current - lastSent >= 30 || input.jump !== jump)) {
      send({ type: 'input', ...input })
      lastSent = current
      lastInput = packet
      jump = input.jump
    }
    // Project the most recent server tick by at most 160 ms. Corrections
    // only affect the display. Awards and finish order always use host data.
    const offset = room.phase === 'race' ? clamp((current - stamp) * 0.001, 0, 0.16) : 0
    const time = tick * STEP + offset
    const others = []
    let me
    for (const p of room.riders) {
      const state = snapshots.get(p.slot)
      if (!state || !p.online) continue
      const r = { ...state }
      const local = p.slot === slot
      if (!r.finish && time > 0 && room.phase === 'race') {
        if (local) {
          const steps = Math.round(offset / STEP)
          for (let i = 0; i < steps; i++) step(r, input, (tick + i) * STEP)
          r.finish = 0
        } else {
          r.s += r.speed * offset
          r.x += r.lateral * offset
          if (r.height > 0) {
            r.spin += r.spinRate * offset
            r.height = Math.max(0, r.height + r.vy * offset - 5.5 * offset * offset)
            r.vy -= 11 * offset
          }
          r.land = Math.max(0, r.land - offset)
        }
      }
      r.yaw = heading(r)
      const prev = visuals.get(p.slot)
      if (prev && time > 0 && !r.finish) {
        for (const key of ['x', 'lean', 'drift', 'height', 'tuck']) r[key] = damp(prev[key], r[key], 27, dt)
        // A positive tail from damping height would keep spray disabled
        // for the remainder of the race. Settle fully on the road.
        if (!r.air && r.height < 0.014) r.height = 0
        const predicted = prev.yaw + prev.spinRate * dt
        r.yaw = predicted + rotationBetween(predicted, r.yaw) * (1 - Math.exp(-dt * 25))
        r.s = damp(prev.s + prev.speed * dt, r.s, 18, dt)
      }
      visuals.set(p.slot, r)
      if (local) me = r
      else others.push({ ...p, r })
    }
    return { time, me, others, remaining }
  }
  return {
    connect,
    leave,
    send,
    update,
    get slot() {
      return slot
    },
    get room() {
      return room
    },
    results: () => room.riders.map((p) => ({ ...p, r: snapshots.get(p.slot) })),
  }
}
