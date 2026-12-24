import assert from 'node:assert/strict'
import WebSocket from 'ws'

const site = new URL(process.argv[2] ?? 'https://higwayroll.alfino.dev')
assert.ok(['http:', 'https:'].includes(site.protocol))
const count = Number(process.argv[3] ?? 2)
assert.ok(Number.isInteger(count) && count >= 2 && count <= 6, 'Choose 2–6 riders')
const race = new URL('/race', site)
race.protocol = site.protocol === 'https:' ? 'wss:' : 'ws:'
const clients = []

async function get(path) {
  const r = await fetch(new URL(path, site), { signal: AbortSignal.timeout(10000), redirect: 'error' })
  assert.equal(r.status, 200, path)
  return r.text()
}

function connect(join, accept) {
  const socket = new WebSocket(race, { origin: site.origin, handshakeTimeout: 10000 })
  const client = { socket, tick: -Infinity }
  clients.push(client)
  return new Promise((resolve, reject) => {
    socket.on('open', () => socket.send(JSON.stringify(join)))
    socket.on('error', reject)
    socket.on('message', (data) => {
      const msg = JSON.parse(data)
      if (msg.type === 'frame' && msg.states.length === count && msg.states.every((p) => p.r.s > 0))
        client.tick = msg.tick
      if (accept(msg)) resolve(msg)
      else if (msg.type === 'error') reject(new Error(msg.message))
    })
    socket.on('close', () => reject(new Error('Closed before joining the room')))
  })
}

const timeout = AbortSignal.timeout(30000)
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
  while (!timeout.aborted && clients.some((c) => c.tick <= 0))
    await new Promise((resolve) => setTimeout(resolve, 50))
  timeout.throwIfAborted()
  console.log(
    'PASS',
    race.href,
    count,
    'clients joined a private room, started and received moving race frames'
  )
}
try {
  await Promise.race([verify(), timedOut])
} finally {
  for (const { socket } of clients) socket.close()
}
