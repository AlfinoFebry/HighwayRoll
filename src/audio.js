import { vehicleAt } from './course.js'

// Procedural stereo ambience and a small sequencer. No decoded audio downloads.
export function audio(config) {
  let ctx,
    main,
    air,
    road,
    skid,
    engine,
    radio,
    buffer,
    next = 0,
    beat = 0,
    oldHit = 0,
    oldBump = 0,
    oldLand = 0
  function noise(type, hz, q = 0.6) {
    const src = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain()
    src.buffer = buffer
    src.loop = true
    filter.type = type
    filter.frequency.value = hz
    filter.Q.value = q
    gain.gain.value = 0
    src.connect(filter).connect(gain).connect(main)
    src.start(0, Math.random())
    return { gain: gain.gain, hz: filter.frequency }
  }
  function unlock() {
    if (!ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext
      if (!Audio) return
      ctx = new Audio()
      main = ctx.createGain()
      main.gain.value = config.sound ? 0.63 : 0
      main.connect(ctx.destination)
      radio = ctx.createGain()
      radio.gain.value = 0
      radio.connect(main)
      buffer = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate)
      for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      air = noise('lowpass', 350)
      road = noise('bandpass', 590, 1)
      skid = noise('bandpass', 2160, 1.1)
      engine = noise('bandpass', 240, 3)
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  }
  function note(hz, duration = 0.17, amp = 0.055, type = 'sine', out = main, start = ctx?.currentTime) {
    if (!ctx || !config.sound) return
    const osc = ctx.createOscillator(),
      env = ctx.createGain()
    osc.type = type
    osc.frequency.value = hz
    env.gain.setValueAtTime(0.0001, start)
    env.gain.exponentialRampToValueAtTime(amp, start + Math.min(0.066, duration * 0.12))
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(env).connect(out)
    osc.start(start)
    osc.stop(start + duration + 0.02)
  }
  function music() {
    const now = ctx.currentTime
    radio.gain.setTargetAtTime(config.radio ? 0.78 : 0, now, 0.17)
    if (!config.sound || !config.radio) return
    if (next < now) next = now
    while (next < now + 0.36) {
      const chord = [
        [50, 57, 61, 64],
        [45, 52, 56, 61],
        [49, 56, 59, 64],
        [47, 54, 57, 61],
      ][Math.floor(beat / 16) % 4]
      const hz = (n) => 440 * 2 ** ((n - 69) / 12)
      if (beat % 8 === 0) {
        for (const n of chord) note(hz(n), 3.84, 0.034, 'sine', radio, next)
        note(hz(chord[0] - 12), 1.38, 0.12, 'triangle', radio, next)
      }
      if (beat % 4 === 0) note(58, 0.29, 0.132, 'sine', radio, next)
      if (beat % 8 === 4) note(215, 0.16, 0.036, 'triangle', radio, next)
      if (beat % 3 === 1 || beat % 8 === 0) {
        const n = chord[[2, 1, 3, 0, 1, 3, 0, 2][beat % 8]]
        note(hz(n + 12), 1.1, 0.027, 'triangle', radio, next)
        note(hz(n + 12), 0.88, 0.009, 'sine', radio, next + 0.395)
      }
      beat++
      next += 60 / 88 / 4
    }
  }
  function update(r, time, racing, traffic) {
    if (!ctx) return
    const now = ctx.currentTime
    main.gain.setTargetAtTime(config.sound && !document.hidden ? 0.63 : 0, now, 0.045)
    music()
    const v = racing ? r.speed / 45 : 0
    air.gain.setTargetAtTime(0.037 + 0.57 * v, now, 0.16)
    air.hz.setTargetAtTime(188 + v * 677, now, 0.2)
    road.gain.setTargetAtTime(r.height ? 0 : 0.11 * v, now, 0.05)
    road.hz.setTargetAtTime(335 + v * 513 + 45 * Math.sin(time * 9), now, 0.1)
    skid.gain.setTargetAtTime(racing ? Math.abs(r.drift) * 0.18 : 0, now, 0.064)
    let dist = 100,
      approach = false
    if (racing)
      for (const car of traffic) {
        const d = vehicleAt(car, time) - r.s
        if (Math.abs(d) < dist) {
          dist = Math.abs(d)
          approach = d > 0
        }
      }
    engine.gain.setTargetAtTime(0.84 * Math.exp(-dist * 0.152), now, 0.058)
    engine.hz.setTargetAtTime(approach ? 326 : 196, now, 0.071)
    if (r.hit > oldHit + 0.05 && racing) note(83, 0.42, 0.41, 'triangle')
    if (r.land > oldLand + 0.05 && racing) note(128, 0.2, 0.19, 'triangle')
    if (r.bump > oldBump + 0.1 && racing) note(92, 0.12, 0.15, 'triangle')
    oldBump = r.bump
    oldHit = r.hit
    oldLand = r.land
  }
  for (const ev of ['keydown', 'pointerdown'])
    window.addEventListener(ev, unlock, { once: true, capture: true })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && ctx) main.gain.setTargetAtTime(0, ctx.currentTime, 0.05)
  })
  return { unlock, note, update }
}
