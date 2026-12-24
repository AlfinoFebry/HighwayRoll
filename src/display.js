import { icon } from './icons.js'

export const touchDevice = () => matchMedia('(any-pointer:coarse)').matches || navigator.maxTouchPoints > 0
const mobile = () => touchDevice() && Math.min(screen.width, screen.height) <= 1100
const element = () => document.fullscreenElement || document.webkitFullscreenElement

// Lock only after a trusted gesture. If fullscreen or orientation lock is
// unavailable, the landscape wrapper in CSS already covers the visual viewport.
export function display(resize, notify) {
  const root = document.documentElement
  const button = document.querySelector('[data-action=fullscreen]')
  const request = root.requestFullscreen || root.webkitRequestFullscreen
  const exit = document.exitFullscreen || document.webkitExitFullscreen
  const available =
    request && exit && (document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? true)
  let attempting = false
  button.hidden = !available

  const sync = () => {
    const label = element() ? 'Exit full screen' : 'Full screen'
    button.innerHTML = icon(element() ? 'shrink' : 'expand')
    button.title = label
    button.setAttribute('aria-label', label)
    requestAnimationFrame(resize)
  }
  async function enter(auto) {
    if (attempting) return
    attempting = true
    try {
      if (available && !element()) await request.call(root, { navigationUI: 'hide' })
    } catch {
      if (!auto) notify('Fullscreen is unavailable in this browser.')
    }
    if (mobile()) {
      try {
        await screen.orientation?.lock?.('landscape')
      } catch {
        /* CSS rotates the viewport. */
      }
    }
    attempting = false
    sync()
  }
  document.addEventListener(
    'click',
    (e) => {
      if (mobile() && !e.target.closest('[data-action=fullscreen]')) enter(true)
    },
    { capture: true, once: true }
  )
  document.addEventListener('fullscreenchange', sync)
  document.addEventListener('webkitfullscreenchange', sync)
  screen.orientation?.addEventListener?.('change', sync)
  window.visualViewport?.addEventListener('resize', sync)
  new ResizeObserver(() => resize()).observe(document.getElementById('viewport'))
  return async () => {
    if (!element()) return enter(false)
    try {
      screen.orientation?.unlock?.()
    } catch {
      /* Some browsers restrict orientation APIs. */
    }
    try {
      await exit.call(document)
    } catch {
      notify('Use your browser to exit fullscreen.')
    }
  }
}
