import { racePlayback } from './playback.js'
import { courseById } from './course.js'
import { frameVersion, unpackFrame } from './frames.js'

// Shader uploads during a countdown can hold the browser's first pong
// for hundreds of milliseconds. Get a median during the countdown, then
// probe once a second. Never pile up requests on a slow connection.
export function racePing() {
  const values = []
  let sent = -Infinity,
    waiting = false,
    median = 0
  return {
    probe(now) {
      const interval = waiting ? 4000 : values.length < 5 ? 400 : 1000
      if (now - sent < interval) return null
      waiting = true
      sent = Math.floor(now)
      return sent
    },
    reply(id, now) {
      if (!waiting || id !== sent) return
      waiting = false
      values.push(Math.max(0, now - sent))
      if (values.length > 5) values.shift()
      const sorted = values.slice().sort((a, b) => a - b)
      const center = sorted.length >> 1
      median = (sorted[center] + sorted[(sorted.length - 1) >> 1]) / 2
    },
    get ms() {
      return median
    },
  }
}

export function online(events) {
  let socket,
    connecting,
    slot = 0,
    room = null,
    playback,
    seq = 0,
    lastInput,
    lastSent = 0,
    ping = racePing()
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
    playback = lastInput = null
    seq = lastSent = 0
  }
  function connect(request) {
    leave()
    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (socket = new WebSocket(protocol + '//' + location.host + '/race'))
    connecting = setTimeout(() => {
      leave()
      events.error('The race server took too long to respond. Try again.')
    }, 8500)
    ws.onopen = () => send({ ...request, frames: frameVersion })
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
      const packet = JSON.parse(e.data)
      const msg = packet.type === 'pack' ? unpackFrame(packet) : packet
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
        // Lobby changes re-send the entire roster. Reuse existing gear so
        // joining/leaving doesn't rebuild everyone else's animated meshes.
        for (const rider of msg.riders) {
          const prior = room?.riders.find((p) => p.slot === rider.slot)
          if (prior && JSON.stringify(prior.gear) === JSON.stringify(rider.gear)) rider.gear = prior.gear
        }
        room = msg
        if (room.phase === 'race' && before !== 'race') {
          seq = 0
          lastInput = null
          ping = racePing()
          playback = racePlayback(slot, room.riders, performance.now(), courseById(room.map))
        }
        events.room(room, slot, before)
      }
      if (msg.type === 'pong') ping.reply(msg.id, performance.now())
      if (msg.type === 'frame' && playback) {
        playback.receive(msg, performance.now(), ping.ms)
        events.frame?.(msg)
      }
    }
  }

  function update(input, frameTime) {
    const now = performance.now()
    const id = ping.probe(now)
    if (id !== null) send({ type: 'ping', id })
    // Never lose a brief button tap. Throttle only analog changes while
    // turning in the same direction.
    const discrete =
      !lastInput ||
      input.tuck !== lastInput.tuck ||
      input.brake !== lastInput.brake ||
      input.slide !== lastInput.slide ||
      input.jump !== lastInput.jump ||
      Math.sign(input.turn) !== Math.sign(lastInput.turn)
    if (discrete || (input.turn !== lastInput.turn && now - lastSent >= 25)) {
      send({ type: 'input', seq: ++seq, ...input })
      playback.control(input, seq)
      lastInput = input
      lastSent = now
    }
    // Sample motion at the display timestamp. Callback scheduling and
    // WebSocket parsing can happen a few milliseconds after that instant.
    return playback.sample(frameTime, room.riders)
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
    results: () => playback.results(room.riders),
    stats: () => ({ ping: Math.round(ping.ms), ...playback?.stats(performance.now()) }),
  }
}
