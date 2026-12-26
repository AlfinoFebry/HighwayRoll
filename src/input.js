const driving = [
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'KeyX',
]

export function controls(active, command) {
  const keys = new Set(),
    touches = new Map()
  let tapped = false,
    lastPad = {}
  function clear() {
    keys.clear()
    touches.clear()
    steering.clear()
    tapped = false
    document.querySelectorAll('[data-drive]').forEach((b) => b.classList.remove('held'))
  }
  function down(code) {
    if (code === 'Space' && !keys.has(code)) tapped = true
    keys.add(code)
  }
  window.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.target.matches('input,textarea,select') && e.code !== 'Escape') return
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) command('pause', e.code)
      e.preventDefault()
    }
    if (!active()) return
    if (driving.includes(e.code)) {
      down(e.code)
      e.preventDefault()
    }
    if (e.code === 'KeyR' && !e.repeat) command('restart')
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  const steer = document.querySelector('.steer')
  const buttons = [...document.querySelectorAll('[data-drive]')]
  const steering = new Map()
  function highlight() {
    for (const button of buttons) button.classList.toggle('held', isHeld(button.dataset.drive))
  }
  function isHeld(key) {
    for (const pressed of touches.values()) if (pressed === key) return true
    return false
  }
  function release(e) {
    steering.delete(e.pointerId)
    if (touches.delete(e.pointerId)) highlight()
  }
  // Project the thumb onto the line joining the buttons. This works both in
  // landscape and when Safari rotates the entire game inside a portrait tab.
  function turn(e) {
    const axis = steering.get(e.pointerId)
    if (!axis) return
    const distance = (e.clientX - axis.x) * axis.dx + (e.clientY - axis.y) * axis.dy
    if (Math.abs(distance) < 4 && touches.has(e.pointerId)) return
    const code = distance < 0 ? 'ArrowLeft' : 'ArrowRight'
    if (touches.get(e.pointerId) === code) return
    touches.set(e.pointerId, code)
    highlight()
  }
  steer.addEventListener('pointermove', turn)
  for (const button of [steer, ...buttons.filter((b) => !steer.contains(b))]) {
    button.addEventListener('pointerdown', (e) => {
      if (!active()) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      if (button === steer) {
        const a = steer.firstElementChild.getBoundingClientRect()
        const b = steer.lastElementChild.getBoundingClientRect()
        const length = Math.hypot(b.left - a.left, b.top - a.top) || 1
        steering.set(e.pointerId, {
          x: (a.left + b.right) / 2,
          y: (a.top + b.bottom) / 2,
          dx: (b.left - a.left) / length,
          dy: (b.top - a.top) / length,
        })
        return turn(e)
      }
      const code = button.dataset.drive
      if (code === 'Space') tapped = true
      touches.set(e.pointerId, code)
      highlight()
    })
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      button.addEventListener(event, release)
    button.addEventListener('contextmenu', (e) => e.preventDefault())
  }
  window.addEventListener('blur', () => {
    clear()
    command('blur')
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clear()
      command('blur')
    }
  })

  const pressed = (code) => keys.has(code) || isHeld(code)
  function read() {
    let pad
    try {
      pad = navigator.getGamepads?.()?.[0]
    } catch {
      /* Embedded pages can restrict gamepads. */
    }
    const held = (i) => !!pad?.buttons[i]?.pressed
    if (held(9) && !lastPad.menu) command('pause')
    lastPad.menu = held(9)
    const left = pressed('ArrowLeft') || pressed('KeyA') || held(14)
    const right = pressed('ArrowRight') || pressed('KeyD') || held(15)
    const stick = pad?.axes?.[0] || 0
    const jump = pressed('Space') || held(0)
    const result = {
      turn: Number(right) - Number(left) || (Math.abs(stick) > 0.15 ? stick : 0),
      tuck: pressed('KeyW') || pressed('ArrowUp') || held(7) || held(12),
      brake: pressed('KeyS') || pressed('ArrowDown') || held(6) || held(13),
      slide: pressed('ShiftLeft') || pressed('ShiftRight') || pressed('KeyX') || held(2),
      jump: jump || tapped,
    }
    tapped = false

    return result
  }
  return { clear, read }
}
