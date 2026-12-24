import { $, action, round, formatTime, number } from './ui.js'
import { icon } from './icons.js'
import { kits } from './graphics/tailor.js'
import './panels.css'

const safe = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )
const button = (id, label) => `<button class="text-btn" data-action="${id}">${label}</button>`
const intro = (title, closable) =>
  `<header><h2 id="panel-title">${title}</h2>${closable ? round('close', 'close', 'Close') : ''}</header>`
const toggle = (key, label, status) =>
  `<label class="row-option">${label}<input type="checkbox" name="${key}" ${status ? 'checked' : ''}></label>`
const stat = (label, value) => `<div class="stat"><span>${label}</span><strong>${value}</strong></div>`

export function panels() {
  const dialog = $('#panel')
  let focusBefore
  const shade = document.createElement('div')
  shade.id = 'veil'
  shade.hidden = true
  dialog.parentElement.append(shade)
  shade.append(dialog)
  dialog.setAttribute('aria-modal', 'true')
  function show(name, title, body, closable = true) {
    if (shade.hidden) focusBefore = document.activeElement
    shade.hidden = false
    $('#home').inert = $('#hud').inert = true
    dialog.dataset.view = name
    dialog.innerHTML = intro(title, closable) + body
    if (!dialog.open) dialog.show()
    dialog.scrollTop = 0
    dialog
      .querySelector('.primary:not([disabled]),button,input')
      ?.focus({ preventScroll: true, focusVisible: false })
  }
  function close() {
    if (shade.hidden) return
    dialog.close()
    shade.hidden = true
    $('#home').inert = $('#hud').inert = false
    dialog.innerHTML = ''
    dialog.dataset.view = ''
    if (focusBefore?.isConnected && !focusBefore.closest('[hidden]'))
      focusBefore.focus({ preventScroll: true })
  }
  const controls = () =>
    show(
      'controls',
      'Controls',
      `
    <p>Gravity gets you rolling. Finish first to win the race. The most style points earn a separate award.</p>
    <div class="key-list">
    ${[
      ['Steer', 'A  D', '←  →'],
      ['Tuck for speed', 'W', '↑'],
      ['Brake', 'S', '↓'],
      ['Slide while steering', 'Shift', 'X'],
      ['Jump', 'Space'],
      ['Spin', 'Jump + steer'],
      ['Pause or resume', 'Esc'],
      ['Restart solo', 'R'],
    ]
      .map(
        ([label, ...keys]) =>
          `<div class="row-option"><span>${label}</span><div>${keys.map((k) => '<kbd>' + k + '</kbd>').join(' ')}</div></div>`
      )
      .join('')}
    </div>
    <p>The turn arrow shows distance to the apex. When it turns orange, ease out of your tuck or slide. Chain tricks within 3.5 seconds for up to 5× points.</p>
    <p>On touch, hold a turn and hold Slide or tap Jump. On a controller, steer with the left stick, use the triggers to tuck or brake, A to jump and X to slide.</p>`
    )
  const settings = (config) =>
    show(
      'settings',
      'Settings',
      `
    <label class="row-option">Graphics
      <select name="quality">
      ${[
        ['auto', 'Automatic'],
        ['high', 'High'],
        ['medium', 'Balanced'],
        ['low', 'Performance'],
      ]
        .map(
          ([q, label]) => `<option value="${q}" ${config.quality === q ? 'selected' : ''}>${label}</option>`
        )
        .join('')}
      </select>
    </label>
    ${toggle('motion', 'Camera motion', config.motion)}
    ${toggle('sound', 'Sound', config.sound)}
    ${toggle('radio', 'Radio', config.radio)}
    <p>Automatic adjusts detail during rides. Performance simplifies reflections and skips motion blur.</p>
    ${action('close', 'Done', true, 'check')}`
    )
  const pause = (multi) =>
    show(
      'pause',
      multi ? 'Race menu' : 'Paused',
      `
    ${multi ? '<p>The race continues while this menu is open.</p>' : ''}
    ${action('close', 'Resume', true, 'play')}
    ${multi ? '' : action('restart', 'Restart', false, 'retry')}
    <div class="link-group">${button('controls', 'Controls')}${button('settings', 'Settings')}${button('home', multi ? 'Leave race' : 'End ride')}</div>`
    )
  const multi = (name, code = '') =>
    show(
      'multi',
      'Multiplayer',
      `
    <p>Race with up to five friends on this server.</p>
    <label class="field">Rider name<input id="nickname" maxlength="16" placeholder="Rider" autocomplete="nickname" value="${safe(name)}"></label>
    ${action('create', 'Create room', true, 'people')}
    <div class="divider">Or join with a code</div>
    <div class="join"><input id="code" aria-label="Room code" maxlength="5" placeholder="ABCDE" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${safe(code)}">${action('join', 'Join')}</div>
    <p role="alert" id="connection"></p>`
    )
  function lobby(room, slot) {
    const host = room.host === slot
    show(
      'lobby',
      'Race lobby',
      `
      <button class="code" data-action="copy" title="Copy room code"><span>Room code</span><b>${room.code}</b>${icon('share')}</button>
      <div class="riders">
        ${room.riders
          .map(
            (p) => `<div class="row-option">
          <i style="background:${kits[p.slot]}"></i><b>${safe(p.name)}${p.slot === slot ? ' (you)' : ''}</b>
          <small>${p.slot === room.host ? 'Host · ' : ''}${p.inline ? 'Inline' : 'Board'}</small></div>`
          )
          .join('')}
      </div>
      <p>${!host ? 'Waiting for the host to start.' : room.riders.length === 1 ? 'Share the code with a friend on the same server to start.' : 'Everyone is ready. Start when your group is here.'}</p>
      ${host ? action('start', 'Start race', true) : ''}
      ${button('home', 'Leave room')}`,
      false
    )
    if (host && room.riders.length < 2) dialog.querySelector('[data-action=start]').disabled = true
  }
  function soloResult(r, config, recordTime, recordStyle) {
    show(
      'finished',
      'Ride complete',
      `
      <div class="stats">${stat('Time', formatTime(r.finish))}${stat('Style', number(r.score))}</div>
      <p class="record">${recordTime ? 'New best time' : 'Best time · ' + formatTime(config.bestTime)} &nbsp; / &nbsp;
      ${recordStyle ? 'New style best' : 'Best style · ' + number(config.bestStyle)}</p>
      ${action('restart', 'Ride again', true, 'retry')}
      ${action('home', 'Main menu', false, 'back')}`,
      false
    )
  }
  function results(riders, slot, host) {
    const ordered = riders.sort((a, b) => (a.r.finish || Infinity) - (b.r.finish || Infinity))
    const finishers = ordered.filter((p) => p.r.finish)
    const high = Math.max(...finishers.map((p) => p.r.score))
    const winners = finishers
      .filter((p) => p.r.score === high)
      .map((p) => safe(p.name))
      .join(' & ')
    show(
      'results',
      'Race results',
      `
      ${
        finishers.length
          ? `<div class="awards">
        ${stat('Race winner', safe(finishers[0].name))}
        ${stat('Style award', high > 0 ? winners : 'No tricks')}
      </div>`
          : '<p>No riders finished in time.</p>'
      }
      <div class="results">
        <div><span>Rider</span><span>Time</span><span>Style</span></div>
        ${ordered
          .map(
            (p, i) => `<div class="${slot === p.slot ? 'self' : ''}"><b>${i + 1}. ${safe(p.name)}</b>
        <span>${p.r.finish ? formatTime(p.r.finish) : 'DNF'}</span><span>${number(p.r.score)}</span></div>`
          )
          .join('')}
      </div>
      ${slot === host ? action('again', 'Back to lobby', true) : '<p>Waiting for the host to return to the lobby.</p>'}
      ${button('home', 'Leave room')}`,
      false
    )
  }
  return {
    show,
    close,
    controls,
    settings,
    pause,
    multi,
    lobby,
    soloResult,
    results,
    get view() {
      return dialog.dataset.view || ''
    },
  }
}
