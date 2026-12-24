import * as T from 'three'
import { road, damp, clamp, mix } from '../course.js'
import { TOP_SPEED } from '../simulation.js'
import { sun, noiseMap, glowMap, vec, position } from './math.js'
import { spray } from './effects.js'
import { atmosphere } from './atmosphere.js'
import { skyMap } from './lighting.js'
import { sky, birds } from './sky.js'
import { pavement } from './pavement.js'
import { landscape } from './land.js'
import { roadside } from './roadside.js'
import { skater } from './rider.js'
import { exposureField } from './exposure.js'
import { stoneTile } from './mineral.js'
import { lens } from './lens.js'
import { vehicles } from './cars.js'

export function world(canvas) {
  const renderer = new T.WebGLRenderer({
    canvas,
    // The scene target handles MSAA. The canvas receives one fullscreen quad.
    antialias: false,
    powerPreference: 'high-performance',
    alpha: false,
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.info.autoReset = false
  const scene = new T.Scene()
  scene.fog = new T.FogExp2(0xbd9183, 0.0045)
  const camera = new T.PerspectiveCamera(43, 1, 0.065, 11500)
  camera.layers.enable(1) // Fine detail is omitted from the wet-road pass.
  const noise = noiseMap(),
    glow = glowMap(),
    time = { value: 0 }
  const sunlight = new T.DirectionalLight(0xffbb74, 3.46)
  const fill = new T.HemisphereLight(0xfff3ef, 0xb1999c, 1.72)
  const rim = new T.DirectionalLight(0xbfd9ff, 0.77)
  rim.position.set(-4, 6, 4)
  scene.add(fill, rim, sunlight, sunlight.target)
  sunlight.castShadow = true
  Object.assign(sunlight.shadow.camera, { near: 0.1, far: 105, top: 14, bottom: -14, left: -14, right: 14 })
  sunlight.shadow.mapSize.set(1536, 1536)
  sunlight.shadow.bias = -0.00028
  sunlight.shadow.normalBias = 0.012
  sunlight.shadow.radius = 2
  skyMap.value = atmosphere(renderer, noise)
  sky(scene, noise, time)
  const flock = birds(scene)
  const cars = vehicles(scene)
  const visibility = exposureField(),
    stone = stoneTile(noise)
  const ground = pavement(scene, noise, cars.contacts, stone, visibility)
  const land = landscape(scene, noise, stone)
  const signs = roadside(scene, glow)
  const riders = new Map()
  const effects = spray(scene, glow)
  const cameraLens = lens(renderer)
  let scale = 1,
    range = 480,
    quality = 'high'
  function resize(q = quality, pixels = Infinity) {
    quality = q
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const fac = q === 'low' ? 0.66 : q === 'high' ? 1 : 0.83
    scale = Math.min(
      Math.min(window.devicePixelRatio, Math.sqrt(2700000 / (w * h))) * fac,
      Math.sqrt(pixels / (w * h))
    )
    renderer.setSize(Math.round(w * scale), Math.round(h * scale), false)
    camera.aspect = w / h
    cameraLens.resize(canvas.width, canvas.height, q)
    ground.resize(q === 'low' ? 0 : Math.round(w * scale * 0.42), Math.round(h * scale * 0.42))
    range = q === 'low' ? 335 : 480
    const size = q === 'high' ? 1536 : q === 'medium' ? 1024 : pixels < 230400 ? 512 : 768
    if (size !== sunlight.shadow.mapSize.x) {
      sunlight.shadow.map?.dispose()
      sunlight.shadow.map = null
      sunlight.shadow.mapSize.set(size, size)
    }
  }
  resize()
  function place(slot, inline, r, t, menu, local = true) {
    let rider = riders.get(slot)
    if (rider && (rider.inline !== inline || rider.local !== local)) {
      rider.dispose()
      riders.delete(slot)
      rider = null
    }
    if (!rider) {
      rider = skater(scene, slot, inline, local)
      rider.local = local
      riders.set(slot, rider)
    }
    rider.anchor.visible = true
    rider.pose(r, t, menu)
    return rider
  }
  let trail = 0,
    tilt = 0,
    lift = 0,
    wasMenu = true
  const screen = vec()
  function draw(r, t, dt, { menu, inline, slot = 0, others = [], time: clock = 0, motion = true }) {
    time.value = t
    renderer.info.reset()
    renderer.shadowMap.autoUpdate = true
    const p = road(r.s)
    const sunlit = visibility.at(r.s)
    sunlight.intensity = 0.39 + sunlit * 3.64
    fill.intensity = 1.47 + 0.39 * sunlit
    sunlight.target.position.copy(p)
    sunlight.position.copy(p).addScaledVector(sun, 49)
    sunlight.position.y += 7
    land(r.s, range)
    signs(r.s, range)
    for (const model of riders.values()) model.anchor.visible = false
    const intro = motion ? 1 - T.MathUtils.smoothstep(clock, -3, -1) : 0
    const rider = place(slot, inline, r, t, menu ? 1 : intro)
    for (const peer of others) {
      if (peer.r.s < r.s - 3 || peer.r.s > r.s + 120 || peer.r.finish) continue
      place(peer.slot, peer.inline, peer.r, t, false, false)
    }
    cars.update(r.s, menu ? 0 : Math.max(0, clock), r.x)
    effects(r, rider, dt, !menu && clock > 0 && !r.finish)
    const narrow = camera.aspect < 1.45
    const offset = narrow ? camera.aspect * 0.69 : camera.aspect * 0.54
    const lens = narrow ? 49 : 43
    const dolly = motion ? Math.sin(t * 0.29) * 0.038 : 0
    if (menu) {
      camera.fov = lens
      camera.position.copy(
        road(
          r.s - (narrow ? 3.58 : 3.38) + dolly,
          r.x - offset + dolly,
          (narrow ? 1.26 : 1.08) + dolly * 0.35
        )
      )
      camera.lookAt(position(camera.position).add(vec(narrow ? 0.012 : -0.033, -0.114, -1)))
    } else {
      const speed = clamp(r.speed / TOP_SPEED, 0, 1)
      const choppy = motion ? r.hit : 0
      trail = wasMenu ? r.x : damp(trail, r.x, 9.3, dt)
      // Lead the vertical suspension slightly on takeoff. Limit lag even on a dropped frame.
      const rise = (r.height + r.ramp) * 0.91
      lift = clamp(damp(lift, rise + r.vy * 0.042, 14, dt), rise - 0.2, rise + 0.24)
      tilt = damp(tilt, motion ? -0.047 * r.lean - 0.036 * r.drift + p.bank * 0.28 : 0, 5, dt)
      const distance = 3.78 + 0.21 * speed
      const camX = mix(trail, r.x, 0.41)
      camera.fov = 50 + (motion ? speed * 12.5 + r.tuck * 3.5 : 8)
      // Keep the rider in the lower third but look further into fast bends.
      const ahead = 6.5 + 6 * speed
      camera.position.copy(
        road(
          r.s - distance,
          camX,
          1.7 - 0.22 * r.tuck - 0.13 * speed + lift + choppy * Math.sin(t * 43) * 0.038
        )
      )
      camera.lookAt(
        position(road(r.s + ahead, r.x * 0.81 + r.lateral * 0.12, 0.5 + lift * 0.84 - speed * 0.42))
      )
      camera.rotateZ(tilt + choppy * Math.sin(t * 46) * 0.023)
      if (intro > 0) {
        const from = position(road(r.s - (narrow ? 3.58 : 3.38), r.x - offset, narrow ? 1.26 : 1.08))
        const start = new T.Quaternion().setFromRotationMatrix(
          new T.Matrix4().lookAt(from, from.clone().add(vec(narrow ? 0.012 : -0.033, -0.114, -1)), camera.up)
        )
        camera.position.lerp(from, intro)
        camera.quaternion.slerp(start, intro)
        camera.fov = mix(camera.fov, lens, intro)
      }
    }
    wasMenu = menu
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    for (const peer of others) {
      screen.copy(road(peer.r.s, peer.r.x, peer.r.height + peer.r.ramp + 1.8)).project(camera)
      peer.screenX = 0.5 + screen.x * 0.5
      peer.screenY = 0.5 - screen.y * 0.5
      peer.visible =
        screen.z < 1 && screen.z > 0 && peer.r.s > r.s - 1 && peer.r.s < r.s + 85 && !peer.r.finish
    }
    flock(camera.position, t)
    ground.reflect(renderer, camera, r)
    cameraLens.draw(scene, camera, r, dt, !menu && motion && clock > 0 && !r.finish)
    return renderer.info.render
  }
  return { draw, resize }
}
