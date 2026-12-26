import * as T from 'three'
import { clamp, mix } from '../course.js'
import { heading, rotationBetween } from '../motion.js'
import { vec } from './math.js'

// Local space is metres above the road. The board noses down -Z. Shoulder
// and hip frames turn independently, so a slide doesn't rotate the whole
// body around an ankle. Lengths are joint centre to joint centre.
export const anatomy = { femur: 0.438, shin: 0.432, upper: 0.317, fore: 0.283, back: 0.481 }
const down = vec(0, -1, 0)
const swingTo = (direction) => new T.Quaternion().setFromUnitVectors(down, direction)
const smooth = (n, lo = 0, hi = 1) => T.MathUtils.smoothstep(n, lo, hi)
const attitude = (pitch, yaw, roll = 0, order = 'YXZ') =>
  new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, order))
const move = (origin, q, x, y, z) => vec(x, y, z).applyQuaternion(q).add(origin)

// Bend toward the pole in the plane perpendicular to the line of reach.
// Feet are fixed first. We lower the pelvis before solving instead of
// stretching the legs, and only the free wrists can be reach-limited.
function hinge(start, end, pole, upper, lower) {
  const axis = end.clone().sub(start)
  const length = axis.length()
  axis.multiplyScalar(1 / length)
  const along = (upper * upper - lower * lower + length * length) / (2 * length)
  const bend = Math.sqrt(Math.max(0, upper * upper - along * along))
  // Rotate the resting flexion plane with the reach vector. A projected
  // fixed pole can go parallel to the limb and flip a bent elbow inside out.
  pole.y = 0
  pole.normalize().applyQuaternion(swingTo(axis))
  return start.clone().addScaledVector(axis, along).addScaledVector(pole, bend)
}

function groundedFoot(side, inline, boardQ, tuck, turn, stride, recovery, air, slide) {
  const trailing = side > 0
  let position, q, toes
  if (inline) {
    const extension = Math.max(0, stride * side)
    const lift = Math.max(0, recovery * side)
    // Push out, recover the skate under the body, then glide. At speed
    // both skates stay low, with the inside foot leading into the turn.
    position = vec(
      side * (0.132 + 0.235 * extension + 0.026 * air - 0.039 * tuck),
      0.096 + lift * 0.083,
      side * ((0.106 - turn * 0.137 - 0.041 * tuck) * (1 - slide * 0.66)) + extension * 0.183 - lift * 0.039
    )
    toes = -side * (0.069 + 0.325 * extension) + turn * 0.16
    q = attitude(-lift * 0.29, toes, -turn * 0.095)
  } else {
    // Regular stance. Pivot around the rear forefoot as the heel comes
    // off the deck in a tuck. The trailing knee folds behind the leading leg.
    toes = trailing ? -0.812 + 0.528 * tuck + 0.241 * air + (0.14 + 0.3 * turn) * slide : -0.52 + 0.26 * tuck
    const heel = trailing
      ? 0.451 * tuck + 0.304 * slide + 0.225 * air + 0.072 * Math.max(0, turn)
      : 0.124 * slide
    const pivot = vec(-0.008, 0.12, trailing ? 0.257 - tuck * 0.049 - 0.07 * slide : -0.275)
    const yaw = attitude(0, toes),
      foot = attitude(-heel, toes)
    const ball = vec(0, 0, -0.103)
    position = pivot
      .add(ball.clone().applyQuaternion(yaw))
      .sub(ball.applyQuaternion(foot))
      .applyQuaternion(boardQ)
    q = boardQ.clone().multiply(foot)
  }
  return { position, q, ankle: move(position, q, 0, 0.096, 0.021) }
}

