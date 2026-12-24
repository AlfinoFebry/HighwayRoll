import { LENGTH, clamp, corners } from './course.js'
import { icon } from './icons.js'
import { $, formatTime, round, number, distance } from './ui.js'
import { touchDevice } from './display.js'
import './hud.css'

function touch(key, label, content) {
  return `<button data-drive="${key}" aria-label="${label}">${content}</button>`
}
export function raceHud() {
  const hud = $('#hud')
  hud.innerHTML = `
    <div class="timing">
      <strong id="timer">0:00.00</strong>
      <div class="route"><i id="covered"></i></div>
      <span id="to-go"></span>
    </div>
    <div id="corner" hidden>
      <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round">
        <path d="M9 37V26Q9 13 22 13H34M24 3L34 13L24 23"/>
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
  const plates = []
  for (let i = 0; i < 6; i++) {
    const label = document.createElement('span')
    $('#nameplates').append(label)
    plates.push(label)
  }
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
    previousEvent = ''
  function update(r, time, others, multi, remaining, sound) {
    timer.textContent = formatTime(r.finish || Math.max(0, time))
    bar.style.transform = 'scaleX(' + clamp(r.s / LENGTH, 0, 1) + ')'
    toGo.textContent = distance(Math.max(0, LENGTH - r.s)) + ' left'
    speed.textContent = r.finish || time < 0 ? 0 : Math.round(r.speed * 3.6)
    points.textContent = number(r.score)
    let text = time < 0 ? String(Math.ceil(-time)) : time < 0.85 ? 'Go!' : ''
    if (r.finish && multi) text = 'Finished'
    counter.hidden = !text
    if (text !== count) {
      count = text
      counter.textContent = text
      if (text && !r.finish) sound.note(text === 'Go!' ? 880 : 440, 0.24, 0.1)
    }
    hint.hidden = showTouch || time > 8 || time < -0.3 || !!r.finish
    // Distance to the apex. Red means the current tuck will run wide.
    const next = corners.find((c) => c.apex > r.s)
    const away = next ? next.apex - r.s : Infinity
    const reach = Math.max(50, r.speed * 2.55)
    corner.hidden = away > reach || !!r.finish || time < 0
    if (!corner.hidden) {
      corner.classList.toggle('left', next.direction < 0)
      corner.classList.toggle('hot', r.speed > next.speed && away < r.speed * 2)
      corner.style.opacity = clamp(Math.min(away / 7, (reach - away) / 12), 0, 1)
      apex.textContent = Math.ceil(away / 5) * 5 + ' m'
    }
    rank.hidden = !multi
    if (multi) {
      const ahead = others.filter((p) => (p.r.finish ? !r.finish || p.r.finish < r.finish : p.r.s > r.s))
      rank.textContent =
        ahead.length +
        1 +
        ' / ' +
        (others.length + 1) +
        (remaining ? '  ·  ' + Math.ceil(remaining) + 's' : '')
    }
    for (const label of plates) label.hidden = true
    for (const p of others)
      if (p.visible) {
        const label = plates[p.slot]
        label.textContent = p.name
        label.hidden = false
        label.style.left = p.screenX * 100 + '%'
        label.style.top = p.screenY * 100 + '%'
      }
    const message =
      r.hit > 0.28
        ? r.scrape
          ? 'Rail scrape'
          : 'Impact'
        : r.notice > 0
          ? r.event
          : Math.abs(r.drift) > 0.45
            ? 'Sliding'
            : r.air > 0.2
              ? 'Airborne'
              : ''
    pop.hidden = !message || time < 1 || !!r.finish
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
  return { update }
}
