import { world } from './graphics/world.js'
import { createRider, step, STEP, emptyInput } from './simulation.js'
import { mount, $, reflectChoices } from './ui.js'
import { courseById, sunset } from './course.js'
import { icon } from './icons.js'
import { raceHud } from './hud.js'
import { panels } from './panels.js'
import { multiplayerPage } from './lobby.js'
import { controls } from './input.js'
import { audio } from './audio.js'
import { display, touchDevice } from './display.js'
import { online } from './network.js'
import { rideFrame } from './motion.js'
import { automaticQuality } from './quality.js'
import { editor } from './editor.js'
import { loadout } from './loadout.js'

mount()
const canvas = $('#game')
const touch = touchDevice()
let loading = $('#loading')
const config = {
  sound: true,
  radio: false,
  quality: 'auto',
  telemetry: false,
  motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  inline: false,
  map: sunset.id,
  name: '',
  bestTime: 0,
  bestStyle: 0,
}
try {
  const current = localStorage.getItem('highway-roll-v2')
  Object.assign(config, JSON.parse(current || localStorage.getItem('highway-roll-v1') || '{}'))
  // Settings carry over, but keep records for the old layout in their own key.
  if (!current) config.bestTime = config.bestStyle = 0
} catch {
  /* Private browsing */
}
if (config.gear) config.gear = loadout(config.gear)
let course = courseById(config.map) ?? sunset
config.map = course.id
const records = (config.records ??= {})
records[sunset.id] ??= { bestTime: config.bestTime, bestStyle: config.bestStyle }
delete config.bestTime
delete config.bestStyle
function save() {
  try {
    localStorage.setItem('highway-roll-v2', JSON.stringify(config))
  } catch {
    /* Storage is optional. */
  }
}

let messageTimer
function notify(text) {
  clearTimeout(messageTimer)
  const el = $('#message')
  el.textContent = text
  el.hidden = false
  messageTimer = setTimeout(() => (el.hidden = true), 3500)
}
const sound = audio(config)
const hud = raceHud(),
  panel = panels(),
  multiplayer = multiplayerPage()
let mode = 'home',
  rider = createRider(),
  previousRider = null,
  elapsed = 0,
  accumulator = 0,
  animation = 0
let last = performance.now(),
  lastDraw = 0,
  dirty = true,
  paused = false,
  pendingJump = false
let slot = 0,
  others = [],
  remaining = null,
  roomCode = ''
const quality = automaticQuality()
const customize = editor(() => {
  dirty = true
})
const net = online({
  error(message) {
    if (multiplayer.view === 'multi') {
      multiplayer.status(message)
    } else {
      home()
      notify(message)
    }
  },
  room(room, id, before) {
    slot = id
    selectCourse(courseById(room.map) ?? sunset)
    if (room.phase === 'lobby') {
      if (before !== 'lobby') {
        mode = 'home'
        frameReset()
        history.replaceState(history.state, '', '#lobby/' + room.code)
      }
      view.prepare(room.riders, slot)
      multiplayer.lobby(room, slot, course)
      if (customize.draft) customize.updateRoom(room)
      dirty = true
    } else if (room.phase === 'race' && before !== 'race') {
      if (customize.draft) closeEditor()
      mode = 'online'
      frameReset()
      elapsed = -3
    } else if (room.phase === 'results') {
      panel.results(net.results(), slot, room.host)
      paused = true
    }
  },
})
const input = controls(() => mode !== 'home' && !panel.view && !rider.finish, command)
let view
try {
  view = world(canvas, config.quality === 'ultra' ? 'ultra' : 'high', course)
} catch (err) {
  loading.remove()
  console.error(err)
  panel.show(
    'unavailable',
    'Graphics unavailable',
    `
    <p>This game needs WebGL 2. Enable hardware acceleration in your browser or try a different browser.</p>
    <button class="action primary" data-action="reload">Reload</button>`,
    false
  )
  $('[data-action=reload]').onclick = () => location.reload()
  throw err
}
const fullscreen = display(
  () => {
    view.resize(quality.tier, quality.cap)
    dirty = true
  },
  notify,
  () => mode !== 'home' && !panel.view
)
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault()
  command('blur')
  notify('Graphics paused. Waiting for the browser to restore the scene.')
})
canvas.addEventListener('webglcontextrestored', () => {
  dirty = true
  view.resize(quality.tier, quality.cap)
})