export function poseFor(r, t, inline = false, showcase = false) {
  const stage = Number(showcase)
  const drift = mix(r.drift, inline ? 0 : -0.247, stage),
    slide = smooth(Math.abs(drift))
  const toeSide = inline ? 0 : smooth(drift)
  const turn = mix(r.lean, (inline ? -0.415 : -0.705) + 0.041 * Math.sin(t * 0.74), stage)
  const air = r.spring ?? smooth(r.height, 0, 0.81)
  const tuck = r.fold ?? smooth(r.tuck) * (1 - slide) * (1 - air)
  const brake = r.brake || 0
  const impact = r.shock ?? Math.min(1, r.hit * 1.16)
  const compress = Math.sin(Math.PI * smooth(r.land, 0, 0.32))
  const glide = mix(smooth(mix(r.speed, 26, stage), 8, 35), 1, slide)
  const phase = (showcase ? 0 : r.s) * 0.55
  const push = inline
    ? (1 - stage) * (1 - smooth(r.speed, 10, 24)) * (1 - tuck) * (1 - slide) * (1 - air) * (1 - brake)
    : 0
  const stride = Math.sin(phase) * push
  const recovery = Math.cos(phase) * push
  const breath =
    Math.sin(t * 2.42 + 0.4) * 0.006 +
    (showcase ? 0 : 0.004 * (Math.sin(r.s * 0.54) + Math.sin(r.s * 0.9) * 0.48)) * (1 - slide)
  const sway = Math.sin(t * 1.26) * 0.012
  const rotation = r.yaw ?? heading(r)
  // Spot the landing with the helmet, then the shoulders, before the deck.
  const lead = clamp(r.spinRate / 8.42, -1, 1) * air
  const rootQ = attitude(
    0.145 * smooth(r.ramp, 0, 0.38) + air * (0.044 + 0.029 * r.vy),
    -rotation,
    0.085 * air * turn
  )
  const carve = r.carve ?? clamp(Math.atan2(r.lateral, Math.max(11, r.speed)), -0.34, 0.34)
  const boardYaw = (inline ? 0 : stage * 0.364) - 0.8 * carve - 0.074 * turn - (inline ? 0.49 : 0.94) * drift
  const boardQ = attitude(0, boardYaw)
  const stance = inline ? 0 : 1
  const hipYaw = boardYaw * 0.75 + stance * (-0.862 + 0.47 * tuck + 0.12 * slide)
  const hipQ = attitude(-0.065 - 0.17 * tuck, hipYaw, -0.09 * turn)
  const pelvis = vec(
    -0.066 * stance + 0.107 * turn + 0.031 * drift - 0.088 * toeSide - 0.091 * stride + 0.6 * sway,
    0.965 -
      0.06 * glide -
      0.088 * showcase -
      0.121 * tuck -
      0.05 * Math.abs(turn) -
      0.289 * slide -
      (1 - 0.9 * slide) * (0.11 * air + 0.094 * compress + 0.083 * brake + 0.061 * impact) +
      breath -
      0.065 * push,
    0.101 + 0.096 * tuck + 0.033 * glide + 0.076 * slide - 0.058 * toeSide + 0.054 * brake
  )
  const limbs = []
  for (const side of [-1, 1]) {
    const foot = groundedFoot(side, inline, boardQ, tuck, turn, stride, recovery, air, slide)
    if (inline) {
      foot.position.applyQuaternion(boardQ)
      foot.ankle.applyQuaternion(boardQ)
      foot.q.premultiply(boardQ)
    }
    const hipOffset = vec(side * 0.094, 0, 0).applyQuaternion(hipQ)
    const horizontal =
      (pelvis.x + hipOffset.x - foot.ankle.x) ** 2 + (pelvis.z + hipOffset.z - foot.ankle.z) ** 2
    const length = anatomy.femur + anatomy.shin - 0.014
    pelvis.y = Math.min(
      pelvis.y,
      foot.ankle.y - hipOffset.y + Math.sqrt(Math.max(0, length * length - horizontal))
    )
    limbs.push({ side, foot, hipOffset })
  }

  // Spine inclination, twist and roll are separate. Let the outside
  // shoulder rise to balance the line between the board and the slide puck.
  const pitch =
    0.418 +
    0.163 * glide +
    0.094 * (1 - stance) * (1 - slide) * (1 - tuck) +
    0.17 * showcase +
    0.675 * tuck +
    0.147 * slide +
    0.137 * compress +
    0.152 * air +
    0.058 * push -
    0.151 * brake +
    breath
  const roll =
    0.112 * stance + 0.32 * turn + 0.579 * drift - 0.106 * stride + 0.065 * impact * Math.sin(16 * t) + sway
  const twist =
    stance * (-0.362 + 0.225 * tuck) +
    0.41 * drift +
    0.582 * toeSide +
    0.092 * turn -
    0.181 * stride +
    boardYaw * 0.22 +
    0.16 * air * turn -
    0.27 * lead
  const chestQ = attitude(-pitch, twist, -roll, 'ZXY')
  const shoulders = move(pelvis, chestQ, 0, anatomy.back, 0)
  const neck = move(shoulders, chestQ, 0, 0.087, -0.008)
  const head = neck.clone().add(vec(0.027 * turn, 0.118 - 0.018 * tuck, -0.083 - 0.031 * tuck))
  const headQ = attitude(
    -0.119 - 0.141 * tuck - 0.056 * glide - 0.06 * compress,
    -0.133 * stance - 0.319 * turn + 0.043 * Math.sin(0.94 * t) - 0.071 * drift - 0.52 * lead,
    -0.143 * turn + 0.06 * drift - 0.058 * stance
  )
  const reach = anatomy.upper + anatomy.fore
  for (const limb of limbs) {
    const { side, foot, hipOffset } = limb
    const hip = pelvis.clone().add(hipOffset)
    const pole = vec(0, 0, -1).applyQuaternion(foot.q)
    pole.x += side * (inline ? 0.118 : 0.108 + 0.068 * tuck)
    pole.z -= 0.107 + 0.32 * tuck
    if (!inline && side > 0)
      pole.lerp(
        vec(0.45 - 0.16 * turn, 0, -1),
        clamp(0.94 * Math.abs(drift) + 0.26 * Math.max(0, turn) + 0.31 * air, 0, 0.91)
      )
    if (inline) pole.lerp(vec(0.207 * side, 0, -1), slide * 0.75)
    const knee = hinge(hip, foot.ankle, pole, anatomy.femur, anatomy.shin)
    const shoulder = move(shoulders, chestQ, 0.193 * side, -0.009 - 0.018 * slide, 0.007)
    const inside = Math.max(0, turn * side),
      outside = Math.max(0, -turn * side)
    const plant = smooth(side * drift, 0.16, 0.93) * (1 - air)
    const free = Math.max(0, -drift * side)
    const swing = inline ? (-stride + 0.34 * (1 - push) * Math.sin(t * 1.23 + 0.75)) * side : side * 0.76
    // Ease the wrists from a relaxed downhill balance into a hold just
    // behind the waist, keeping a little room between elbow and jacket.
    const wrist = shoulder
      .clone()
      .add(
        vec(
          side *
            (0.149 +
              0.267 * outside +
              0.089 * inside +
              0.155 * air +
              0.052 * brake +
              0.082 * showcase +
              0.038 * Math.sin(t * 1.54 + 0.74 * side)),
          -0.482 + 0.199 * outside + 0.083 * swing + 0.235 * air + 0.15 * impact + 0.048 * showcase,
          0.054 +
            swing * 0.402 +
            0.048 * outside +
            0.091 * brake +
            0.064 * impact +
            0.054 * Math.sin(t * 1.19 + side)
        )
      )
    wrist.x -= side * stage * (side > 0 ? 0.093 : 0.044)
    wrist.y -= stage * (side > 0 ? 0.081 : 0.015)
    wrist.z -= stage * 0.139 * (side > 0 ? 1 : -0.68)
    const clasp = pelvis.clone().add(vec(0.069 * side + 0.012, 0.247 + side * 0.023, 0.096 + side * 0.035))
    const fold = tuck
    wrist.lerp(clasp, fold)
    const arc = Math.sin(fold * Math.PI)
    wrist.x += side * arc * 0.175
    wrist.y -= 0.106 * arc
    wrist.z += 0.086 * arc
    wrist.lerp(shoulder.clone().add(vec(0.505 * side, -0.047, 0.152)), smooth(free))
    const reachDown = shoulder.y - 0.093
    const radius = Math.sqrt(Math.max(0.008, (reach - 0.019) ** 2 - reachDown * reachDown))
    const palm = shoulder
      .clone()
      .add(vec(side * 0.84 * radius, -reachDown, (0.542 - 1.076 * toeSide) * radius))
    wrist.lerp(palm, plant)
    const arm = wrist.clone().sub(shoulder)
    arm.clampLength(0.34, reach - 0.016)
    wrist.copy(shoulder).add(arm)
    const elbowPole = vec(
      side * (0.338 + 0.61 * fold - 0.624 * outside),
      0,
      1.17 - 1.85 * fold - 0.34 * plant - 1.3 * plant * toeSide
    )
    const elbow = hinge(shoulder, wrist, elbowPole, anatomy.upper, anatomy.fore)
    const pointing = wrist.clone().sub(elbow).normalize()
    // Separate swing and twist so the fingers never take the long route
    // around the wrist while reaching for the clasp or placing a palm.
    pointing.lerp(vec(-side * 0.89, -0.45, -0.055), fold)
    pointing.lerp(vec(0.505 * side, -0.353, 0.788), plant).normalize()
    const handQ = swingTo(pointing)
    handQ.multiply(attitude(0, side * (1.19 - 0.78 * fold - 0.62 * plant)))
    const tip = move(wrist, handQ, 0, -0.098, -0.061)
    Object.assign(limb, { hip, knee, shoulder, elbow, wrist, handQ, tip, plant })
  }
  return { rootQ, boardQ, hipQ, pelvis, chestQ, shoulders, neck, head, headQ, limbs, tuck, air, slide }
}

