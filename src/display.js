import { icon } from './icons.js'

export const touchDevice = () => matchMedia('(any-pointer:coarse)').matches || navigator.maxTouchPoints > 0
const mobile = () => touchDevice() && Math.min(screen.width, screen.height) <= 1100
const element = () => document.fullscreenElement || document.webkitFullscreenElement

// Lock only after a trusted gesture. If fullscreen or orientation lock is
// unavailable, the landscape wrapper in CSS already covers the visual viewport.
export function display(resize, notify, riding) {
  const root = document.documentElement
  const viewport = document.getElementById('viewport')
  const visual = window.visualViewport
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
  // Keep a portrait lobby usable even after selecting a map or kit. Only
  // the first explicit race start should request landscape automatically.
  function onStart(e) {
    const button = e.target.closest('[data-action=solo],[data-action=start],[data-action=fullscreen]')
    if (!button) return
    document.removeEventListener('click', onStart, true)
    if (mobile() && button.dataset.action !== 'fullscreen') enter(true)
  }
  document.addEventListener('click', onStart, true)
  document.addEventListener('fullscreenchange', sync)
  document.addEventListener('webkitfullscreenchange', sync)
  screen.orientation?.addEventListener?.('change', sync)
  // A two-thumb steer + tuck can start a WebKit page gesture. Keep normal
  // browser zoom and scrolling available in menus, including name entry.
  function preventZoom(event) {
    if (!riding() || !event.cancelable) return
    if (event.touches && event.touches.length < 2) return
    event.preventDefault()
  }
  for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'touchstart', 'touchmove'])
    document.addEventListener(type, preventZoom, { capture: true, passive: false })
  // If Safari already magnified a form or a gesture slipped through, keep
  // the entire game inside the visible rectangle without resizing WebGL.
  function fit() {
    // The virtual keyboard can shrink the visual viewport without resizing
    // the layout viewport. Scroll the active field above it on either page.
    if (visual && viewport.classList.contains('social')) {
      viewport.style.setProperty('--visible-height', visual.height + 'px')
      if (document.activeElement?.matches('#multiplayer input,#editor input'))
        document.activeElement.scrollIntoView({ block: 'nearest' })
    }
    if (!riding() || !visual || visual.scale <= 1.001) return viewport.style.removeProperty('--fit')
    viewport.style.setProperty(
      '--fit',
      `translate(${visual.offsetLeft}px,${visual.offsetTop}px) scale(${1 / visual.scale})`
    )
  }
  visual?.addEventListener('resize', fit)
  visual?.addEventListener('scroll', fit)
  new ResizeObserver(() => {
    fit()
    resize()
  }).observe(viewport)
  async function toggle() {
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
  return { toggle, fit }
}
