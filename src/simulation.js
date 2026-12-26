import { sunset, clamp, damp, vehicleAt, rampHeight, rampLength, rampHalfWidth, EDGE } from './course.js'

export const TOP_SPEED = 45
export const STEP = 1 / 60
export const emptyInput = () => ({ turn: 0, tuck: false, brake: false, slide: false, jump: false })
export function createRider(slot = 0) {
  return {
    s: 0,
    x: [1.65, -1.65, 3.35, -3.35, 0, 4.75][slot],
    speed: 9,
    lateral: 0,
    height: 0,
    vy: 0,
    lean: 0,
    drift: 0,
    tuck: 0,
    spin: 0,
    spinRate: 0,
    brake: 0,
    landingTurn: 0,
    air: 0,
    ramp: 0,
    score: 0,
    combo: 0,
    chain: 0,
    event: '',
    points: 0,
    notice: 0,
    hit: 0,
    bump: 0,
    scrape: 0,
    againstRail: false,
    land: 0,
    wasDown: false,
    cooldown: 0,
    slideTime: 0,
    clearOf: -1,
    finish: 0,
  }
}

function score(r, name, points) {
  r.combo = Math.min(5, r.combo + 1)
  r.chain = 3.5
  r.points = Math.round(points * r.combo)
  r.score += r.points
  r.event = name
  r.notice = 1.4
}

function crash(r, side, vehicle) {
  r.speed *= vehicle ? 0.34 : 0.73
  r.lateral = side * (vehicle ? 5.4 : 4.8)
  r.hit = vehicle ? 1.3 : 0.55
  r.scrape = vehicle ? 0 : 0.36
  r.slideTime = r.chain = r.combo = r.notice = 0
}

