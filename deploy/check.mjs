import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { frameVersion, unpackFrame } from '../src/frames.js'

const site = new URL(process.argv[2] ?? 'https://higwayroll.alfino.dev')
assert.ok(['http:', 'https:'].includes(site.protocol))
const count = Number(process.argv[3] ?? 2)
assert.ok(Number.isInteger(count) && count >= 2 && count <= 6, 'Choose 2–6 riders')
const seconds = Number(process.argv[4] ?? 1.5)
assert.ok(seconds >= 1.5 && seconds <= 60, 'Choose a sampling period from 1.5 to 60 seconds')
const race = new URL('/race', site)
race.protocol = site.protocol === 'https:' ? 'wss:' : 'ws:'
const clients = []
const delays = [],
  gaps = [],
  pings = []
let previous,
  pingAt = -Infinity

function measure(socket, msg) {
  const now = performance.now()
  if (msg.type === 'pong') {
    pings.push(now - msg.id)
  } else if (msg.type === 'frame' && msg.tick >= 0) {
    if (previous !== undefined) gaps.push(now - previous)
    previous = now
    if (Number.isFinite(msg.lag)) delays.push(msg.lag)
    if (now - pingAt > 1000) {
      pingAt = Math.floor(now)
      socket.send(JSON.stringify({ type: 'ping', id: pingAt }))
    }
  }
}

function report(label, values) {
  if (!values.length) return
  values.sort((a, b) => a - b)
  const p = (n) => Math.round(values[Math.ceil(n * values.length) - 1])
  console.log(label + ' (ms)   median ' + p(0.5) + '   p95 ' + p(0.95) + '   max ' + p(1))
}

async function get(path) {
  const r = await fetch(new URL(path, site), { signal: AbortSignal.timeout(10000), redirect: 'error' })
  assert.equal(r.status, 200, path)
  return r.text()
}

function connect(join, accept) {
  const socket = new WebSocket(race, { origin: site.origin, handshakeTimeout: 10000 })
  const client = { socket, tick: -Infinity, bytes: 0, packets: 0, contact: false, compact: false }
  const turn = clients.length === 0 ? -1 : clients.length === 1 ? 1 : 0
  clients.push(client)
  return new Promise((resolve, reject) => {
    socket.on('open', () =>
      socket.send(JSON.stringify({ ...join, frames: frameVersion, gear: { number: 51 + clients.length } }))
    )
    socket.on('error', reject)
    socket.on('message', (data) => {
      const packet = JSON.parse(data)
      const msg = packet.type === 'pack' ? unpackFrame(packet) : packet
      if (client === clients[0]) measure(socket, msg)
      if (msg.type === 'room' && msg.phase === 'race') {
        socket.send(JSON.stringify({ type: 'input', turn, tuck: true, seq: 1 }))
      }
      if (msg.type === 'frame' && msg.states.length === count && msg.states.every((p) => p.r.s > 0)) {
        client.tick = msg.tick
        client.compact ||= packet.type === 'pack'
        client.contact ||= msg.states.some((p) => p.r.bump > 0)
        client.bytes += data.length
        client.packets++
      }
      if (accept(msg)) resolve(msg)
      else if (msg.type === 'error') reject(new Error(msg.message))
    })
    socket.on('close', () => reject(new Error('Closed before joining the room')))
  })
}

const timeout = AbortSignal.timeout(30000 + Math.ceil(1000 * seconds))
const timedOut = new Promise((_, reject) =>
  timeout.addEventListener('abort', () => reject(new Error('Timed out checking ' + race)))
)
async function verify() {
  assert.equal((await get('/healthz')).trim(), 'highway-roll ok')
  const html = await get('/')
  assert.match(html, /<title>Highway Roll<\/title>/)
  const scripts = html.match(/src="(\/assets\/[^"]+\.js)"/)
  assert.ok(scripts && (await get(scripts[1])).length > 0, 'Missing game script')
  console.log('PASS', site.origin, 'health, page and game bundle')
  const { code } = await connect({ type: 'create', name: 'Check1' }, (m) => m.type === 'room')
  for (let n = 2; n <= count; n++) {
    await connect(
      { type: 'join', code, name: 'Check' + n, inline: n % 2 === 0 },
      (m) => m.type === 'room' && m.riders.length === n
    )
  }
  if (count === 6) {
    const response = await connect(
      { type: 'join', code, name: 'Extra' },
      (m) => m.type === 'error' || m.type === 'joined'
    )
    assert.match(response.message, /six riders/)
    clients.pop().socket.close()
    console.log('PASS seventh rider rejected')
  }
  clients[0].socket.send(JSON.stringify({ type: 'start' }))
  while (!timeout.aborted && clients.some((c) => c.tick < seconds * 60))
    await new Promise((resolve) => setTimeout(resolve, 50))
  timeout.throwIfAborted()
  if (clients.every((c) => c.compact)) {
    assert.ok(
      clients.every((c) => c.contact),
      'Missing rider contact'
    )
    console.log(
      'PASS all clients saw a bump. Mean snapshot size',
      Math.round(clients[0].bytes / clients[0].packets),
      'bytes per client'
    )
  }
  console.log(
    'PASS',
    race.href,
    count,
    'clients joined a private room, started and received moving race frames'
  )
  console.log('Host sample over', seconds, 'seconds')
  report('Server scheduling delay', delays)
  report('Snapshot arrival gap', gaps)
  report('Round trip', pings)
  if (!delays.length)
    console.log('Server timing unavailable. The running version may predate these diagnostics.')
}
try {
  await Promise.race([verify(), timedOut])
} finally {
  for (const { socket } of clients) socket.close()
}
