import { world } from './graphics/world.js'
import { createRider, step, STEP, emptyInput } from './simulation.js'
import { mount, $ } from './ui.js'
import { icon } from './icons.js'
import { raceHud } from './hud.js'
import { panels } from './panels.js'
import { controls } from './input.js'
import { audio } from './audio.js'
import { display, touchDevice } from './display.js'
import { online } from './network.js'
import { rideFrame } from './motion.js'
import { automaticQuality } from './quality.js'

mount()
const canvas = $('#game')
let loading = $('#loading')
const config = {
  sound: true,
  radio: false,
  quality: 'auto',
  motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  inline: false,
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
  panel = panels()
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
const net = online({
  error(message) {
    if (panel.view === 'multi') {
      $('#connection').textContent = message
      $('#panel')
        .querySelectorAll('button')
        .forEach((b) => (b.disabled = false))
    } else {
      home()
      notify(message)
    }
  },
  room(room, id, before) {
    slot = id
    if (room.phase === 'lobby') {
      mode = 'home'
      frameReset()
      panel.lobby(room, slot)
    } else if (room.phase === 'race' && before !== 'race') {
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
  view = world(canvas)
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
const fullscreen = display(() => {
  view.resize(quality.tier, quality.cap)
  dirty = true
}, notify)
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
  const start = touchDevice() && window.devicePixelRatio > 1.5 ? 'medium' : 'high'
  quality.reset(config.quality === 'auto' ? start : config.quality)
  view.resize(quality.tier, quality.cap)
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
  $('[data-action=longboard]').setAttribute('aria-pressed', !config.inline)
  $('[data-action=inline]').setAttribute('aria-pressed', config.inline)
}
function frameReset() {
  if (mode === 'home' && config.quality === 'auto' && quality.tier === 'low') graphics()
  rider = createRider(slot)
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
  last = performance.now()
}
function home() {
  net.leave()
  slot = 0
  mode = 'home'
  frameReset()
}
function solo() {
  net.leave()
  slot = 0
  mode = 'solo'
  frameReset()
  elapsed = -3
}
function finish() {
  const recordTime = !config.bestTime || rider.finish < config.bestTime
  const recordStyle = rider.score > config.bestStyle
  if (recordTime) config.bestTime = rider.finish
  if (recordStyle) config.bestStyle = rider.score
  save()
  paused = true
  input.clear()
  sound.note(660, 0.45, 0.11)
  panel.soloResult(rider, config, recordTime, recordStyle)
}
function pause() {
  if (rider.finish || panel.view || mode === 'home') return
  input.clear()
  paused = mode === 'solo'
  panel.pause(mode === 'online')
}
function close() {
  const current = panel.view
  if (current === 'lobby' || current === 'results' || current === 'finished' || current === 'unavailable')
    return
  if (current === 'multi') net.leave()
  if ((current === 'settings' || current === 'controls') && mode !== 'home') {
    panel.pause(mode === 'online')
  } else {
    panel.close()
    paused = false
    last = performance.now()
    dirty = true
  }
}
async function command(id) {
  switch (id) {
    case 'longboard':
    case 'inline':
      config.inline = id === 'inline'
      dirty = true
      break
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
      await fullscreen()
      return
    case 'sound':
      config.sound = !config.sound
      break
    case 'radio':
      config.radio = !(config.radio && config.sound)
      if (config.radio) config.sound = true
      break
    case 'settings':
      panel.settings(config)
      return
    case 'controls':
      panel.controls()
      return
    case 'multi':
      panel.multi(config.name, roomCode)
      return
    case 'create':
    case 'join': {
      config.name = $('#nickname').value.trim()
      roomCode = $('#code').value.trim().toUpperCase()
      if (id === 'join' && !/^[A-Z0-9]{5}$/.test(roomCode)) {
        $('#connection').textContent = 'Enter the five-character code from your host.'
        $('#code').focus()
        return
      }
      for (const btn of $('#panel').querySelectorAll('.action')) btn.disabled = true
      $('#connection').textContent = 'Connecting…'
      net.connect({ type: id, code: roomCode, name: config.name, inline: config.inline })
      break
    }
    case 'copy':
      try {
        await navigator.clipboard.writeText(net.room.code)
        notify('Room code copied')
      } catch {
        notify('Share room code ' + net.room.code)
      }
      return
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
    command(button.dataset.action)
    sound.note(545, 0.088, 0.035)
  } else if (event.target.id === 'veil') close()
})
document.addEventListener('keydown', (event) => {
  if (event.code === 'Enter' && event.target.id === 'code') command('join')
  if (event.code === 'Enter' && !panel.view && mode === 'home' && event.target === document.body)
    command('solo')
})
$('#panel').addEventListener('change', (e) => {
  const { name, checked, value } = e.target
  if (!['sound', 'radio', 'motion', 'quality'].includes(name)) return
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
          step(rider, pendingJump ? { ...controls, jump: true } : controls, Math.max(elapsed, 0))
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
      const frame = net.update(controls, dt)
      elapsed = frame.time
      rider = frame.me || rider
      others = frame.others
      remaining = frame.remaining
    }
  }
  sound.update(rider, elapsed, !menu && !paused && elapsed >= 0 && !rider.finish)
  const animated = menu ? config.motion && now - lastDraw >= (panel.view ? 166 : 41) : !paused
  if (animated || dirty) {
    adaptive(wall)
    const interpolate = mode === 'solo' && previousRider && !rider.finish
    const displayed = interpolate ? rideFrame(previousRider, rider, accumulator / STEP) : rider
    view.draw(displayed, animation, dt, {
      menu,
      inline: config.inline,
      slot,
      others,
      time: interpolate ? elapsed - STEP + accumulator : elapsed,
      motion: config.motion,
    })
    if (loading) {
      loading.remove()
      loading = null
    }
    if (!menu) hud.update(rider, elapsed, others, mode === 'online', remaining, sound)
    lastDraw = now
    dirty = false
  }
  requestAnimationFrame(loop)
}
updateButtons()
graphics()
requestAnimationFrame(loop)