export function step(r, input, time, dt = STEP, course = sunset) {
  if (r.finish) return
  const { road, ramps, traffic, trafficLane, length } = course
  for (const key of ['chain', 'hit', 'scrape', 'land', 'notice', 'cooldown', 'bump'])
    r[key] = Math.max(0, r[key] - dt)
  if (!r.chain) r.combo = 0
  const start = r.s
  const p = road(start),
    bend = p.curvature
  const turn = clamp(input.turn, -1, 1)
  const airborne = r.height > 0
  const slide = input.slide && !airborne && Math.abs(turn) > 0.1 && !r.hit && r.speed > 6
  r.tuck = damp(r.tuck, input.tuck && !slide && !input.brake && !airborne && !r.hit ? 1 : 0, 5, dt)
  r.brake = damp(r.brake, input.brake && !airborne ? 1 : 0, 8, dt)
  r.lean = damp(r.lean, turn, airborne ? 3.2 : 6.8, dt)
  r.drift = damp(r.drift, slide ? turn : 0, 6.8, dt)
  // Arcade downhill dynamics. The tuck reduces drag, but costs steering
  // authority. Hard carving and sliding scrub speed on the wet surface.
  const drag = 0.00485 - 0.00216 * r.tuck
  const accel = 3.26 + p.grade * 15 + 1.19 * r.tuck - drag * r.speed * r.speed
  const scrub =
    (r.againstRail ? 2.35 : 0) + Math.abs(r.lean) * r.speed * 0.023 + Math.abs(r.drift) * 4.4 + r.brake * 12
  r.speed = clamp(r.speed + dt * (airborne ? p.grade * 9.81 : accel - scrub), 4.5, TOP_SPEED)
  // In the moving road frame, centripetal demand rises with speed squared.
  // Go wide on entry, lift or initiate a slide to hold a tighter arc.
  const slip = Math.abs(r.drift)
  const demand = bend * r.speed * r.speed
  const budget = Math.min(9.4, 2.8 + 0.245 * r.speed) - 1.1 * r.tuck
  const outward = demand * (0.265 + 0.0028 * Math.max(0, Math.abs(demand) - 27))
  const target = turn * budget + r.drift * 2.7 - outward * (1 - slip * 0.29)
  r.lateral = damp(r.lateral, target, airborne ? 1.2 : 6.4 - slip * 1.7, dt)
  r.x += dt * r.lateral
  if (Math.abs(r.x) > EDGE) {
    r.x = clamp(r.x, -EDGE, EDGE)
    if (!r.hit && !r.againstRail) crash(r, -Math.sign(r.x), false)
    else r.lateral = 0
    r.againstRail = true
  } else if (Math.abs(r.x) < EDGE - 0.78) r.againstRail = false
  r.s += (dt * Math.sqrt(Math.max(1, r.speed * r.speed - 0.65 * r.lateral * r.lateral))) / (1 - bend * r.x)
  r.ramp = 0
  for (const [s, x] of ramps) {
    if (start > s || r.s < s - rampLength || Math.abs(x - r.x) > rampHalfWidth || airborne) continue
    r.ramp = clamp(1 - (s - r.s) / rampLength, 0, 1) * rampHeight
    if (r.s >= s) {
      r.height = rampHeight
      r.vy = 5.65 + r.speed * 0.055
      r.ramp = 0
    }
  }
  if (input.jump && !r.wasDown && !r.cooldown && !r.height && r.hit < 0.58) {
    r.height = 0.001 + r.ramp
    r.ramp = 0
    r.vy = 4.65
  }
  r.wasDown = input.jump
  if (r.height > 0) {
    r.air += dt
    r.vy -= 11 * dt
    r.height += r.vy * dt
    r.spinRate = damp(r.spinRate, turn * Math.PI * 2.68, 14, dt)
    r.spin += dt * r.spinRate
    if (r.height <= 0) {
      const turns = Math.floor(Math.abs(r.spin) / Math.PI + 0.23)
      const trick = turns ? turns * 180 + '° spin' : r.air > 1.1 ? 'Big air' : 'Ollie'
      score(r, trick, (r.air > 1.1 ? 180 : 80) + turns * 110)
      r.landingTurn = Math.atan2(Math.sin(r.spin), Math.cos(r.spin))
      r.land = 0.32
      r.cooldown = 0.38
      r.spinRate = r.spin = r.vy = r.air = r.height = 0
    }
  }
  if (slide) {
    r.slideTime += dt
    if (r.slideTime >= 1.4) {
      score(r, 'Powerslide', 140)
      r.slideTime = 0
    }
  } else if (r.slideTime > 0) {
    if (r.slideTime > 0.24) score(r, 'Drift', Math.round(100 * r.slideTime))
    r.slideTime = 0
  }
  for (let i = 0; i < traffic.length; i++) {
    const car = traffic[i],
      pos = vehicleAt(car, time + dt)
    if (Math.abs(pos - r.s) > 3.3) {
      if (r.clearOf === i) r.clearOf = -1
      continue
    }
    const lane = trafficLane(car, pos)
    const dist = Math.abs(r.x - lane)
    if (Math.abs(pos - r.s) < 2.52 && dist < 1.21 && r.height < 1.48 && r.hit <= 0 && r.clearOf !== i) {
      let direction = r.x < lane ? -1 : 1
      if (Math.abs(lane + direction * 1.26) > EDGE) direction *= -1
      crash(r, direction, true)
      // Deflect from the bumper. Otherwise an oncoming vehicle can pass
      // straight through the rider while the collision cooldown is active.
      r.x = clamp(lane + direction * 1.26, -EDGE, EDGE)
      r.clearOf = i
    }
    if (start < pos - car.v * dt && r.s >= pos && i !== r.clearOf && !r.hit) {
      if (dist < 1.21 && r.height >= 1.48) score(r, 'Car hop', 450)
      else if (dist >= 1.21 && dist < 2.08) score(r, 'Close call', 160)
      r.clearOf = i
    }
  }
  if (r.s >= length) {
    r.finish = time + (dt * (length - start)) / (r.s - start)
    r.s = length
  }
}
