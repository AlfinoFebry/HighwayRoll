import { once } from 'node:events'
import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { frameVersion, unpackFrame } from '../src/frames.js'
import { courseById, sunset } from '../src/course.js'

// Ride the actual Docker course in real time. Only the four clients without
// a display use the wire protocol directly. Both browsers use the normal UI.
const port = Number(process.env.HIGHWAY_ROLL_PORT || 4175)
const course = courseById(process.env.HIGHWAY_ROLL_MAP || sunset.id)
assert.ok(course, 'Unknown HIGHWAY_ROLL_MAP')
const origin = 'http://127.0.0.1:' + port
const errors = []
const clients = []
const browsers = []
const button = (page, key) => page.locator('[data-action="' + key + '"]').first()
async function openRider(mobile) {
  const browser = mobile
    ? await webkit.launch({ headless: true })
    : await chromium.launch({ headless: true, channel: 'chrome', args: ['--force_high_performance_gpu'] })
  browsers.push(browser)
  const page = await browser.newPage(
    mobile
      ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: 1600, height: 900 } }
  )
  page.setDefaultTimeout(45000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript((touch) => {
    const setup = touch
      ? {
          quality: 'auto',
          name: 'Nova',
          inline: true,
          gear: { helmet: 1, jersey: 1, boots: 3, rollers: 4, pattern: 1, number: 25 },
        }
      : {
          quality: 'ultra',
          name: 'Robin',
          inline: false,
          gear: { helmet: 4, jersey: 4, pattern: 2, deck: 1, wheels: 2, number: 42 },
        }
    localStorage.setItem(
      'highway-roll-v2',
      JSON.stringify({ ...setup, telemetry: true, motion: true, sound: false })
    )
  }, mobile)
  await page.goto(origin)
  await button(page, 'multi').click()
  return page
}

async function observe(page) {
  await page.waitForSelector('#hud')
  await page.evaluate(() => {
    const canvas = document.getElementById('game')
    const labels = document.getElementById('nameplates')
    const timer = document.getElementById('timer')
    const metrics = (window.metrics = {
      frames: 0,
      rewinds: 0,
      longest: 0,
      stalls: [],
      zoom: false,
      sizes: [],
      buffers: [],
      overlaps: 0,
    })
    let previous,
      previousTime = ''
    function monitor(now) {
      if (document.querySelector('.results')) return
      requestAnimationFrame(monitor)
      const time = timer.textContent
      if (time === '0:00.00') return
      if (time < previousTime) metrics.rewinds++
      previousTime = time
      if (previous !== undefined) {
        const gap = Math.round(now - previous)
        if (gap > 200 && metrics.stalls.length < 8) metrics.stalls.push([time, gap])
        metrics.longest = Math.max(metrics.longest, gap)
      }
      previous = now
      if (window.visualViewport.scale > 1.001) metrics.zoom = true
      // Sample layout periodically. Avoid a forced layout read on every draw.
      if (metrics.frames++ % 24 !== 0) return
      const rect = canvas.getBoundingClientRect()
      const size = Math.round(rect.width) + 'x' + Math.round(rect.height)
      const buffer = canvas.width + 'x' + canvas.height
      if (!metrics.sizes.includes(size)) metrics.sizes.push(size)
      if (!metrics.buffers.includes(buffer)) metrics.buffers.push(buffer)
      const seen = []
      for (const el of labels.children) {
        if (el.hidden) continue
        const a = el.getBoundingClientRect()
        if (seen.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top))
          metrics.overlaps++
        seen.push(a)
      }
    }
    requestAnimationFrame(monitor)
  })
}

let latest,
  bumped = false
