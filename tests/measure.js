import { chromium, webkit } from 'playwright'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { access } from 'node:fs/promises'
import { serveAsset } from '../server/assets.js'
import { chromiumOptions } from './chromium.js'
import WebSocket from 'ws'
import { attachRaces } from '../server/races.js'
import { frameVersion } from '../src/frames.js'
import { courseById, sunset } from '../src/course.js'

const presets = process.argv.slice(2)
const phone = process.env.MEASURE_TOUCH === '1'
const launch = process.env.MEASURE_LAUNCH === '1'
const samples = Math.max(60, Number(process.env.MEASURE_FRAMES) || 60)
const riders = Number(process.env.MEASURE_RIDERS) || 1
const course = courseById(process.env.HIGHWAY_ROLL_MAP || sunset.id)
if (!course) throw Error('Unknown HIGHWAY_ROLL_MAP')
if (!Number.isInteger(riders) || riders < 1 || riders > 6) throw Error('Choose one to six riders.')
if (!presets.length) presets.push('high', 'medium', 'low')
if (!presets.every((p) => ['ultra', 'high', 'medium', 'low', 'auto'].includes(p)))
  throw Error('Choose ultra, high, medium, low or auto.')
await access(new URL('../dist/index.html', import.meta.url)).catch(() => {
  throw Error('Run npm run build before measuring.')
})
const server = createServer(serveAsset).listen(0, '127.0.0.1')
if (riders > 1) attachRaces(server)
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
// One real browser rendering the pack, with other riders on distinct
// WebSockets. Other tabs don't compete for time on the GPU under test.
async function enterRace(page, clients) {
  if (riders === 1) return page.locator('[data-action="solo"]').first().click()
  const click = (action) =>
    page
      .locator('[data-action="' + action + '"]')
      .first()
      .click()
  await click('multi')
  await click('create')
  const code = await page.locator('.code b').textContent()
  for (let i = 1; i < riders; i++) {
    const peer = new WebSocket(origin.replace('http:', 'ws:') + '/race')
    clients.push(peer)
    await once(peer, 'open')
    peer.on('message', (data) => {
      const msg = JSON.parse(data)
      if (msg.type === 'room' && msg.phase === 'race')
        peer.send(JSON.stringify({ type: 'input', seq: 1, tuck: true }))
    })
    peer.send(
      JSON.stringify({ type: 'join', code, name: 'Pace ' + i, inline: i % 2 === 1, frames: frameVersion })
    )
  }
  await page.waitForFunction((n) => document.querySelectorAll('.riders>div').length === n, riders)
  await click('start')
  await page.locator('#hud').waitFor({ state: 'visible' })
}
try {
  for (const quality of presets) {
    const browser =
      process.env.BROWSER === 'webkit'
        ? await webkit.launch({ headless: true })
        : await chromium.launch(chromiumOptions())
    const clients = []
    try {
      const page = await browser.newPage({
        viewport: {
          width: Number(process.env.VIEW_WIDTH) || (phone ? 844 : 1024),
          height: Number(process.env.VIEW_HEIGHT) || (phone ? 390 : 576),
        },
        hasTouch: phone,
        isMobile: phone,
        deviceScaleFactor: phone ? 2 : 1,
      })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      await page.addInitScript(
        ({ quality, map }) => {
          localStorage.setItem(
            'highway-roll-v2',
            JSON.stringify({ quality, map, motion: true, sound: false })
          )
          const observer = new MutationObserver(() => {
            const canvas = document.getElementById('game')
            if (!canvas || document.getElementById('loading')) return
            observer.disconnect()
            const gl = canvas.getContext('webgl2')
            if (!gl) return
            // Wait for real pixels once. Never synchronise WebGL inside a timed ride.
            const sample = new Uint8Array(4)
            gl.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample)
            const firstFrame = Math.round(performance.now())
            const info = gl.getExtension('WEBGL_debug_renderer_info')
            window.measurement = {
              firstFrame,
              renderer: gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
              valid: gl.getError() === 0 && sample.slice(0, 3).some((v) => v > 5),
            }
          })
          observer.observe(document, { childList: true, subtree: true })
        },
        { quality, map: course.id }
      )
      await page.goto(origin)
      await Promise.race([
        page.waitForFunction(() => window.measurement),
        page.waitForEvent('pageerror', { timeout: 0 }).then((error) => {
          throw error
        }),
      ])
      if (launch) {
        // Record links only in this test window. The game's own animation
        // loop and its WebGL objects stay unchanged for normal benchmarks.
        await page.evaluate(() => {
          const gl = document.getElementById('game').getContext('webgl2')
          const link = gl.linkProgram.bind(gl)
          const timer = document.getElementById('timer')
          const count = document.getElementById('count')
          window.measurement.linksWhileMoving = []
          gl.linkProgram = (program) => {
            if (count.textContent === 'Go!' || timer.textContent !== '0:00.00')
              window.measurement.linksWhileMoving.push(timer.textContent)
            link(program)
          }
        })
      }
      await enterRace(page, clients)
      await page.keyboard.down('w')
      if (!launch)
        await page.waitForFunction(() => Number(document.querySelector('#speed strong').textContent) > 60)
      const results = await page.evaluate(
        async ({ samples, launch }) => {
          const canvas = document.getElementById('game')
          const gl = canvas.getContext('webgl2')
          const next = () => new Promise((done) => requestAnimationFrame(done))
          const timer = document.querySelector('#timer')
          let prev = await next()
          let start = performance.now()
          let startTime = timer.textContent
          if (launch) {
            // Start at the last countdown frame to include the cost of Go.
            const deadline = start + 15000
            const speed = document.querySelector('#speed strong')
            let now = prev
            while (speed.textContent === '0') {
              if (now > deadline) throw Error('Race never left the grid')
              prev = now
              start = performance.now()
              startTime = timer.textContent
              now = await next()
            }
            window.measurement.firstMovingFrameMs = +(now - prev).toFixed(2)
            prev = now
            start = performance.now()
          }
          const delta = []
          const stalls = []
          for (let i = 0; i < samples; i++) {
            const now = await next()
            delta.push(now - prev)
            if (now - prev > 33.4 && stalls.length < 6)
              stalls.push([document.querySelector('#timer').textContent, +(now - prev).toFixed(1)])
            prev = now
          }
          // Drain work queued during sampling once. This catches runs where
          // the GPU is several frames behind the requestAnimationFrame clock.
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
          const wallTime = performance.now() - start
          if (startTime === document.querySelector('#timer').textContent || gl.getError() !== gl.NO_ERROR)
            throw Error('Race stopped during measurement')
          delta.sort((a, b) => a - b)
          const resources = [
            ...performance.getEntriesByType('navigation'),
            ...performance.getEntriesByType('resource'),
          ]
          return {
            ...window.measurement,
            bodyBytes: resources.reduce((sum, item) => sum + item.encodedBodySize, 0),
            resolution: canvas.width + '×' + canvas.height,
            frames: samples,
            fps: +((1000 * samples) / wallTime).toFixed(1),
            medianFrameMs: +delta[Math.ceil(samples * 0.5) - 1].toFixed(2),
            p95FrameMs: +delta[Math.ceil(samples * 0.95) - 1].toFixed(2),
            p99FrameMs: +delta[Math.ceil(samples * 0.99) - 1].toFixed(2),
            slowestFrameMs: +delta.at(-1).toFixed(2),
            over33ms: delta.filter((t) => t > 33.4).length,
            stalls,
          }
        },
        { samples, launch }
      )
      if (errors.length || !results.valid) throw Error(errors.join('\n') || 'Invalid first frame')
      console.log(quality, { map: course.id, riders, phone, launch, ...results })
    } finally {
      for (const client of clients) client.terminate()
      await browser.close()
    }
  }
} finally {
  server.close()
}
