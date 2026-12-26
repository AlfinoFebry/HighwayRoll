import { clamp } from './course.js'
import { icon } from './icons.js'
import { $, formatTime, round, number, distance } from './ui.js'
import { touchDevice } from './display.js'
import { nameplates } from './nameplates.js'
import './hud.css'

function touch(key, label, content) {
  return `<button data-drive="${key}" aria-label="${label}">${content}</button>`
}
function write(el, value) {
  const text = String(value)
  if (el.textContent !== text) el.textContent = text
}
function hide(element, hidden) {
  if (element.hidden !== hidden) element.hidden = hidden
}
export function raceHud() {
  const hud = $('#hud')
  // Use fixed outlines for each direction. Flipping a live SVG during
  // the ride can trigger an expensive rasterisation on the first left.
  const rightArrow = 'M9 37V26Q9 13 22 13H34M24 3L34 13L24 23'
  const leftArrow = 'M31 37V26Q31 13 18 13H6M16 3L6 13L16 23'
  hud.innerHTML = `
    <div class="timing">
      <strong id="timer">0:00.00</strong>
      <div class="route"><i id="covered"></i></div>
      <span id="to-go"></span>
      <div id="telemetry" hidden></div>
    </div>
    <div id="corner" aria-hidden="true">
      <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round">
        <path stroke="#1b182ac9" stroke-width="8" d="${rightArrow}"/>
        <path d="${rightArrow}"/>
      </svg>
      <span></span>
    </div>
    <div id="standings" hidden></div>
    <div class="style-readout">
      <div><span>Style</span><strong id="points">0</strong></div>
      ${round('pause', 'pause', 'Pause')}
    </div>
    <div id="speed"><strong>0</strong> km/h</div>
    <div id="pop" hidden><b></b><span></span><i></i></div>
    <div id="count"></div>
    <div id="hint"><kbd>A</kbd> <kbd>D</kbd> Steer <kbd>W</kbd> Tuck <kbd>S</kbd> Brake <kbd>Shift</kbd> Slide <kbd>Space</kbd> Jump</div>
    <div id="nameplates"></div>
    <div id="touch" hidden>
      <div class="steer">${touch('ArrowLeft', 'Steer left', icon('left'))}${touch('ArrowRight', 'Steer right', icon('right'))}</div>
      <div class="tricks">${touch('ArrowDown', 'Brake', icon('brake'))}${touch('ShiftLeft', 'Slide', 'Slide')}${touch('Space', 'Jump', icon('jump'))}${touch('ArrowUp', 'Tuck', 'Tuck')}</div>
    </div>`
  const plates = nameplates(hud)
  const showTouch = touchDevice()
  $('#touch').hidden = !showTouch
  hud.classList.toggle('touch', showTouch)
  const counter = $('#count'),
    pop = $('#pop'),
    hint = $('#hint'),
    rank = $('#standings')
  const timer = $('#timer'),
    speed = $('#speed strong'),
    bar = $('#covered'),
    toGo = $('#to-go'),
    points = $('#points'),
    corner = $('#corner'),
    apex = $('#corner span')
  let previous = '',
    count = '',
    previousEvent = '',
    guiding = false,
    lastCorner = null
  const stats = $('#telemetry')
  let start = 0,
    lastFrame = 0,
    peak = 0,
    frames = 0
  function measure(enabled, now, tier, net) {
    if (!enabled) {
      if (!stats.hidden) stats.hidden = true
      frames = start = peak = lastFrame = 0
      return
    }
    if (!start || now - start > 1800) {
      start = lastFrame = now
      frames = peak = 0
      return
    }
    peak = Math.max(peak, now - lastFrame)
    lastFrame = now
    frames++
    if (now - start < 500) return
    const fps = Math.round((1000 * frames) / (now - start))
    const label = { low: 'Performance', medium: 'Balanced', high: 'High', ultra: 'Ultra' }[tier]
    const metrics = net?.stats()
    const connection = metrics
      ? metrics.age > 250
        ? '\nWaiting for server'
        : `\n${metrics.ping || '–'} ms ping · ${metrics.jitter} ms jitter` +
          (metrics.serverLag == null ? '' : `\nServer lag · ${metrics.serverLag} ms max`)
      : ''
    write(stats, `${fps} FPS · ${label} · ${Math.round(peak)} ms max${connection}`)
    stats.hidden = false
    start = now
    frames = peak = 0
  }
  function update(r, time, others, multi, remaining, sound, { length, corners }) {
    write(timer, formatTime(r.finish || Math.max(0, r.displayTime ?? time)))
    bar.style.transform = 'scaleX(' + clamp(r.s / length, 0, 1) + ')'
    write(toGo, distance(Math.max(0, length - r.s)) + ' left')
    write(speed, r.finish || time < 0 ? 0 : Math.round(r.speed * 3.6))
    write(points, number(r.score))
    let text = time < 0 ? String(Math.ceil(-time)) : time < 0.85 ? 'Go!' : ''
    if (r.finish && multi) text = 'Finished'
    hide(counter, !text)
    if (text !== count) {
      count = text
      counter.textContent = text
      if (text && !r.finish) sound.note(text === 'Go!' ? 880 : 440, 0.24, 0.1)
    }
    hide(hint, showTouch || time > 8 || time < -0.3 || !!r.finish)
    // Distance to the apex. Red means the current tuck will run wide.
    const next = corners.find((c) => c.apex > r.s)
    const away = next ? next.apex - r.s : Infinity
    const reach = Math.max(50, r.speed * 2.55)
    const upcoming = away <= reach && !r.finish && time >= 0
    if (guiding !== upcoming) {
      guiding = upcoming
      corner.setAttribute('aria-hidden', String(!guiding))
      if (!guiding) corner.style.opacity = 0
    }
    if (upcoming) {
      if (lastCorner !== next) {
        lastCorner = next
        const left = next.direction < 0
        for (const path of corner.querySelectorAll('path'))
          path.setAttribute('d', left ? leftArrow : rightArrow)
        corner.querySelector('svg').setAttribute('aria-label', left ? 'Left bend' : 'Right bend')
      }
      corner.classList.toggle('hot', r.speed > next.speed && away < r.speed * 2)
      corner.style.opacity = clamp(Math.min(away / 7, (reach - away) / 12), 0, 1)
      write(apex, Math.ceil(away / 5) * 5 + ' m')
    }
    hide(rank, !multi)
    if (multi) {
      const ahead = others.filter((p) => (p.r.finish ? !r.finish || p.r.finish < r.finish : p.r.s > r.s))
      write(
        rank,
        ahead.length +
          1 +
          ' / ' +
          (others.length + 1) +
          (remaining ? '  ·  ' + Math.ceil(remaining) + 's' : '')
      )
    }
    plates(others, count)
    const message =
      r.hit > 0.28
        ? r.scrape
          ? 'Rail scrape'
          : 'Impact'
        : r.bump > 0 && !r.notice
          ? 'Bump'
          : r.notice > 0
            ? r.event
            : Math.abs(r.drift) > 0.45
              ? 'Sliding'
              : r.air > 0.2
                ? 'Airborne'
                : ''
    hide(pop, !message || time < 1 || !!r.finish)
    if (!pop.hidden) {
      const scored = message === r.event
      if (previousEvent !== r.score && scored) sound.note(676 + r.combo * 46, 0.19, 0.045)
      if (message !== previous || previousEvent !== r.score) {
        pop.querySelector('b').textContent = message
        pop.querySelector('span').textContent = scored
          ? '+' + number(r.points) + (r.combo > 1 ? '  ×' + r.combo : '')
          : ''
      }
      pop.querySelector('i').style.transform = 'scaleX(' + (scored ? r.chain / 3.5 : 1) + ')'
    }
    previous = message
    previousEvent = r.score
  }
  return { update, measure }
}
