import { $, action, round } from './ui.js'
import { icon, boardIcon, inlineIcon } from './icons.js'
import { kits, wheels, decks, boots, patterns } from './finishes.js'
import { loadout } from './loadout.js'
import './editor.css'

const digits = (n) => String(n).padStart(2, '0')
function colors(key, label, palette) {
  return `<div class="swatches">
    <div class="paint-label">${label}<span data-choice="${key}"></span></div>
    <div class="paints" role="group" aria-label="${label}">
      ${palette
        .map(
          ([name, color], i) => `
        <button data-pick="${key}" data-value="${i}" aria-label="${label} · ${name}" title="${name}" style="--paint:${color}">${icon('check')}</button>`
        )
        .join('')}
    </div>
  </div>`
}

function clothing() {
  return `
    ${colors('jersey', 'Jersey', kits)}
    ${colors('helmet', 'Helmet', kits)}
    <div class="detail-row">
      <div class="chooser">
        <div class="paint-label">Design</div>
        <div class="cycle">
          <button data-step="pattern" data-by="-1" aria-label="Previous design">${icon('left')}</button>
          <strong data-choice="pattern" aria-live="polite"></strong>
          <button data-step="pattern" data-by="1" aria-label="Next design">${icon('right')}</button>
        </div>
      </div>
      <div class="chooser">
        <label class="paint-label" for="race-number">Race no.</label>
        <div class="cycle">
          <button data-step="number" data-by="-1" aria-label="Previous number">${icon('left')}</button>
          <input id="race-number" type="text" inputmode="numeric" maxlength="2" autocomplete="off" enterkeyhint="done">
          <button data-step="number" data-by="1" aria-label="Next number">${icon('right')}</button>
        </div>
      </div>
    </div>`
}

function equipment(inline) {
  const key = inline ? 'boots' : 'deck'
  const finishes = inline ? boots : decks
  return `
    <div>
      <div class="paint-label">${inline ? 'Boots' : 'Deck graphic'}<span data-choice="${key}"></span></div>
      <div class="finishes" role="group" aria-label="${inline ? 'Boots' : 'Deck graphic'}">
        ${finishes
          .map(
            ([name, base, ink, edge], i) => `
          <button data-pick="${key}" data-value="${i}" title="${name}" aria-label="${name}"
            style="--base:${base};--ink-color:${ink};--edge:${edge}">
            <i class="${inline ? 'boot-sample' : 'deck-sample'}">${inline ? inlineIcon : ''}</i>
          </button>`
          )
          .join('')}
      </div>
    </div>
    ${colors(inline ? 'rollers' : 'wheels', 'Wheels', wheels)}`
}

export function editor(redraw) {
  const el = $('#editor')
  let draft, inline, tab, origin, slot
  function refresh() {
    for (const button of el.querySelectorAll('[data-pick]')) {
      button.setAttribute('aria-pressed', draft[button.dataset.pick] === Number(button.dataset.value))
    }
    const names = { jersey: kits, helmet: kits, boots, deck: decks, wheels, rollers: wheels }
    for (const label of el.querySelectorAll('[data-choice]')) {
      const key = label.dataset.choice
      label.textContent = key === 'pattern' ? patterns[draft.pattern] : names[key][draft[key]][0]
    }
    const num = $('#race-number')
    if (num && document.activeElement !== num) num.value = digits(draft.number)
    redraw()
  }
  function section(name) {
    tab = name
    for (const button of el.querySelectorAll('[data-tab]')) {
      button.setAttribute('aria-pressed', button.dataset.tab === name)
    }
    $('#details').innerHTML = name === 'outfit' ? clothing() : equipment(inline)
    refresh()
  }
  function updateRoom(room) {
    const count = el.querySelector('[data-room-count]')
    if (!count) return
    const value = room.riders.length + ' / 6'
    if (count.textContent !== value) count.textContent = value
    el.querySelector('[data-save-hint]').hidden = room.host === slot
  }
  function open(config, from, riderSlot = 0, room = null) {
    origin = from
    slot = riderSlot
    inline = config.inline
    draft = loadout(config.gear, slot)
    const status = room
      ? `<div class="editing-room">
      <span data-save-hint>Save before the start</span>
      <b>${room.code}</b>${icon('people')}<span data-room-count role="status"></span>
    </div>`
      : ''
    el.innerHTML = `${status}<div class="closet">
      <header><h2 id="editor-title">Customize</h2>${round('cancel-gear', 'close', 'Cancel changes')}</header>
      <div class="gear" role="group" aria-label="Customize">
        <button data-tab="outfit">${icon('jersey')}Outfit</button>
        <button data-tab="ride">${inline ? inlineIcon + 'Inline skates' : boardIcon + 'Longboard'}</button>
      </div>
      <div id="details"></div>
      <div class="editor-actions">
        <button class="text-btn" data-reset>${icon('retry')}Reset</button>
        ${action('save-gear', 'Save', true, 'check')}
      </div></div>`
    origin.hidden = true
    el.hidden = false
    el.scrollTop = 0
    if (room) updateRoom(room)
    section('outfit')
    el.querySelector('[data-tab]').focus({ preventScroll: true, focusVisible: false })
  }
  function close() {
    el.hidden = true
    el.innerHTML = ''
    origin.hidden = false
    origin.querySelector('[data-action=customize]')?.focus({ preventScroll: true, focusVisible: false })
    draft = tab = null
    redraw()
  }
  el.addEventListener('click', (e) => {
    const button = e.target.closest('button')
    if (!button) return
    const { pick, value, step, by, tab: next, reset } = button.dataset
    if (next) return section(next)
    if (pick) draft = { ...draft, [pick]: Number(value) }
    else if (step) {
      const count = step === 'number' ? 100 : patterns.length
      draft = { ...draft, [step]: (draft[step] + Number(by) + count) % count }
    } else if (reset !== undefined) {
      const defaults = loadout(null, slot)
      const keys =
        tab === 'outfit'
          ? ['jersey', 'helmet', 'number', 'pattern']
          : inline
            ? ['boots', 'rollers']
            : ['deck', 'wheels']
      draft = { ...draft }
      for (const key of keys) draft[key] = defaults[key]
    } else return
    refresh()
  })
  el.addEventListener('input', (e) => {
    if (e.target.id !== 'race-number') return
    const value = e.target.value.replace(/\D/g, '').slice(0, 2)
    e.target.value = value
    if (value) {
      draft = { ...draft, number: Number(value) }
      redraw()
    }
  })
  el.addEventListener('focusin', (e) => {
    if (e.target.id === 'race-number') e.target.select()
  })
  el.addEventListener('focusout', (e) => {
    if (e.target.id === 'race-number' && draft) e.target.value = digits(draft.number)
  })
  el.addEventListener('keydown', (e) => {
    if (e.target.id === 'race-number' && e.key === 'Enter') e.target.blur()
  })
  return {
    open,
    close,
    updateRoom,
    get draft() {
      return draft
    },
    get tab() {
      return tab
    },
  }
}
