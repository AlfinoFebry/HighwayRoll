import { WebSocketServer, WebSocket } from 'ws'
import { createRider, emptyInput, step, STEP } from '../src/simulation.js'
import { clamp, courseById, sunset } from '../src/course.js'
import { resolveContacts } from '../src/contacts.js'
import { loadout } from '../src/loadout.js'
import { packFrame, frameVersion } from '../src/frames.js'

const MAX_RIDERS = 6
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const code = () =>
  Array.from({ length: 5 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('')
const send = (socket, data) => {
  if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < 128 * 1024)
    socket.send(typeof data === 'string' ? data : JSON.stringify(data))
}
const fail = (socket, message) => send(socket, { type: 'error', message })

function info(room) {
  return {
    type: 'room',
    code: room.code,
    map: room.course.id,
    phase: room.phase,
    host: room.host,
    riders: room.roster.map(({ slot, name, inline, gear, socket }) => ({
      slot,
      name,
      inline,
      gear,
      online: !!socket,
    })),
  }
}
function broadcast(room, data) {
  const compact = data.type === 'frame' && room.roster.every((p) => !p.socket || p.compact)
  const bytes = JSON.stringify(compact ? packFrame(data) : data)
  for (const player of room.roster) send(player.socket, bytes)
}

function snapshot(room) {
  const { roster, tick } = room
  return { type: 'frame', tick, states: roster.map(({ slot, r, input, ack }) => ({ slot, r, input, ack })) }
}

export function newRace(room) {
  room.course ??= sunset
  room.phase = 'race'
  room.tick = -180
  room.lag = 0
  room.end = 60 * 930
  for (const player of room.roster) {
    player.r = createRider(player.slot)
    player.input = emptyInput()
    player.ack = 0
    player.tap = false
  }
  broadcast(room, info(room))
  broadcast(room, snapshot(room))
}

// A single authoritative clock drives traffic, impacts, tricks and finish times.
export function advance(room, lag = 0, pendingSteps = 0) {
  if (room.phase !== 'race') return
  room.lag = Math.max(room.lag, lag)
  if (room.tick >= 0) {
    for (const p of room.roster)
      if (p.socket && !p.r.finish) {
        step(p.r, p.tap ? { ...p.input, jump: true } : p.input, room.tick * STEP, STEP, room.course)
        p.tap = false
        if (p.r.finish) room.end = Math.min(room.end, room.tick + 60 * 45)
      }
    resolveContacts(room.roster.map(({ r, socket, slot, inline }) => ({ r, online: !!socket, slot, inline })))
  }
  room.tick++
  const complete = room.tick >= room.end || room.roster.every((p) => p.r.finish || !p.socket)
  // After a server stall, simulate every step but skip obsolete intermediate
  // broadcasts. A snapshot contains the whole room, including input acks.
  if (complete || (room.tick % 3 === 0 && pendingSteps < 3)) {
    const data = snapshot(room)
    data.lag = Math.round(room.lag)
    room.lag = 0
    data.remaining = room.end < 60 * 930 ? (room.end - room.tick) * STEP : null
    broadcast(room, data)
  }
  if (complete) {
    room.phase = 'results'
    broadcast(room, info(room))
  }
}

// Align callbacks to the next physics step. Record the worst scheduling
// delay since the last snapshot, before any network or browser buffering.
export function raceClock(rooms, start) {
  const stepMs = STEP * 1000
  let next = start + stepMs
  return (now) => {
    if (now < next) return next
    const lag = now - next
    const due = Math.floor(lag / stepMs) + 1
    // Keep the previous half-second catch-up bound after host suspension.
    next += due * stepMs
    const steps = Math.min(30, due)
    for (let i = 0; i < steps; i++) {
      for (const room of rooms.values()) advance(room, Math.max(0, lag - i * stepMs), steps - i - 1)
    }
    return next
  }
}

export function attachRaces(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false })
  const rooms = new Map()
  function onUpgrade(req, socket, head) {
    if (req.url !== '/race') return
    if (req.headers.origin) {
      try {
        if (new URL(req.headers.origin).host !== req.headers.host) return socket.destroy()
      } catch {
        return socket.destroy()
      }
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws))
  }
  server.on('upgrade', onUpgrade)
  wss.on('connection', (socket) => {
    let room = null,
      player = null,
      budget = 120,
      last = performance.now()
    socket.alive = true
    socket.on('pong', () => (socket.alive = true))
    socket.on('error', () => socket.terminate())
    socket.on('message', (bytes, binary) => {
      const now = performance.now()
      budget = Math.min(120, budget + (now - last) * 0.08) - 1
      last = now
      if (binary || budget < 0) return socket.close(1008)
      let msg
      try {
        msg = JSON.parse(bytes)
      } catch {
        return
      }
      if (!msg || typeof msg !== 'object') return
      if (!room && (msg.type === 'create' || msg.type === 'join')) {
        let id = String(msg.code ?? '')
          .trim()
          .toUpperCase()
        if (msg.type === 'create') {
          do {
            id = code()
          } while (rooms.has(id))
          if (rooms.size >= 256) return fail(socket, 'The server is busy. Try again in a few minutes.')
          rooms.set(id, {
            code: id,
            phase: 'lobby',
            host: 0,
            roster: [],
            course: courseById(msg.map) ?? sunset,
          })
        }
        const found = rooms.get(id)
        if (!found) return fail(socket, 'Room not found. Check the five-character code.')
        if (found.phase !== 'lobby')
          return fail(socket, 'This race has started. Join when the host returns to the lobby.')
        if (found.roster.length >= MAX_RIDERS)
          return fail(socket, 'This room has six riders. Try another code.')
        room = found
        let slot = 0
        while (room.roster.some((p) => p.slot === slot)) slot++
        const name =
          String(msg.name ?? '')
            .replace(/[^\p{L}\p{M}0-9 _-]/gu, '')
            .trim()
            .slice(0, 16) || 'Rider ' + (slot + 1)
        player = {
          socket,
          slot,
          name,
          inline: msg.inline === true,
          gear: loadout(msg.gear, slot),
          compact: msg.frames === frameVersion,
        }
        room.roster.push(player)
        send(socket, { type: 'joined', slot })
        broadcast(room, info(room))
        return
      }
      if (!room) return
      if (msg.type === 'ping' && Number.isSafeInteger(msg.id))
        return send(socket, { type: 'pong', id: msg.id })
      if (msg.type === 'input' && room.phase === 'race') {
        if (Number.isSafeInteger(msg.seq) && msg.seq > player.ack) player.ack = msg.seq
        const { turn, tuck, slide, brake, jump } = msg
        if (jump === true && !player.input.jump) player.tap = true
        player.input = {
          turn: Number.isFinite(turn) ? clamp(turn, -1, 1) : 0,
          tuck: tuck === true,
          slide: slide === true,
          brake: brake === true,
          jump: jump === true,
        }
      }
      if (msg.type === 'gear' && room.phase === 'lobby') {
        // Only the sender's own kit can change. Keep the server's slot
        // defaults for riders who switch equipment before customizing.
        if (typeof msg.inline === 'boolean') player.inline = msg.inline
        if (msg.gear && typeof msg.gear === 'object') player.gear = loadout(msg.gear, player.slot)
        broadcast(room, info(room))
        return
      }
      if (room.host !== player.slot) return
      if (msg.type === 'map' && room.phase === 'lobby') {
        const course = courseById(msg.map)
        if (!course || course === room.course) return
        room.course = course
        broadcast(room, info(room))
      }
      if (msg.type === 'start' && room.phase === 'lobby' && room.roster.length >= 2) newRace(room)
      if (msg.type === 'again' && room.phase === 'results') {
        room.roster = room.roster.filter((p) => p.socket)
        room.phase = 'lobby'
        broadcast(room, info(room))
      }
    })
    socket.on('close', () => {
      if (!room) return
      player.socket = null
      if (room.phase === 'lobby') room.roster = room.roster.filter((p) => p !== player)
      const next = room.roster.find((p) => p.socket)
      if (!next) return rooms.delete(room.code)
      if (room.host === player.slot) room.host = next.slot
      broadcast(room, info(room))
    })
  })
  const pulse = raceClock(rooms, performance.now())
  let timer
  function tick() {
    const next = pulse(performance.now())
    timer = setTimeout(tick, Math.max(1, Math.ceil(next - performance.now())))
  }
  tick()
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.alive) socket.terminate()
      else {
        socket.alive = false
        socket.ping()
      }
    }
  }, 20000)
  function close() {
    clearTimeout(timer)
    clearInterval(heartbeat)
    server.off('upgrade', onUpgrade)
    for (const client of wss.clients) client.terminate()
    wss.close()
  }
  server.once('close', close)
  return { rooms, close }
}