function graphics() {
  // Avoid allocating multisample buffers at a phone's full device density
  // before the automatic setting has had a chance to measure any frames.
  const start = touch && window.devicePixelRatio > 1.5 ? 'medium' : 'high'
  quality.reset(config.quality === 'auto' ? start : config.quality)
  view.resize(quality.tier, quality.cap)
  dirty = true
}
function selectCourse(next) {
  course = next
  canvas.setAttribute('aria-label', 'Highway Roll, downhill skating on ' + course.name)
  dirty = true
}
function updateButtons() {
  const mute = $('[data-action=sound]')
  mute.innerHTML = icon(config.sound ? 'volume' : 'muted')
  mute.title = config.sound ? 'Mute sound' : 'Enable sound'
  mute.setAttribute('aria-label', mute.title)
  const radio = $('[data-action=radio]')
  radio.setAttribute('aria-pressed', config.radio && config.sound)
  radio.querySelector('span').textContent = config.radio && config.sound ? 'Radio on' : 'Radio off'
  reflectChoices($('#home'), courseById(config.map), config.inline)
}
function frameReset() {
  if (customize.draft) customize.close()
  if (multiplayer.view) multiplayer.close()
  if (mode === 'home' && config.quality === 'auto' && quality.tier === 'low') graphics()
  rider = createRider(mode === 'home' ? 0 : slot)
  previousRider = null
  elapsed = accumulator = 0
  others = []
  remaining = null
  paused = false
  pendingJump = false
  dirty = true
  input.clear()
  panel.close()
  document.activeElement?.blur()
  $('#home').hidden = mode !== 'home'
  $('#hud').hidden = mode === 'home'
  hud.measure(false)
  fullscreen.fit()
  last = performance.now()
}
function home(navigate = true) {
  const social = !!(multiplayer.view || net.room || location.hash.startsWith('#lobby/'))
  net.leave()
  slot = 0
  mode = 'home'
  selectCourse(courseById(config.map))
  frameReset()
  if (social) {
    if (navigate) {
      // A disconnect can leave us two entries away, inside Customize.
      if (history.state?.fromMenu) history.go(history.state.editing ? -2 : -1)
      else history.replaceState(null, '', location.pathname + location.search)
    }
    $('[data-action=multi]').focus({ preventScroll: true, focusVisible: false })
  }
}
function solo() {
  net.leave()
  slot = 0
  mode = 'solo'
  frameReset()
  elapsed = -3
}
function finish() {
  const best = (records[course.id] ??= { bestTime: 0, bestStyle: 0 })
  const recordTime = !best.bestTime || rider.finish < best.bestTime
  const recordStyle = rider.score > best.bestStyle
  if (recordTime) best.bestTime = rider.finish
  if (recordStyle) best.bestStyle = rider.score
  save()
  paused = true
  input.clear()
  sound.note(660, 0.45, 0.11)
  panel.soloResult(rider, best, recordTime, recordStyle)
}
function pause() {
  if (rider.finish || panel.view || mode === 'home') return
  input.clear()
  paused = mode === 'solo'
  panel.pause(mode === 'online')
  fullscreen.fit()
}
function close() {
  const current = panel.view
  if (current === 'results' || current === 'finished' || current === 'unavailable') return
  if ((current === 'settings' || current === 'controls') && mode !== 'home') {
    panel.pause(mode === 'online')
  } else {
    panel.close()
    fullscreen.fit()
    paused = false
    last = performance.now()
    dirty = true
  }
}
function roomRider() {
  return net.room?.riders.find((p) => p.slot === slot)
}
function openEditor() {
  // A ride switch may still be in flight. Preview the local choice until
  // the room confirms it, then use the server's final kit for the race.
  customize.open(config, $(net.room ? '#multiplayer' : '#home'), slot, net.room)
}
function closeEditor() {
  customize.close()
  if (history.state?.editing) history.back()
}