async function join(code, slot) {
  const ws = new WebSocket(origin.replace('http:', 'ws:') + '/race', { origin })
  clients.push(ws)
  ws.on('error', (error) => errors.push(error.message))
  await once(ws, 'open')
  let seq = 0
  const input = (controls) => ws.send(JSON.stringify({ type: 'input', tuck: true, seq: ++seq, ...controls }))
  ws.on('message', (data) => {
    const msg = JSON.parse(data)
    if (msg.type === 'error') errors.push(msg.message)
    if (ws.readyState !== WebSocket.OPEN) return
    if (msg.type === 'room' && msg.phase === 'race') input({})
    if (msg.type !== 'pack') return
    const frame = unpackFrame(msg)
    if (frame.tick <= 0) return
    latest = frame
    bumped ||= frame.states.some((p) => p.r.bump > 0)
    const r = frame.states.find((a) => a.slot === slot).r
    if (r.finish) return
    const target = 1.6 * Math.sin(frame.tick * 0.012 + slot * 1.1)
    const turn = Math.max(-1, Math.min(1, (target - r.x) * 0.24 - r.lateral * 0.04))
    input({ turn, jump: (frame.tick + 21 * slot) % 252 === 0 })
  })
  ws.send(
    JSON.stringify({
      type: 'join',
      name: ['Mika', 'Remy', 'Jules', 'Kai'][slot - 2],
      inline: slot % 2 === 1,
      code,
      gear: {
        jersey: [2, 0, 3, 5][slot - 2],
        helmet: slot,
        pattern: slot % 3,
        boots: slot % 4,
        deck: slot % 4,
      },
      frames: frameVersion,
    })
  )
}

async function results(page, size) {
  await page.waitForSelector('.results')
  const stats = await page.evaluate(() => window.metrics)
  console.log(size, stats)
  assert.ok(stats.frames > 0)
  assert.deepEqual(stats.sizes, [size])
  assert.equal(stats.zoom, false)
  assert.equal(stats.rewinds, 0)
  assert.equal(stats.overlaps, 0)
  return {
    standings: await page.locator('.results > div').allTextContents(),
    awards: await page.locator('.awards strong').allTextContents(),
  }
}

try {
  const desktop = await openRider(false),
    phone = await openRider(true)
  await button(desktop, 'create').click()
  const code = await desktop.locator('.code b').textContent()
  const map = desktop.locator(`#multiplayer [data-map="${course.id}"]`)
  await map.click()
  await desktop.waitForSelector(`#multiplayer [data-map="${course.id}"][aria-pressed=true]`)
  await phone.locator('#code').fill(code)
  await button(phone, 'join').click()
  await phone.waitForSelector('.riders')
  assert.equal(await phone.textContent('.host-map b'), course.name)
  for (let i = 2; i < 6; i++) {
    await join(code, i)
    await desktop.waitForFunction((n) => document.querySelectorAll('.riders>div').length === n, i + 1)
  }
  await button(desktop, 'start').click()
  await Promise.all([desktop, phone].map(observe))
  await desktop.keyboard.down('w')
  const tuck = phone.locator('[data-drive=ArrowUp]')
  await tuck.hover()
  await phone.mouse.down()
  await phone.waitForSelector('[data-drive=ArrowUp].held')
  console.log('Playing ' + course.name + ' with Chrome, phone-sized WebKit and four WebSocket riders')
  for (let i = 0; i < 31; i++) {
    await desktop.waitForTimeout(i === 0 ? 4700 : 8400)
    if (await desktop.locator('.results').isVisible()) break
    assert.deepEqual(errors, [])
    console.log(
      await desktop.locator('#timer').textContent(),
      latest?.states.map((p) => Math.round(p.r.s))
    )
    await (i % 2 === 0 ? desktop : phone).keyboard.press('Space')
  }
  const [a, b] = await Promise.all([results(desktop, '1600x900'), results(phone, '844x390')])
  assert.deepEqual(a, b)
  assert.equal(a.standings.length, 7)
  assert.equal(a.awards.length, 2)
  assert.ok(latest.states.every((p) => p.r.finish > 0))
  assert.ok(bumped)
  assert.deepEqual(errors, [])
  console.log('PASS full race, matching results and awards, stable clock, zoom and rider labels')
} finally {
  for (const client of clients) client.terminate()
  await Promise.all(browsers.map((b) => b.close()))
}
