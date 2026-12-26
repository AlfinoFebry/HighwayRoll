import { clamp } from './course.js'
import { kits } from './finishes.js'
import { teamNumbers } from './loadout.js'

// All bounds use the game's logical landscape pixels, including on a
// portrait iPhone with the whole viewport rotated by the wrapper.
function overlap(a, b, height, gap, key) {
  return Math.abs(a.y - b.y) < height + gap && Math.abs(a.x - b.x) < (a[key] + b[key]) / 2 + gap
}

export function fitPlates(labels, width, font) {
  const height = font * 1.7
  const badge = font * 2.65
  labels.sort((a, b) => a.distance - b.distance || a.slot - b.slot)
  for (const a of labels) {
    const margin = Math.min(a.x, width - a.x)
    // Require a little extra space before expanding back to a full name.
    const gap = font * (a.compact ? 1.25 : 0.45)
    a.compact = margin < a.full / 2 + gap || labels.some((b) => a !== b && overlap(a, b, height, gap, 'full'))
    a.width = a.compact ? badge : a.full
    a.show = margin >= a.width / 2 + 2
    // Directly behind another skater, the nearest jersey takes priority.
    for (const b of labels) {
      if (a === b) break
      if (b.show && overlap(a, b, height, 2, 'width')) a.show = false
    }
  }
}

export function nameplates(hud) {
  const root = hud.querySelector('#nameplates')
  const timing = hud.querySelector('.timing')
  const stats = hud.querySelector('#telemetry')
  const pen = document.createElement('canvas').getContext('2d')
  const plates = Array.from({ length: 6 }, (_, slot) => {
    const el = document.createElement('span')
    el.hidden = true
    root.append(el)
    return { slot, el }
  })
  let width = 0,
    height = 0,
    font = 0,
    timerRight = 0,
    timerBottom = 0
  const resize = new ResizeObserver(() => {
    width = hud.clientWidth
    height = hud.clientHeight
    font = clamp(height * 0.0157, 11, 17)
    pen.font = '700 ' + font + 'px ' + getComputedStyle(hud).fontFamily
    timerRight = timing.offsetLeft + Math.max(timing.offsetWidth, stats.offsetWidth)
    timerBottom = timing.offsetTop + timing.offsetHeight
    for (const plate of plates) plate.full = 0
  })
  for (const element of [hud, timing, stats]) resize.observe(element)
  const inView = []
  return (others, count) => {
    inView.length = 0
    let visible = 0
    for (const p of others) {
      if (!p.visible) continue
      const a = plates[p.slot]
      a.x = p.screenX * width
      a.y = p.screenY * height
      if (a.x <= 0 || a.x >= width || a.y < 0.18 * height || a.y > 0.7 * height) continue
      if (!a.full || a.name !== p.name || a.gear !== p.gear) {
        a.name = p.name
        a.gear = p.gear
        a.number = String(p.gear?.number ?? teamNumbers[p.slot]).padStart(2, '0')
        a.el.style.borderLeftColor = kits[p.gear?.jersey ?? p.slot][1]
        a.full = Math.ceil(pen.measureText(p.name.toUpperCase()).width + 1.63 * font + 2)
      }
      if (a.y < timerBottom + 2 * font && a.x < timerRight + a.full / 2) continue
      if (
        count &&
        a.y < height * 0.42 + 2 * font &&
        Math.abs(a.x - width / 2) < (count.length * 0.05 + 0.04) * height + a.full / 2
      )
        continue
      a.distance = p.r.s
      inView.push(a)
    }
    fitPlates(inView, width, font)
    for (const a of inView) {
      if (!a.show) continue
      visible |= 1 << a.slot
      const text = a.compact ? a.number : a.name
      if (a.el.textContent !== text) a.el.textContent = text
      if (a.size !== a.width) {
        a.el.style.width = a.width + 'px'
        a.size = a.width
      }
      a.el.style.transform = `translate(${a.x}px,${a.y}px) translate(-50%, -100%)`
    }
    for (const { slot, el } of plates) {
      const hidden = !(visible & (1 << slot))
      if (el.hidden !== hidden) el.hidden = hidden
    }
  }
}
