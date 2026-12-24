import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { advance, attachRaces, newRace } from '../server/races.js'
import { LENGTH } from '../src/course.js'

function client(url) {
  const ws = new WebSocket(url)
  const messages = []
  ws.on('message', (raw) => messages.push(JSON.parse(raw)))
  async function read(type, match = () => true) {
    for (let tries = 0; tries < 500; tries++) {
      const index = messages.findIndex((m) => m.type === type && match(m))
      if (index !== -1) return messages.splice(index, 1)[0]
      await delay(5)
    }
    throw Error('No ' + type + ' message')
  }
  return { ws, read, send: (data) => ws.send(JSON.stringify(data)) }
}

async function host(t, count) {
  const server = createServer()
  const { rooms } = attachRaces(server)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'ws://127.0.0.1:' + server.address().port + '/race'
  const clients = Array.from({ length: count }, () => client(url))
  t.after(async () => {
    for (const { ws } of clients) ws.terminate()
    await new Promise((resolve) => server.close(resolve))
  })
  await Promise.all(clients.map((c) => once(c.ws, 'open')))
  const [first] = clients
  first.send({ type: 'create', name: 'A', inline: true })
  assert.equal((await first.read('joined')).slot, 0)
  const room = await first.read('room')
  assert.equal(room.riders[0].inline, true)
  return { clients, room: rooms.get(room.code), code: room.code }
}
test('two sockets join, only the host starts, only the server scores, both receive results and can replay', async (t) => {
  const {
    clients: [a, b, c],
    room,
    code,
  } = await host(t, 3)
  b.send({ type: 'join', name: 'B', code: code.toLowerCase() })
  assert.equal((await b.read('joined')).slot, 1)
  await a.read('room', (m) => m.riders.length === 2)
  b.send({ type: 'start' })
  await delay(45)
  assert.equal(room.phase, 'lobby')
  a.send({ type: 'start' })
  await Promise.all([a, b].map((p) => p.read('room', (m) => m.phase === 'race')))
  assert.ok((await b.read('frame')).tick < 0)
  c.send({ type: 'join', code })
  assert.match((await c.read('error')).message, /started/)
  b.send({ type: 'input', turn: -500, jump: true, score: 99999, finish: 1, s: 3200 })
  await b.read('frame', (m) => m.tick > -172)
  assert.equal(room.roster[1].input.turn, -1)
  assert.equal(room.roster[1].r.s, 0)
  assert.equal(room.roster[1].r.score, 0)
  room.tick = 0
  a.send({ type: 'input', tuck: true })
  b.send({ type: 'input', turn: 0, jump: false })
  await a.read('frame', (m) => m.tick > 4)
  assert.ok(room.roster[1].r.height > 0)
  assert.ok(room.roster[0].r.tuck > 0)
  Object.assign(room.roster[0].r, { s: LENGTH - 0.01, speed: 31 })
  Object.assign(room.roster[1].r, { s: LENGTH - 0.12, speed: 15, score: 450 })
  const results = await Promise.all(
    [a, b].map((p) => p.read('frame', (m) => m.states.every((state) => state.r.finish > 0)))
  )
  assert.deepEqual(results[0], results[1])
  assert.ok(results[0].states[0].r.finish < results[0].states[1].r.finish)
  assert.equal(results[0].states[1].r.score, 450)
  await a.read('room', (m) => m.phase === 'results')
  a.send({ type: 'again' })
  await a.read('room', (m) => m.phase === 'lobby')
  assert.equal(room.phase, 'lobby')
})
test('a full room rejects further joins, changes host on exit, and is cleaned up when empty', async (t) => {
  const { clients, room, code } = await host(t, 7)
  for (let i = 1; i <= 5; i++) {
    clients[i].send({ type: 'join', code })
    await clients[i].read('joined')
  }
  clients[6].send({ type: 'join', code })
  assert.match((await clients[6].read('error')).message, /six/)
  clients[0].ws.close()
  assert.equal((await clients[1].read('room', (m) => m.host === 1)).riders.length, 5)
  assert.equal(room.host, 1)
  for (const client of clients.slice(1, 6)) client.ws.close()
  await delay(75)
  clients[6].send({ type: 'join', code })
  assert.match((await clients[6].read('error')).message, /not found/)
})
test('a full authoritative race has a countdown, a winner and a 45-second grace period', () => {
  const roster = [0, 1].map((slot) => ({ slot, socket: { readyState: 3 } }))
  const room = { phase: 'lobby', roster }
  newRace(room)
  roster[0].input.tuck = true
  roster[1].input.brake = true
  for (let i = 0; i < 180; i++) advance(room)
  assert.equal(roster[0].r.s, 0)
  while (room.phase === 'race' && room.tick < 60 * 250) advance(room)
  assert.equal(room.phase, 'results')
  assert.ok(roster[0].r.finish > 85)
  assert.equal(roster[1].r.finish, 0)
  assert.ok(Math.abs(room.tick / 60 - roster[0].r.finish - 45) < 0.02)
})
