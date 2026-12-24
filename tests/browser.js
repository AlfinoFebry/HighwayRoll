import { chromium, webkit } from 'playwright'
import { chromiumPath } from './chromium.js'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { attachRaces } from '../server/races.js'
import { LENGTH } from '../src/course.js'

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0, hmr: false } })
const { rooms } = attachRaces(server.httpServer)
await server.listen()
const base = 'http://127.0.0.1:' + server.httpServer.address().port
await mkdir('.checks', { recursive: true })
const errors = []
const browser =
  process.env.BROWSER === 'webkit'
    ? await webkit.launch({ headless: true })
    : await chromium.launch({
        headless: true,
        executablePath: chromiumPath(),
        args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      })
const btn = (page, action) => page.locator('[data-action="' + action + '"]').first()
const wait = async (page, selector) => page.locator(selector).first().waitFor({ state: 'visible' })
const capture = async (page, name) => page.screenshot({ path: '.checks/' + name + '.png', timeout: 60000 })
async function openPage(width = 860, height = 490, mobile = false) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    deviceScaleFactor: 1,
  })
  page.setDefaultTimeout(45000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addInitScript(() => {
    localStorage.setItem('highway-roll-v1', JSON.stringify({ motion: false, quality: 'low' }))
  })
  await page.goto(base)
  await wait(page, '[data-action=solo]')
  return page
}
try {
  const page = await openPage()
  const continuity = await page.evaluate(async () => {
    const { vehicles } = await import('/src/graphics/cars.js')
    const { road, traffic, trafficLane } = await import('/src/course.js')
    const roots = []
    const fleet = vehicles({
      add(node) {
        roots.push(node)
      },
    })
    // Move the camera past the old detail threshold in each lane.
    return traffic.slice(0, 2).map((car) => {
      const expected = road(car.start, trafficLane(car, car.start))
      const samples = [120, 58.2, 57.8, 25, 8].map((d) => {
        fleet.update(car.start - d, 0, 0)
        const root = roots.find((r) => r.visible && r.position.distanceTo(expected) < 0.01)
        const body = root.children[0]
        return [body.geometry.uuid, body.material.uuid, body.material.uniforms.uVisibility.value]
      })
      return samples.every(
        ([shape, paint, opacity]) => shape === samples[0][0] && paint === samples[0][1] && opacity === 1
      )
    })
  })
  assert.deepEqual(continuity, [true, true])
  console.log('PASS  stable traffic geometry and material from 120 m through the old 58 m transition')
  await btn(page, 'inline').click()
  assert.equal(await btn(page, 'inline').getAttribute('aria-pressed'), 'true')
  await btn(page, 'settings').click()
  await page.selectOption('select[name=quality]', 'medium')
  await page.locator('input[name=radio]').check()
  await btn(page, 'close').click()
  await btn(page, 'controls').click()
  await wait(page, '.key-list')
  await page.keyboard.press('Escape')
  await btn(page, 'solo').click()
  await wait(page, '#hud')
  await page.keyboard.down('w')
  await page.waitForFunction(() => Number(document.querySelector('#speed strong').textContent) > 20)
  await page.keyboard.down('Space')
  await page.waitForFunction(() => Number(document.querySelector('#points').textContent) > 0)
  await page.keyboard.up('Space')
  await page.keyboard.up('w')
  await page.keyboard.press('Escape')
  await wait(page, '[data-view=pause]')
  const time = await page.locator('#timer').textContent()
  await page.waitForTimeout(270)
  assert.equal(await page.locator('#timer').textContent(), time)
  await capture(page, 'paused')
  await btn(page, 'restart').click()
  await page.waitForFunction(() => document.querySelector('#points').textContent === '0')
  await page.keyboard.press('Escape')
  await btn(page, 'home').click()
  console.log('PASS  solo ride, gear, settings, controls, scoring, pause and restart')
  const mobile = await openPage(390, 844, true)
  assert.ok(await mobile.locator('#game').evaluate((canvas) => canvas.clientWidth > canvas.clientHeight))
  const box = await mobile.locator('#game').boundingBox()
  assert.ok(Math.abs(box.width - 390) < 1 && Math.abs(box.height - 844) < 1)
  await capture(mobile, 'landscape')
  await btn(mobile, 'solo').tap()
  await wait(mobile, '#touch')
  const hasTouch = await mobile.locator('[data-drive=Space]').isVisible()
  assert.equal(hasTouch, true)
  await mobile.waitForFunction(() => Number(document.querySelector('#speed strong').textContent) > 0)
  await mobile.locator('[data-drive=Space]').tap()
  await mobile.waitForFunction(() => Number(document.querySelector('#points').textContent) > 0)
  await capture(mobile, 'touch')
  await btn(mobile, 'pause').tap()
  await wait(mobile, '[data-view=pause]')
  await mobile.close()
  console.log('PASS  phone landscape wrapper and touch actions')
  const peer = await openPage(720, 405)
  for (const p of [page, peer]) {
    await btn(p, 'multi').click()
    await p.fill('#nickname', p === page ? 'Host' : 'Friend')
  }
  await btn(page, 'create').click()
  await wait(page, '.code b')
  const code = await page.locator('.code b').textContent()
  await peer.fill('#code', code)
  await btn(peer, 'join').click()
  await wait(peer, '.riders')
  await capture(page, 'lobby')
  await btn(page, 'start').click()
  await Promise.all([page, peer].map((p) => wait(p, '#hud')))
  await peer.keyboard.down('w')
  await page.waitForFunction(() => Number(document.querySelector('#speed strong').textContent) > 0)
  await capture(page, 'multiplayer')
  // Move the finish closer for this integration check. The server unit test
  // covers a complete real-length race with its normal countdown and timeout.
  const room = rooms.get(code)
  assert.equal(room.roster.length, 2)
  assert.equal(room.roster[0].inline, true)
  Object.assign(room.roster[0].r, { s: LENGTH - 0.09, speed: 10, score: 820 })
  Object.assign(room.roster[1].r, { s: LENGTH - 0.04, speed: 20, score: 220 })
  await Promise.all([page, peer].map((p) => wait(p, '.awards')))
  assert.deepEqual(await page.locator('.awards strong').allTextContents(), ['Friend', 'Host'])
  assert.deepEqual(await peer.locator('.awards strong').allTextContents(), ['Friend', 'Host'])
  await capture(peer, 'results')
  await btn(page, 'again').click()
  await wait(peer, '.riders')
  await peer.close()
  await page.waitForFunction(() => document.querySelectorAll('.riders>div').length === 1)
  await btn(page, 'home').click()
  await wait(page, '#home')
  console.log('PASS  two real clients, results, independent awards, replay and disconnect')
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
  await server.close()
}
