import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { advance, attachRaces, newRace, raceClock } from '../server/races.js'
import { unpackFrame } from '../src/frames.js'
import { LENGTH, sakura, sunset } from '../src/course.js'
import { racePing } from '../src/network.js'

test('ping recovers during countdown and follows lasting latency changes', () => {
  const ping = racePing()
  function read(now, ms) {
    const id = ping.probe(now)
    assert.equal(id, now)
    ping.reply(id, now + ms)
  }
  read(0, 354)
  read(400, 36)
  read(800, 32)
  assert.equal(ping.ms, 36)
  read(1200, 30)
  read(1600, 34)
  assert.equal(ping.ms, 34)
  assert.equal(ping.probe(2000), null)
  read(2600, 116)
  read(3600, 120)
  read(4600, 128)
  assert.equal(ping.ms, 116)
})

test('an unanswered ping is retried without counting a delayed old reply', () => {
  const ping = racePing()
  assert.equal(ping.probe(4), 4)
  assert.equal(ping.probe(1104), null)
  assert.equal(ping.probe(4004), 4004)
  ping.reply(4, 4021)
  ping.reply(4004, 4044)
  ping.reply(4004, 4104)
  assert.equal(ping.ms, 40)
})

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

test('a late server pulse reports lag and skips superseded packets without losing physics', () => {
  const sent = []
  const socket = { readyState: WebSocket.OPEN, bufferedAmount: 0, send: (s) => sent.push(JSON.parse(s)) }
  const create = () => {
    const room = { roster: [{ slot: 0, socket, compact: true }] }
    newRace(room)
    room.tick = 0
    room.roster[0].input.tuck = true
    return room
  }
  const expected = create()
  for (let i = 0; i < 12; i++) advance(expected)
  const room = create()
  const pulse = raceClock([room], 0)
  sent.length = 0
  pulse(16)
  assert.equal(room.tick, 0)
  pulse(51)
  assert.equal(room.tick, 3)
  assert.equal(sent.length, 1)
  assert.equal(unpackFrame(sent[0]).lag, 34)
  const next = pulse(201)
  assert.equal(room.tick, 12)
  assert.deepEqual(room.roster[0].r, expected.roster[0].r)
  assert.equal(sent.length, 2)
  assert.equal(sent[1].tick, 12)
  assert.equal(unpackFrame(sent[1]).lag, 134)
  assert.ok(Math.abs(next - (1000 * 13) / 60) < 0.0001)
  pulse(217)
  pulse(234)
  pulse(251)
  assert.equal(sent.length, 3)
  assert.equal(sent[2].lag, 1)
  pulse(10251)
  assert.equal(room.tick, 45)
  assert.equal(sent.length, 4)
  assert.ok(sent[3].lag > 9900)
})

test('a finish during server catch-up always sends the final snapshot before results', () => {
  const sent = []
  const socket = { readyState: WebSocket.OPEN, bufferedAmount: 0, send: (s) => sent.push(JSON.parse(s)) }
  const room = { roster: [{ slot: 0, socket, compact: true }] }
  newRace(room)
  room.tick = 1200
  room.roster[0].r.s = LENGTH - 0.02
  sent.length = 0
  raceClock([room], 0)(267)
  assert.equal(room.tick, 1201)
  assert.deepEqual(
    sent.map((e) => e.type),
    ['pack', 'room']
  )
  assert.ok(unpackFrame(sent[0]).states[0].r.finish > 20)
  assert.equal(sent[1].phase, 'results')
})

async function host(t, count, map) {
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
  first.send({ type: 'create', name: 'A', inline: true, map })
  assert.equal((await first.read('joined')).slot, 0)
  const room = await first.read('room')
  assert.equal(room.riders[0].inline, true)
  assert.equal(room.map, map === sakura.id ? sakura.id : sunset.id)
  return { clients, room: rooms.get(room.code), code: room.code }
}

