import { $, action, distance, mapPicker, reflectChoices, ridePicker, safe } from './ui.js'
import { icon, boardIcon, inlineIcon } from './icons.js'
import { kits } from './finishes.js'
import './lobby.css'

const back = (label) => `<button class="text-btn" data-action="home">${icon('back')}${label}</button>`

function riderRow(p, slot, host) {
  const [color, paint] = kits[p.gear.jersey]
  const number = String(p.gear.number).padStart(2, '0')
  // Keep the end of similar rider names visible in the narrow two-column grid.
  const letters = Array.from(p.name)
  const suffix = letters.splice(-3).join('')
  return `<div class="grid-rider" role="listitem">
    <span class="bib${color === 'Graphite' ? ' dark' : ''}" style="--kit:${paint}" title="${color}">${number}</span>
    <b title="${safe(p.name)}"><span>${safe(letters.join(''))}</span>${safe(suffix)}</b>
    <small>${p.slot === slot ? 'You · ' : ''}${p.slot === host ? 'Host · ' : ''}${p.inline ? 'Inline' : 'Board'}</small>
    ${p.inline ? inlineIcon : boardIcon}
  </div>`
}

export function multiplayerPage() {
  const page = $('#multiplayer')
  function show(view, content) {
    page.dataset.view = view
    page.innerHTML = content
    page.scrollTop = 0
    $('#home').hidden = true
    page.hidden = false
    $('#viewport').classList.add('social')
    $('#room-title').focus({ preventScroll: true, focusVisible: false })
  }

  function enter(name, code) {
    show(
      'multi',
      `<div class="social-page entry-page">
      <nav class="room-nav">${back('Main menu')}</nav>
      <div class="entry-content">
        <h2 id="room-title" tabindex="-1">Multiplayer</h2>
        <p>Race with up to five friends.</p>
        <label for="nickname">Rider name</label>
        <input id="nickname" maxlength="16" placeholder="Rider" autocomplete="nickname" enterkeyhint="done" value="${safe(name)}">
        ${action('create', 'Create room', true, 'people')}
        <label for="code" class="divide">Or join with a code</label>
        <div class="join-room">
          <input id="code" aria-label="Room code" maxlength="5" placeholder="ABCDE" autocomplete="off"
            autocapitalize="characters" spellcheck="false" enterkeyhint="go" value="${safe(code)}">
          ${action('join', 'Join')}
        </div>
        <p role="status" id="connection"></p>
      </div>
    </div>`
    )
  }

  function status(message, busy = false) {
    $('#connection').textContent = message
    for (const control of page.querySelectorAll('.action, input')) control.disabled = busy
    if (message && !busy) $('#connection').scrollIntoView({ block: 'nearest' })
  }

  function lobby(room, slot, course) {
    const host = room.host === slot
    const count = room.riders.length
    const self = room.riders.find((p) => p.slot === slot)
    if (page.dataset.view !== 'lobby') {
      show(
        'lobby',
        `<div class="social-page room-page">
        <nav class="room-nav">
          ${back('Leave room')}
          <button class="code" data-action="copy" title="Copy room code" aria-label="Copy room code ${room.code}">
            <span>Room code</span><b>${room.code}</b>${icon('share')}
          </button>
        </nav>
        <section class="room-info" aria-labelledby="room-title">
          <header>
            <h2 id="room-title" tabindex="-1">Race lobby</h2>
            <span class="room-size">${icon('people')}<span id="rider-count" aria-live="polite"></span></span>
          </header>
          ${mapPicker}
          <div class="host-map" role="status"></div>
          <div class="riders" role="list" aria-label="Riders"></div>
          <div class="race-action">
            <p id="waiting" role="status"></p>
            ${action('start', 'Start race', true)}
          </div>
        </section>
        <div class="pit">
          ${ridePicker}
          ${action('customize', 'Customize', false, 'jersey')}
        </div>
      </div>`
      )
    }
    // Keep buttons, keyboard focus and any editor draft alive across room
    // packets. A host change only changes which actions are available.
    $('#rider-count').textContent = `${count} / 6`
    page.querySelector('.riders').innerHTML = room.riders.map((p) => riderRow(p, slot, room.host)).join('')
    page.querySelector('.maps').hidden = !host
    const selection = page.querySelector('.host-map')
    selection.hidden = host
    if (!host && selection.dataset.current !== course.id) {
      selection.dataset.current = course.id
      selection.innerHTML = `${icon(course.id)}<b>${course.name}</b> ${distance(course.length)}<span>Host’s map</span>`
    }
    reflectChoices(page, course, self.inline)
    const start = page.querySelector('[data-action=start]')
    start.hidden = !host
    start.disabled = count < 2
    const waiting = $('#waiting')
    waiting.hidden = host && count > 1
    waiting.textContent = host ? 'Share the code to invite a rider.' : 'Waiting for the host to start…'
  }

  function close() {
    page.hidden = true
    page.innerHTML = ''
    page.dataset.view = ''
    $('#viewport').classList.remove('social')
  }
  return {
    enter,
    status,
    lobby,
    close,
    get view() {
      return page.dataset.view
    },
  }
}
