import { icon, boardIcon, inlineIcon, wordmark } from './icons.js'
import { COURSE, LENGTH } from './course.js'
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

export function mount() {
  $('#viewport').insertAdjacentHTML(
    'beforeend',
    `
  <div id="grade"></div>
  <main id="home">
    <div class="start">
      <h1>${wordmark}</h1>
      <div class="location">${icon('pin')}<b>${COURSE}</b><i></i>${distance(LENGTH)}</div>
      <div class="options">
        <div class="gear" role="group" aria-label="Choose your ride">
          <button data-action="longboard" aria-pressed="true">${boardIcon}Longboard</button>
          <button data-action="inline" aria-pressed="false">${inlineIcon}Inline skates</button>
        </div>
        ${action('solo', 'Ride solo', true)}
        ${action('multi', 'Multiplayer', false, 'people')}
      </div>
    </div>
    <nav class="utilities" aria-label="Game options">
      ${round('sound', 'volume', 'Mute sound')}${round('settings', 'settings', 'Settings')}${round('fullscreen', 'expand', 'Full screen')}
    </nav>
    <button data-action="controls" class="controls-link text-btn">${icon('gamepad')}Controls</button>
    <button data-action="radio" class="radio text-btn" aria-pressed="false">${icon('music')}<span>Radio off</span></button>
  </main>
  <section id="hud" hidden aria-label="Race"></section>
  <dialog id="panel" aria-labelledby="panel-title"></dialog>
  <div id="message" role="status" hidden></div>
  `
  )
}
