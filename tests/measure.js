import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { access } from 'node:fs/promises'
import { serveAsset } from '../server/assets.js'
import { chromiumPath } from './chromium.js'

const presets = process.argv.slice(2)
if (!presets.length) presets.push('high', 'medium', 'low')
if (!presets.every((p) => ['high', 'medium', 'low', 'auto'].includes(p)))
  throw Error('Choose high, medium, low or auto.')
await access(new URL('../dist/index.html', import.meta.url)).catch(() => {
  throw Error('Run npm run build before measuring.')
})
const server = createServer(serveAsset).listen(0, '127.0.0.1')
await once(server, 'listening')
try {
  for (const quality of presets) {
    const browser = await chromium.launch({
      executablePath: chromiumPath(),
      headless: true,
      args: ['--enable-unsafe-swiftshader'],
    })
    try {
      const page = await browser.newPage({ viewport: { width: 1024, height: 576 } })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text())
      })
      await page.addInitScript((q) => {
        localStorage.setItem('highway-roll-v2', JSON.stringify({ quality: q, motion: true, sound: false }))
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
      }, quality)
      await page.goto('http://127.0.0.1:' + server.address().port)
      await page.waitForFunction(() => window.measurement)
      await page.locator('[data-action="solo"]').first().click()
      await page.keyboard.down('w')
      await page.waitForFunction(() => Number(document.querySelector('#speed strong').textContent) > 60)
      const results = await page.evaluate(async () => {
        const canvas = document.getElementById('game')
        const next = () => new Promise((done) => requestAnimationFrame(done))
        let prev = await next()
        const delta = []
        for (let i = 0; i < 60; i++) {
          const now = await next()
          delta.push(now - prev)
          prev = now
        }
        delta.sort((a, b) => a - b)
        const resources = [
          ...performance.getEntriesByType('navigation'),
          ...performance.getEntriesByType('resource'),
        ]
        return {
          ...window.measurement,
          bodyBytes: resources.reduce((sum, item) => sum + item.encodedBodySize, 0),
          resolution: canvas.width + '×' + canvas.height,
          medianFrameMs: +delta[29].toFixed(2),
          p95FrameMs: +delta[56].toFixed(2),
        }
      })
      if (errors.length || !results.valid) throw Error(errors.join('\n') || 'Invalid first frame')
      console.log(quality, results)
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}