// Only the visible weight transfer is filtered. Steering, scores and
// collisions stay on the authoritative 60 Hz simulation. Cutting cameras,
// changing equipment or restarting a race resets the filter immediately.
export function riderMotion() {
  let previous, lastTime, lastS, menu
  return (r, time, showcase = false) => {
    const dt = time - lastTime
    const snap =
      !previous || dt <= 0 || dt > 0.24 || Math.abs(r.s - lastS) > 12 || r.s < lastS - 1 || showcase !== menu
    const current = { ...r }
    function follow(key, goal, rate, limit) {
      if (snap) return (current[key] = goal)
      const delta = (goal - previous[key]) * (1 - Math.exp(-dt * rate))
      return (current[key] = previous[key] + clamp(delta, -limit * dt, limit * dt))
    }
    // Turn through the short arc on touchdown. Cap the speed of the
    // recovery for a half turn so the board cannot whip back in one frame.
    const yaw = r.yaw ?? heading(r)
    current.yaw = snap ? yaw : previous.yaw + clamp(rotationBetween(previous.yaw, yaw), -8.6 * dt, 8.6 * dt)
    follow('spinRate', r.spinRate, 16, 48)
    follow('lean', r.lean, 13, 4.8)
    follow('drift', r.drift, 16, 3.2)
    follow('shock', Math.min(1, r.hit * 1.16 + (r.bump || 0) * 1.3), 16, 8)
    follow('carve', clamp(Math.atan2(r.lateral, Math.max(11, r.speed)), -0.34, 0.34), 18, 2.7)
    follow('spring', smooth(r.height, 0, 0.81), 24, 5.4)
    follow(
      'fold',
      smooth(r.tuck) * (1 - smooth(Math.abs(r.drift))) * (1 - smooth(r.height, 0, 0.81)),
      14,
      2.23
    )
    previous = current
    lastTime = time
    lastS = r.s
    menu = showcase
    return current
  }
}