test('room map stays with the host and each rider can only change their own lobby gear', async (t) => {
  const {
    clients: [a, b, c],
    room,
    code,
  } = await host(t, 3, 'unknown')
  b.send({ type: 'join', code, map: sakura.id })
  assert.equal((await b.read('room')).map, sunset.id)
  b.send({ type: 'map', map: sakura.id })
  b.send({ type: 'gear', slot: 0, inline: true, gear: { number: 31, helmet: 99, boots: 2, score: 800 } })
  for (const peer of [a, b]) {
    const update = await peer.read('room', (m) => m.riders[1]?.gear.number === 31)
    assert.equal(update.map, sunset.id)
    assert.equal(update.riders[0].gear.number, 7)
    assert.equal(update.riders[1].inline, true)
    assert.equal(update.riders[1].gear.helmet, 1)
    assert.equal(update.riders[1].gear.boots, 2)
    assert.equal(update.riders[1].gear.score, undefined)
  }
  a.send({ type: 'map', map: sakura.id })
  await b.read('room', (m) => m.map === sakura.id)
  a.send({ type: 'map', map: '__proto__' })
  a.send({ type: 'ping', id: 1 })
  await a.read('pong')
  c.send({ type: 'join', code })
  assert.equal((await c.read('room')).map, sakura.id)
  a.ws.close()
  const handoff = await b.read('room', (m) => m.host === 1)
  assert.equal(handoff.map, sakura.id)
  await c.read('room', (m) => m.phase === 'lobby' && m.host === 1)
  b.send({ type: 'start' })
  await c.read('room', (m) => m.phase === 'race')
  b.send({ type: 'gear', gear: { number: 12 }, inline: false })
  b.send({ type: 'map', map: sunset.id })
  b.send({ type: 'ping', id: 2 })
  await b.read('pong')
  assert.equal(room.course, sakura)
  assert.equal(room.roster[0].gear.number, 31)
  assert.equal(room.roster[0].inline, true)
  room.tick = 6000
  for (const p of room.roster) Object.assign(p.r, { s: sakura.length - 0.01, speed: 25 })
  assert.equal((await c.read('room', (m) => m.phase === 'results')).map, sakura.id)
  b.send({ type: 'again' })
  assert.equal(
    (
      await c.read(
        'room',
        (m) => m.phase === 'lobby' && m.host === 1 && m.riders.length === 2 && m.riders[0].gear.number === 31
      )
    ).map,
    sakura.id
  )
  b.send({ type: 'map', map: sunset.id })
  await c.read('room', (m) => m.map === sunset.id)
})

test('two rooms can complete different courses concurrently with independent ramps and finish lines', () => {
  const rooms = [sakura, sunset].map((course) => {
    const room = { course, roster: [{ slot: 0, socket: { readyState: 3 } }] }
    newRace(room)
    room.tick = 0
    const [s, x] = sakura.ramps[0]
    Object.assign(room.roster[0].r, { s: s - 0.1, x })
    advance(room)
    assert.equal(room.roster[0].r.height > 0, course === sakura)
    newRace(room)
    return room
  })
  for (let i = 0; i < 60 * 220; i++) for (const room of rooms) advance(room)
  for (const room of rooms) {
    assert.equal(room.phase, 'results')
    assert.equal(room.roster[0].r.s, room.course.length)
    assert.ok(room.roster[0].r.finish > 0)
  }
})
test('two sockets join, only the host starts, only the server scores, both receive results and can replay', async (t) => {
  const {
    clients: [a, b, c],
    room,
    code,
  } = await host(t, 3)
  b.send({
    type: 'join',
    name: 'B',
    code: code.toLowerCase(),
    gear: { number: 42, jersey: -1, wheels: 2, helmet: 'red', deck: 3, score: 5000 },
  })
  assert.equal((await b.read('joined')).slot, 1)
  const lobby = await a.read('room', (m) => m.riders.length === 2)
  assert.deepEqual(lobby.riders[1].gear, {
    number: 42,
    jersey: 1,
    pattern: 1,
    wheels: 2,
    helmet: 1,
    deck: 3,
    boots: 0,
    rollers: 0,
  })
  a.send({ type: 'ping', id: 92 })
  assert.equal((await a.read('pong')).id, 92)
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
  a.send({ type: 'input', tuck: true, seq: 4 })
  b.send({ type: 'input', turn: 0, jump: false })
  const racing = await a.read('frame', (m) => m.tick > 4)
  assert.equal(racing.states[0].ack, 4)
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