// The lobby is a real navigation entry without a document reload. Back
// from a kit preview keeps the WebSocket open. A fresh lobby URL pre-fills
// Join instead of silently occupying a second rider slot.
function restorePage() {
  const match = location.hash.match(/^#lobby\/([A-Z0-9]{5})(\/customize)?$/i)
  if (match && net.room?.code === match[1]) {
    if (multiplayer.view === 'lobby') {
      if (match[2] && !customize.draft) openEditor()
      if (!match[2] && customize.draft) customize.close()
    }
    return
  }
  if (multiplayer.view || net.room) home(false)
  if (mode === 'home' && (match || location.hash === '#multiplayer')) {
    if (customize.draft) customize.close()
    panel.close()
    if (match?.[2]) history.replaceState(null, '', '#lobby/' + match[1])
    multiplayer.enter(config.name, match?.[1].toUpperCase() ?? roomCode)
    fullscreen.fit()
    dirty = true
  }
}
window.addEventListener('popstate', restorePage)

async function command(id, value) {
  if (id === 'pause' && (customize.draft || multiplayer.view)) {
    if (value !== 'Escape') return
    id = customize.draft ? 'cancel-gear' : 'home'
  }
  switch (id) {
    case 'customize':
      if (net.room)
        history.pushState({ ...history.state, editing: true }, '', '#lobby/' + net.room.code + '/customize')
      openEditor()
      return
    case 'save-gear':
      config.gear = customize.draft
      if (net.room) net.send({ type: 'gear', gear: config.gear })
      closeEditor()
      break
    case 'cancel-gear':
      closeEditor()
      return
    case 'longboard':
    case 'inline':
      config.inline = id === 'inline'
      if (net.room) net.send({ type: 'gear', inline: config.inline })
      dirty = true
      break
    case 'map': {
      const next = courseById(value)
      if (!next) return
      if (net.room) {
        if (net.room.host === slot) net.send({ type: 'map', map: value })
        return
      }
      config.map = next.id
      selectCourse(next)
      break
    }
    case 'solo':
      solo()
      return
    case 'restart':
      if (mode === 'solo') solo()
      return
    case 'home':
      home()
      return
    case 'blur':
      if (mode === 'solo') pause()
      return
    case 'pause':
      panel.view ? close() : pause()
      return
    case 'close':
      close()
      return
    case 'fullscreen':
      await fullscreen.toggle()
      return
    case 'sound':
      config.sound = !config.sound
      break
    case 'radio':
      config.radio = !(config.radio && config.sound)
      if (config.radio) config.sound = true
      break
    case 'settings':
      panel.settings(config, view.device())
      return
    case 'controls':
      panel.controls()
      return
    case 'multi':
      history.pushState({ fromMenu: true }, '', '#multiplayer')
      restorePage()
      return
    case 'create':
    case 'join': {
      if ($('#nickname').disabled) return
      config.name = $('#nickname').value.trim()
      roomCode = $('#code').value.trim().toUpperCase()
      if (id === 'join' && !/^[A-Z0-9]{5}$/.test(roomCode)) {
        multiplayer.status('Enter the five-character code from your host.')
        $('#code').focus()
        return
      }
      multiplayer.status('Connecting…', true)
      net.connect({
        type: id,
        code: roomCode,
        name: config.name,
        inline: config.inline,
        gear: config.gear,
        map: config.map,
      })
      break
    }
    case 'copy': {
      const code = net.room.code
      try {
        await navigator.clipboard.writeText(code)
        notify('Room code copied')
      } catch {
        notify('Share room code ' + code)
      }
      return
    }
    case 'start':
    case 'again':
      net.send({ type: id })
      return
  }
  save()
  updateButtons()
}
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]')
  if (button) {
    sound.unlock()
    command(button.dataset.action, button.dataset.map)
    sound.note(545, 0.088, 0.035)
  } else if (event.target.id === 'veil') close()
})
document.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' && event.target.id === 'code') command('join')
  if (event.code === 'Enter' && event.target.id === 'nickname') event.target.blur()
  if (
    event.code === 'Enter' &&
    !panel.view &&
    !multiplayer.view &&
    !customize.draft &&
    mode === 'home' &&
    event.target === document.body
  )
    command('solo')
})
$('#panel').addEventListener('change', (e) => {
  const { name, checked, value } = e.target
  if (!['sound', 'radio', 'motion', 'quality', 'telemetry'].includes(name)) return
  config[name] = name === 'quality' ? value : checked
  if (name === 'radio' && checked) {
    config.sound = true
    $('[name=sound]').checked = true
  }
  if (name === 'quality') graphics()
  updateButtons()
  save()
})

