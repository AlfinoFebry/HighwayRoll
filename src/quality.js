// Observe rendered ride frames only. The menu is deliberately frame-limited
// and the first shader compile must not by itself trigger a quality change.
export function automaticQuality() {
  let tier = 'high',
    cap = Infinity
  let frames = 0,
    slow = 0,
    total = 0,
    cooldown = 0,
    fast = 0
  function resetWindow() {
    frames = slow = total = 0
  }
  function reset(start) {
    tier = start
    cap = Infinity
    cooldown = fast = 0
    resetWindow()
  }
  function sample(dt, pixels) {
    if (dt <= 0 || dt > 1) return false
    if (cooldown > 0) {
      cooldown -= dt
      return false
    }
    frames++
    total += Math.min(dt, 0.35)
    if (dt > 0.036) slow++
    if (tier === 'low') {
      // Lower the 3D buffer only after sustained overload. Keep the native
      // resolution of the DOM controls, and spend spare headroom gradually.
      fast = dt < 0.025 ? fast + 1 : 0
      if (cap !== Infinity && fast >= 120) {
        cap = pixels < cap * 0.9 ? Infinity : Math.round(cap * 1.35)
        fast = 0
        resetWindow()
        cooldown = 1
        return true
      }
      if (frames < 9) return false
      const mean = total / frames
      const overloaded = slow >= 7 && mean > 0.048
      resetWindow()
      if (!overloaded) return false
      const limit = Math.max(480 * 270, Math.round(pixels * Math.max(0.34, 0.038 / mean)))
      if (limit >= pixels * 0.92) return false
      cap = limit
      cooldown = 1.2
      return true
    }
    const stalling = dt > 0.105 && slow >= 3 && frames <= 6
    if (frames < 36 && slow < 9 && !stalling) return false
    const change = slow >= 9 || stalling
    if (change) {
      tier = tier === 'high' && !stalling && dt < 0.12 ? 'medium' : 'low'
      cooldown = stalling ? 0.46 : 1.6
    }
    resetWindow()
    return change
  }
  return {
    sample,
    reset,
    get tier() {
      return tier
    },
    get cap() {
      return cap
    },
  }
}
