import { icon, boardIcon, inlineIcon, wordmark } from './icons.js'
import { courses } from './course.js'
import './style.css'

export const $ = (selector) => document.querySelector(selector)
export const round = (action, key, label) =>
  `<button class="round" data-action="${action}" title="${label}" aria-label="${label}">${icon(key)}</button>`
export const action = (id, label, primary = false, key = 'next') =>
  `<button class="action ${primary ? 'primary' : ''}" data-action="${id}"><span>${label}</span>${icon(key)}</button>`
export const formatTime = (t) =>
  Math.floor(t / 60) +
  ':' +
  String(Math.floor(t % 60)).padStart(2, '0') +
  '.' +
  String(Math.floor(t * 100) % 100).padStart(2, '0')
export const number = (n) => n.toLocaleString('en-US')
export const distance = (d) => (d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km')
export const safe = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )

export const ridePicker = `<div class="gear" role="group" aria-label="Choose your ride">
  <button data-action="longboard" aria-pressed="true">${boardIcon}Longboard</button>
  <button data-action="inline" aria-pressed="false">${inlineIcon}Inline skates</button>
</div>`

export const mapPicker = `<div class="maps" role="group" aria-label="Choose a map">
  ${courses
    .map(
      (c) => `<button data-action="map" data-map="${c.id}" aria-pressed="false">
    ${icon(c.id)}<span><b>${c.name}</b><small>${distance(c.length)}</small></span>
  </button>`
    )
    .join('')}
</div>`

export function reflectChoices(root, course, inline) {
  for (const b of root.querySelectorAll('[data-map]'))
    b.setAttribute('aria-pressed', b.dataset.map === course.id)
  root.querySelector('[data-action=longboard]')?.setAttribute('aria-pressed', !inline)
  root.querySelector('[data-action=inline]')?.setAttribute('aria-pressed', inline)
}

export function mount() {
  $('#viewport').insertAdjacentHTML(
    'beforeend',
    `
  <main id="home">
    <div class="start">
      <h1>${wordmark}</h1>
      <div class="options">
        ${mapPicker}
        ${ridePicker}
        ${action('solo', 'Ride solo', true)}
        ${action('multi', 'Multiplayer', false, 'people')}
      </div>
    </div>
    <nav class="utilities" aria-label="Game options">
      ${round('sound', 'volume', 'Mute sound')}${round('settings', 'settings', 'Settings')}${round('fullscreen', 'expand', 'Full screen')}
    </nav>
    <div class="shortcuts">
      <button data-action="controls" class="controls-link text-btn">${icon('gamepad')}Controls</button>
      <button data-action="customize" class="text-btn">${icon('jersey')}Customize</button>
    </div>
    <button data-action="radio" class="radio text-btn" aria-pressed="false">${icon('music')}<span>Radio off</span></button>
  </main>
  <main id="multiplayer" hidden aria-labelledby="room-title"></main>
  <section id="editor" hidden aria-labelledby="editor-title"></section>
  <section id="hud" hidden aria-label="Race"></section>
  <dialog id="panel" aria-labelledby="panel-title"></dialog>
  <div id="message" role="status" hidden></div>
  `
  )
}