function adaptive(dt) {
  if (config.quality !== 'auto' || mode === 'home' || paused) return
  if (quality.sample(dt, canvas.width * canvas.height)) view.resize(quality.tier, quality.cap)
}
function loop(now) {
  const wall = Math.max(0, (now - last) / 1000)
  const dt = Math.min(wall, 0.12)
  last = now
  const menu = mode === 'home'
  const currentInput = input.read()
  const controls = panel.view ? emptyInput() : currentInput
  if (!paused) {
    animation += dt
    if (mode === 'solo') {
      accumulator += Math.min(wall, 0.5)
      pendingJump ||= controls.jump
      while (accumulator >= STEP && !rider.finish) {
        if (elapsed >= -1e-8) {
          if (accumulator < 2 * STEP) previousRider = { ...rider }
          step(
            rider,
            pendingJump ? { ...controls, jump: true } : controls,
            Math.max(elapsed, 0),
            STEP,
            course
          )
        }
        pendingJump = false
        elapsed += STEP
        accumulator -= STEP
      }
      if (rider.finish) {
        finish()
        dirty = true
      }
    } else if (mode === 'online') {
      const frame = net.update(controls, now)
      elapsed = frame.time
      rider = frame.me || rider
      others = frame.others
      remaining = frame.remaining
    }
  }
  sound.update(rider, elapsed, !menu && !paused && elapsed >= 0 && !rider.finish, course.traffic)
  const animated = menu ? config.motion && now - lastDraw >= (panel.view ? 166 : 41) : !paused
  if (animated || dirty) {
    adaptive(wall)
    const interpolate = mode === 'solo' && previousRider && !rider.finish
    const displayed = interpolate ? rideFrame(previousRider, rider, accumulator / STEP) : rider
    // Keep the saved preview on screen during the round trip to the host.
    // Once a race starts its roster is authoritative, even for a late save.
    const self = mode === 'online' ? roomRider() : config
    view.draw(displayed, animation, dt, {
      menu,
      course,
      social: multiplayer.view,
      gear: customize.draft || self.gear,
      editor: customize.tab,
      inline: self.inline,
      slot,
      others,
      time: interpolate ? elapsed - STEP + accumulator : elapsed,
      motion: config.motion,
      touch,
    })
    if (loading) {
      loading.remove()
      loading = null
    }
    if (!menu) {
      hud.update(rider, elapsed, others, mode === 'online', remaining, sound, course)
      hud.measure(config.telemetry && !paused, now, quality.tier, mode === 'online' ? net : null)
    }
    lastDraw = now
    dirty = false
  }
  requestAnimationFrame(loop)
}
selectCourse(course)
updateButtons()
restorePage()
graphics()
requestAnimationFrame(loop)
