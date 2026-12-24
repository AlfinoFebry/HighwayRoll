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
      if (!e.repeat) command('pause')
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
  document.querySelectorAll('[data-drive]').forEach((button) => {
    button.addEventListener('pointerdown', (e) => {
      if (!active()) return
      e.preventDefault()
      const code = button.dataset.drive
      button.setPointerCapture(e.pointerId)
      if (code === 'Space') tapped = true
      touches.set(e.pointerId, code)
      button.classList.add('held')
    })
    const release = (e) => {
      touches.delete(e.pointerId)
      if (![...touches.values()].includes(button.dataset.drive)) button.classList.remove('held')
    }
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      button.addEventListener(event, release)
    button.addEventListener('contextmenu', (e) => e.preventDefault())
  })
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

  const pressed = (code) => keys.has(code) || [...touches.values()].includes(code)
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
