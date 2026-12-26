import { chromium, webkit } from 'playwright'
import WebSocket from 'ws'
import { chromiumOptions } from './chromium.js'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { attachRaces } from '../server/races.js'
import { LENGTH, sakura } from '../src/course.js'
import { createRider } from '../src/simulation.js'

const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0, hmr: false } })
const { rooms } = attachRaces(server.httpServer)
await server.listen()
const base = 'http://127.0.0.1:' + server.httpServer.address().port
await mkdir('.checks', { recursive: true })
const errors = []
const browser =
  process.env.BROWSER === 'webkit'
    ? await webkit.launch({ headless: true })
    : await chromium.launch(chromiumOptions())
const btn = (page, action) => page.locator('[data-action="' + action + '"]:visible').first()
const wait = async (page, selector) => page.locator(selector).first().waitFor({ state: 'visible' })
const mapButton = (page, id) => page.locator(`[data-map="${id}"]:visible`)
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
  const choose = (p, field, i) => p.locator(`[data-pick="${field}"][data-value="${i}"]`).click()
  await btn(page, 'customize').click()
  await choose(page, 'jersey', 3)
  await choose(page, 'helmet', 2)
  await page.locator('[data-step=pattern][data-by="-1"]').click()
  await page.fill('#race-number', '38')
  await page.locator('[data-tab=ride]').click()
  await choose(page, 'deck', 1)
  await choose(page, 'wheels', 3)
  await btn(page, 'save-gear').click()
  await page.reload()
  await btn(page, 'customize').click()
  assert.equal(await page.inputValue('#race-number'), '38')
  assert.equal(await page.locator('[data-choice=pattern]').textContent(), 'Midnight')
  await page.locator('[data-reset]').click()
  assert.equal(await page.inputValue('#race-number'), '07')
  await page.keyboard.press('Escape')
  await btn(page, 'inline').click()
  assert.equal(await btn(page, 'inline').getAttribute('aria-pressed'), 'true')
  await btn(page, 'customize').click()
  assert.equal(await page.inputValue('#race-number'), '38')
  await page.locator('[data-tab=ride]').click()
  await choose(page, 'boots', 2)
  await choose(page, 'rollers', 4)
  await btn(page, 'save-gear').click()
  const chosen = { number: 38, pattern: 2, jersey: 3, helmet: 2, deck: 1, wheels: 3, boots: 2, rollers: 4 }
  assert.deepEqual(
    await page.evaluate(() => JSON.parse(localStorage.getItem('highway-roll-v2')).gear),
    chosen
  )
  console.log('PASS  outfit and both skate types, save, reload, reset and cancel')
  // Simulate a save from before the map picker. A new map must never
  // inherit the coast's personal bests or wipe the existing kit.
  await page.evaluate(() => {
    const key = 'highway-roll-v2'
    const saved = JSON.parse(localStorage.getItem(key))
    delete saved.records
    localStorage.setItem(key, JSON.stringify({ ...saved, bestTime: 115, bestStyle: 470 }))
  })
  await page.reload()
  await wait(page, '#home')
  await mapButton(page, 'sakura').click()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('highway-roll-v2')))
  assert.deepEqual(saved.records, { sunset: { bestTime: 115, bestStyle: 470 } })
  assert.deepEqual(saved.gear, chosen)
  await page.reload()
  await wait(page, '#home')
  assert.equal(await mapButton(page, 'sakura').getAttribute('aria-pressed'), 'true')
  assert.match(await page.getAttribute('#game', 'aria-label'), /Sakura Ridge/)
  await capture(page, 'sakura-menu')
  await btn(page, 'solo').click()
  await page.waitForFunction(() => document.querySelector('#to-go').textContent === '2.8 km left')
  await page.waitForFunction(() => Number(document.querySelector('#speed strong').textContent) > 0)
  await capture(page, 'sakura-ride')
  await page.keyboard.press('Escape')
  await btn(page, 'home').click()
  assert.equal(await mapButton(page, 'sakura').getAttribute('aria-pressed'), 'true')
  await mapButton(page, 'sunset').click()
  assert.match(await page.getAttribute('#game', 'aria-label'), /Sunset Pass/)
  console.log('PASS  Sakura solo selection, reload, HUD and return to the coast')
  await btn(page, 'settings').click()
  await page.selectOption('select[name=quality]', 'ultra')
  await page.waitForFunction(() => document.getElementById('game').width >= 960)
  await capture(page, 'quality')
  await btn(page, 'close').click()
  await capture(page, 'high-end')
  await btn(page, 'settings').click()
  await page.selectOption('select[name=quality]', 'medium')
  await page.locator('input[name=radio]').check()
  await page.locator('input[name=telemetry]').check()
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
  await mapButton(mobile, 'sakura').tap()
  await btn(mobile, 'multi').tap()
  await wait(mobile, '#nickname')
  assert.ok(await mobile.locator('#viewport').evaluate((el) => el.clientWidth < el.clientHeight))
  await capture(mobile, 'portrait-entry')
  await btn(mobile, 'create').tap()
  await wait(mobile, '.code b')
  const firstRoom = rooms.get(await mobile.textContent('.code b'))
  assert.equal(firstRoom.course, sakura)
  await capture(mobile, 'portrait-lobby')
  await btn(mobile, 'customize').tap()
  await capture(mobile, 'portrait-outfit')
  await mobile.setViewportSize({ width: 320, height: 568 })
  await mobile.locator('[data-tab=ride]').tap()
  await mobile.waitForFunction(() => document.querySelector('#viewport').clientWidth === 320)
  assert.ok(await mobile.locator('#editor').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
  await capture(mobile, 'portrait-ride')
  firstRoom.roster[0].socket.close()
  await wait(mobile, '#home')
  await mobile.waitForURL(base + '/')
  assert.equal(await mobile.locator('#editor').isVisible(), false)
  assert.equal(await mobile.locator('#multiplayer').isVisible(), false)
  await mobile.setViewportSize({ width: 390, height: 844 })
  await mapButton(mobile, 'sunset').tap()
  console.log('PASS  portrait join, host course, small phone editor and disconnect during editing')
  await btn(mobile, 'customize').tap()
  assert.ok(await mobile.locator('#editor').evaluate((el) => el.clientHeight >= el.scrollHeight))
  await mobile.locator('[data-tab=ride]').tap()
  await mobile.locator('[data-pick=deck][data-value="3"]').tap()
  await btn(mobile, 'save-gear').tap()
  await btn(mobile, 'solo').tap()
  await wait(mobile, '#touch')
  const left = await mobile.locator('[data-drive=ArrowLeft]').boundingBox()
  const right = await mobile.locator('[data-drive=ArrowRight]').boundingBox()
  assert.ok(left.height > 80 && left.width > 80)
  const drag = async (box) => mobile.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await drag(left)
  await mobile.mouse.down()
  await wait(mobile, '[data-drive=ArrowLeft].held')
  await drag(right)
  await wait(mobile, '[data-drive=ArrowRight].held')
  assert.equal(await mobile.locator('.steer .held').count(), 1)
  await mobile.mouse.up()
  assert.equal(await mobile.locator('.steer .held').count(), 0)
  const canZoom = () =>
    mobile.evaluate(() =>
      document.dispatchEvent(new Event('gesturestart', { bubbles: true, cancelable: true }))
    )
  assert.equal(await canZoom(), false)
  const hasTouch = await mobile.locator('[data-drive=Space]').isVisible()
  assert.equal(hasTouch, true)
  await mobile.waitForFunction(() => Number(document.querySelector('#speed strong').textContent) > 0)
  await mobile.locator('[data-drive=Space]').tap()
  await mobile.waitForFunction(() => Number(document.querySelector('#points').textContent) > 0)
  await capture(mobile, 'touch')
  // Chromium's headless shell cannot resize its host window while it is
  // in native fullscreen. Rotate the emulated screen without resizing it.
  const chrome = browser.browserType() === chromium
  const session = chrome ? await mobile.context().newCDPSession(mobile) : null
  if (session)
    await session.send('Emulation.setDeviceMetricsOverride', {
      mobile: true,
      width: 844,
      height: 390,
      screenWidth: 844,
      screenHeight: 390,
      deviceScaleFactor: 1,
      screenOrientation: { type: 'landscapePrimary', angle: 90 },
    })
  else await mobile.setViewportSize({ width: 844, height: 390 })
  await mobile.waitForFunction(() => document.getElementById('game').getBoundingClientRect().width > 840)
  if (session) {
    const point = async (key, id) => {
      const b = await mobile.locator('[data-drive=' + key + ']').boundingBox()
      return { id, x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }
    const one = await point('ArrowLeft', 1),
      two = await point('ArrowUp', 2),
      across = await point('ArrowRight', 1)
    const input = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
    await input('touchStart', one)
    await input('touchStart', one, two)
    await wait(mobile, '[data-drive=ArrowUp].held')
    await input('touchMove', across, two)
    await wait(mobile, '[data-drive=ArrowRight].held')
    assert.equal(await mobile.locator('[data-drive].held').count(), 2)
    await input('touchEnd')
    assert.equal(await mobile.locator('[data-drive].held').count(), 0)
    assert.equal(await mobile.evaluate(() => visualViewport.scale), 1)
    // Simulate a page that was magnified before the race. Even when the
    // browser zooms, controls remain inside the visible rectangle.
    await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.5 })
    await mobile.waitForFunction(
      () => Math.abs(document.getElementById('game').getBoundingClientRect().width - visualViewport.width) < 2
    )
    await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
    await mobile.waitForFunction(() => document.getElementById('game').getBoundingClientRect().width > 840)
    await session.detach()
  }
  await capture(mobile, 'touch-wide')
  await btn(mobile, 'pause').tap()
  await wait(mobile, '[data-view=pause]')
  assert.equal(await canZoom(), true)
  console.log('PASS  phone landscape wrapper and touch actions')
  await btn(mobile, 'home').tap()
  await btn(mobile, 'multi').tap()
  assert.equal(await mobile.locator('#panel').isVisible(), false)
  assert.equal(new URL(mobile.url()).hash, '#multiplayer')
  await mobile.fill('#code', '123')
  await btn(mobile, 'join').tap()
  assert.match(await mobile.textContent('#connection'), /five-character/)
  await mobile.goBack()
  await wait(mobile, '#home')
  await btn(mobile, 'multi').tap()
  await btn(mobile, 'create').tap()
  await wait(mobile, '.code b')
  const mobileCode = await mobile.locator('.code b').textContent()
  assert.equal(new URL(mobile.url()).hash, '#lobby/' + mobileCode)
  assert.equal(await btn(mobile, 'start').isDisabled(), true)
  await btn(mobile, 'customize').tap()
  assert.equal(await mobile.textContent('[data-room-count]'), '1 / 6')
  await mobile.fill('#race-number', '52')
  await capture(mobile, 'mobile-lobby-editor')
  const pack = []
  try {
    for (let i = 1; i <= 5; i++) {
      const ws = new WebSocket(base.replace('http:', 'ws:') + '/race')
      pack.push(ws)
      ws.once('open', () =>
        ws.send(
          JSON.stringify({
            type: 'join',
            code: mobileCode,
            name: 'Long name rider' + i,
            inline: i % 2 === 1,
          })
        )
      )
    }
    await mobile.waitForFunction(() => document.querySelectorAll('.riders > div').length === 6)
    assert.equal(await mobile.textContent('[data-room-count]'), '6 / 6')
    assert.equal(await mobile.inputValue('#race-number'), '52')
    await mobile.goBack()
    await wait(mobile, '.riders')
    assert.equal(await mobile.textContent('.riders > :first-child .bib'), '07')
    assert.equal(rooms.get(mobileCode).roster.length, 6)
    const fits = (selector) =>
      mobile
        .locator(selector)
        .evaluate((el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1)
    assert.ok(await fits('#multiplayer'), 'All six riders and Start race must fit on the phone')
    await capture(mobile, 'mobile-lobby')
    await btn(mobile, 'start').tap()
    const full = rooms.get(mobileCode)
    await wait(mobile, '#hud')
    await mobile.waitForFunction(() => document.querySelector('#timer').textContent >= '0:01.00')
    for (const p of full.roster) Object.assign(p.r, { s: LENGTH - 0.03, speed: 20, score: p.slot * 5 })
    await wait(mobile, '.awards')
    assert.ok(await fits('#panel'), 'Results and Back to lobby must fit on the phone')
    await capture(mobile, 'mobile-results')
    console.log('PASS  full six-rider phone lobby and results fit without scrolling')
  } finally {
    for (const socket of pack) socket.terminate()
    await mobile.close()
  }
  const peer = await openPage(720, 405)
  for (const p of [page, peer]) {
    await btn(p, 'multi').click()
    await p.fill('#nickname', p === page ? 'Host' : 'Friend')
  }
  await btn(page, 'create').click()
  await wait(page, '.code b')
  const code = await page.locator('.code b').textContent()
  await peer.goto(base + '/#lobby/' + code)
  await peer.waitForFunction((c) => document.querySelector('#code')?.value === c, code)
  assert.equal(rooms.get(code).roster.length, 1)
  await peer.fill('#nickname', 'Friend')
  await peer.fill('#code', code)
  await btn(peer, 'join').click()
  await wait(peer, '.riders')
  await peer.waitForFunction(() => document.querySelector('.riders').textContent.includes('38'))
  assert.equal(await mapButton(peer, 'sakura').count(), 0)
  await btn(peer, 'inline').click()
  await peer.waitForFunction(
    () => document.querySelector('#multiplayer [data-action=inline]').getAttribute('aria-pressed') === 'true'
  )
  await btn(peer, 'customize').click()
  assert.equal(await peer.locator('[data-save-hint]').isVisible(), true)
  assert.equal(await peer.inputValue('#race-number'), '12')
  await peer.fill('#race-number', '62')
  await choose(peer, 'jersey', 4)
  await mapButton(page, 'sakura').click()
  await peer.waitForFunction(() => document.querySelector('.host-map').textContent.includes('Sakura Ridge'))
  assert.equal(await peer.inputValue('#race-number'), '62')
  await peer.locator('[data-tab=ride]').click()
  await choose(peer, 'boots', 3)
  await btn(peer, 'save-gear').click()
  await page.waitForFunction(() => document.querySelector('.riders').textContent.includes('62'))
  assert.equal(rooms.get(code).roster[1].gear.jersey, 4)
  assert.equal(rooms.get(code).roster[1].gear.boots, 3)
  await peer.waitForURL('**/#lobby/' + code)
  await peer.waitForFunction(
    () => document.querySelector('.riders > :nth-child(2) .bib').textContent === '62'
  )
  await peer.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  )
  await capture(peer, 'lobby-guest')
  await capture(page, 'lobby')
  await btn(peer, 'customize').click()
  assert.equal(await peer.inputValue('#race-number'), '62')
  assert.equal(await peer.getAttribute('[data-pick=jersey][data-value="4"]', 'aria-pressed'), 'true')
  await peer.fill('#race-number', '99')
  await btn(page, 'start').click()
  await Promise.all([page, peer].map((p) => wait(p, '#hud')))
  assert.equal(await peer.locator('#editor').isVisible(), false)
  assert.equal(rooms.get(code).roster[1].gear.number, 62)
  for (const client of [page, peer]) {
    assert.match(await client.getAttribute('#game', 'aria-label'), /Sakura Ridge/)
    await client.waitForFunction(() => document.querySelector('#to-go').textContent.startsWith('2.8 km'))
  }
  console.log(
    'PASS  lobby URL, rider updates during editing, host map, saved gear and race launch during an edit'
  )
  await peer.keyboard.down('w')
  await page.waitForFunction(() => Number(document.querySelector('#speed strong').textContent) > 0)
  await page.waitForFunction(() => document.getElementById('telemetry').textContent.includes('ping'))
  assert.match(await page.locator('#telemetry').textContent(), /ms max/)
  assert.match(await page.locator('#telemetry').textContent(), /Server lag · \d+ ms max/)
  await capture(page, 'multiplayer')
  const room = rooms.get(code)
  // Set up a side impact on the first straight. Both displays should
  // acknowledge the same hit before we shorten the rest of the race.
  const displays = [page, peer]
  await Promise.all(
    displays.map(async (p) => {
      await p.waitForFunction(() => document.getElementById('timer').textContent >= '0:01.20')
      // Subscribe before impact. A later trick can replace the brief notice
      // between Playwright's polling callbacks, especially on slow hardware.
      await p.evaluate(() => {
        const pop = document.querySelector('#pop')
        const observer = new MutationObserver(() => {
          if (!pop.hidden && pop.querySelector('b').textContent === 'Bump') {
            window.sawContact = true
            observer.disconnect()
          }
        })
        observer.observe(pop, {
          attributes: true,
          attributeFilter: ['hidden'],
          childList: true,
          subtree: true,
        })
      })
    })
  )
  for (const p of room.roster) {
    const side = p.slot === 0 ? 1 : -1
    Object.assign(p.r, createRider(p.slot), { x: 0.386 * side, s: 18, lateral: -side * 4, speed: 17 })
  }
  const beforeImpact = room.tick
  for (let i = 0; i < 200 && room.tick === beforeImpact; i++)
    await new Promise((resolve) => setTimeout(resolve, 5))
  assert.ok(room.tick > beforeImpact, 'server clock stopped')
  assert.ok(room.roster[0].r.x - room.roster[1].r.x >= 0.71, 'server did not separate riders')
  await Promise.all(
    displays.map(async (p, index) => {
      try {
        await p.waitForFunction(() => window.sawContact, null, { timeout: 8000 })
      } catch (error) {
        const hud = await p.locator('#hud').innerText()
        throw new Error(
          'Missing contact notice on client ' + index + ' at server tick ' + beforeImpact + '\n' + hud,
          { cause: error }
        )
      }
    })
  )
  console.log('PASS  both clients report rider contact and separate on the server')
  // Move the finish closer for this integration check. The server unit test
  // covers a complete real-length race with its normal countdown and timeout.
  assert.equal(room.roster.length, 2)
  assert.equal(room.roster[0].inline, true)
  assert.deepEqual(room.roster[0].gear, chosen)
  assert.ok(room.roster.every((p) => p.compact))
  Object.assign(room.roster[0].r, { s: sakura.length - 0.09, speed: 10, score: 820 })
  Object.assign(room.roster[1].r, { s: sakura.length - 0.04, speed: 20, score: 220 })
  await Promise.all([page, peer].map((p) => wait(p, '.awards')))
  assert.deepEqual(await page.locator('.awards strong').allTextContents(), ['Friend', 'Host'])
  assert.deepEqual(await peer.locator('.awards strong').allTextContents(), ['Friend', 'Host'])
  await capture(peer, 'results')
  await btn(page, 'again').click()
  await wait(peer, '.riders')
  assert.match(await peer.textContent('.host-map'), /Sakura Ridge/)
  assert.equal(await mapButton(page, 'sakura').getAttribute('aria-pressed'), 'true')
  await btn(page, 'home').click()
  await wait(page, '#home')
  assert.equal(await mapButton(page, 'sunset').getAttribute('aria-pressed'), 'true')
  await peer.waitForFunction(() => document.querySelectorAll('.riders>div').length === 1)
  assert.equal(await mapButton(peer, 'sakura').getAttribute('aria-pressed'), 'true')
  await mapButton(peer, 'sunset').click()
  await peer.waitForFunction(
    () => document.querySelector('#multiplayer [data-map=sunset]').getAttribute('aria-pressed') === 'true'
  )
  // We followed the invitation from the multiplayer entry screen above.
  // Back must return there first and release the former host's slot.
  await peer.goBack()
  await wait(peer, '#code')
  assert.equal(new URL(peer.url()).hash, '#multiplayer')
  await peer.goBack()
  await wait(peer, '#home')
  await peer.close()
  console.log('PASS  two real clients, results, independent awards, replay and disconnect')
  assert.deepEqual(errors, [])
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
  await server.close()
}
