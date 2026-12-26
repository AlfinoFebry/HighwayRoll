import * as T from 'three'
import { sunset, sakura, damp, clamp, mix } from '../course.js'
import { TOP_SPEED } from '../simulation.js'
import { peerVisibility } from '../motion.js'
import { sun, noiseMap, glowMap, vec, position } from './math.js'
import { spray } from './effects.js'
import { atmosphere } from './atmosphere.js'
import { skyMap } from './lighting.js'
import { sky, birds } from './sky.js'
import { pavement } from './pavement.js'
import { landscape } from './land.js'
import { forestTexture } from './forest.js'
import { springScenery } from './sakura.js'
import { roadside } from './roadside.js'
import { skater } from './rider.js'
import { exposureField } from './exposure.js'
import { stoneTile } from './mineral.js'
import { lens } from './lens.js'
import { vehicles } from './cars.js'

export function world(canvas, initial = 'high', firstCourse = sunset) {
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
  const skyDome = atmosphere(renderer, noise)
  skyMap.value = skyDome.texture
  const flock = birds(scene)
  const cars = vehicles(scene)
  const stone = stoneTile(noise)
  const forest = forestTexture()
  // Generate a route on first use. Switching back reuses its static buffers,
  // while only the active route holds a full-size reflection target.
  const routes = new Map()
  function route(course) {
    if (routes.has(course)) return routes.get(course)
    const root = new T.Group()
    sky(root, noise, time, course)
    const visibility = exposureField(course)
    const ground = pavement(root, noise, cars.contacts, stone, visibility, time, course)
    const land = landscape(root, noise, stone, course, forest)
    const signs = roadside(root, glow, course)
    const spring = course === sakura ? springScenery(root, course, time, noise) : null
    const result = { root, visibility, ground, land, signs, spring, course }
    routes.set(course, result)
    return result
  }
  let active = route(firstCourse)
  scene.add(active.root)
  const riders = new Map()
  const effects = spray(scene, glow)
  const cameraLens = lens(renderer)
  let scale = 1,
    range = 480,
    pixelLimit = Infinity,
    quality = initial
  function resize(q = quality, pixels = Infinity) {
    quality = q
    pixelLimit = pixels
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    const ultra = q === 'ultra'
    const fac = q === 'low' ? 0.66 : q === 'medium' ? 0.83 : 1
    const budget = ultra ? 3686400 : 2700000
    scale = Math.min(
      Math.min(Math.max(ultra ? 1.12 : 0, window.devicePixelRatio), Math.sqrt(budget / (w * h))) * fac,
      Math.sqrt(pixels / (w * h)),
      renderer.capabilities.maxTextureSize / Math.max(w, h)
    )
    const width = Math.max(1, Math.round(w * scale)),
      height = Math.max(1, Math.round(h * scale))
    if (width !== canvas.width || height !== canvas.height) renderer.setSize(width, height, false)
    camera.aspect = w / h
    scene.fog.color.setHex(active.spring ? 0xbba5bb : 0xbd9183)
    sunlight.color.setHex(active.spring ? 0xffd5ba : 0xffbb74)
    fill.color.setHex(active.spring ? 0xf5f4ff : 0xfff3ef)
    skyDome.resize(ultra, !!active.spring)
    cameraLens.resize(canvas.width, canvas.height, q)
    const reflection = ultra ? 0.72 : 0.42
    active.ground.resize(
      q === 'low' ? 0 : Math.round(width * reflection),
      Math.round(height * reflection),
      ultra
    )
    range = ultra ? 620 : q === 'low' ? 335 : 480
    const size = ultra
      ? Math.min(renderer.capabilities.maxTextureSize, 2560)
      : q === 'high'
        ? 1536
        : q === 'medium'
          ? 1024
          : pixels < 230400
            ? 512
            : 768
    sunlight.shadow.radius = ultra ? 3.2 : 2
    if (size !== sunlight.shadow.mapSize.x) {
      sunlight.shadow.map?.dispose()
      sunlight.shadow.map = null
      sunlight.shadow.mapSize.set(size, size)
    }
  }
  resize()
  // Hold old materials through the next draw so Three can share already
  // compiled programs while changing a kit. Build peers in the lobby.
  const retired = []
  function model(slot, inline, gear, local) {
    let rider = riders.get(slot)
    if (rider && (rider.inline !== inline || rider.local !== local || rider.gear !== gear)) {
      rider.anchor.visible = false
      retired.push(rider)
      riders.delete(slot)
      rider = null
    }
    if (!rider) {
      rider = skater(scene, slot, inline, local, gear)
      rider.anchor.visible = false
      rider.local = local
      rider.gear = gear
      riders.set(slot, rider)
    }
    return rider
  }
  function prepare(roster, ownSlot) {
    for (const p of roster) if (p.slot !== ownSlot) model(p.slot, p.inline, p.gear, false)
  }
  function place(slot, inline, r, t, menu, gear, local = true) {
    const rider = model(slot, inline, gear, local)
    rider.anchor.visible = true
    rider.pose(r, t, menu, active.course.road)
    return rider
  }
  let trail = 0,
    cameraSpeed = 0,
    lensTuck = 0,
    tilt = 0,
    lift = 0,
    wasMenu = true
  const screen = vec(),
    helmet = vec()
  function draw(
    r,
    t,
    dt,
    {
      menu,
      inline,
      gear,
      editor,
      social,
      slot = 0,
      others = [],
      time: clock = 0,
      motion = true,
      touch = false,
      course = firstCourse,
    }
  ) {
    if (active.course !== course) {
      scene.remove(active.root)
      active.ground.resize(0, 0, false)
      active = route(course)
      scene.add(active.root)
      resize(quality, pixelLimit)
    }
    const { visibility, ground, land, signs, spring } = active
    const { road } = course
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
    land(r.s, range, quality === 'ultra')
    signs(r.s, range)
    spring?.(r.s, quality)
    for (const model of riders.values()) model.anchor.visible = false
    const intro = motion ? 1 - T.MathUtils.smoothstep(clock, -3, -1) : 0
    trail = wasMenu || menu ? r.x : damp(trail, r.x, 9.3, dt)
    const camX = mix(trail, r.x, 0.41)
    const rider = place(slot, inline, r, t, menu ? 1 : intro, gear)
    for (const peer of others) {
      peer.opacity = peer.r.finish ? 0 : peerVisibility(r, peer.r, camX)
      if (peer.opacity <= 0) continue
      place(peer.slot, peer.inline, peer.r, t, false, peer.gear, false).visibility.value = peer.opacity
    }
    cars.update(r.s, menu ? 0 : Math.max(0, clock), r.x, course)
    const rolling = !menu && clock > 0 && !r.finish
    effects(r, rider, dt, rolling, quality === 'ultra', road)
    const narrow = camera.aspect < 1.45
    const offset = narrow ? camera.aspect * 0.69 : camera.aspect * 0.54
    const lens = narrow ? 49 : 43
    const dolly = motion ? Math.sin(t * 0.29) * 0.038 : 0
    let focalDistance = narrow ? 3.58 : 3.38
    if (menu && (editor || social)) {
      const closeUp = editor === 'ride'
      const portrait = social && matchMedia('(orientation: portrait)').matches
      // Aim the optical center slightly left of the subject so it stays
      // beside the swatches in both tablet and ultrawide viewports.
      const size = !editor
        ? 3.26
        : closeUp
          ? (inline ? 1.08 : 1.57) * Math.max(1, (portrait ? 1 : 1.82) / camera.aspect)
          : portrait
            ? 2.55
            : 2.15
      const offsetX = portrait
        ? 0
        : size * camera.aspect * (!editor ? 0.235 : closeUp ? (inline ? 0.255 : 0.219) : 0.213)
      const target = !editor ? 0.59 : closeUp ? 0.19 : 0.84
      const look = position(road(r.s, r.x, portrait && editor && !closeUp ? 0.57 : target))
      const eye = closeUp ? vec(inline ? -1.24 : -0.75, inline ? 0.33 : 1.15, 1.47) : vec(-0.65, 0.57, 3.48)
      focalDistance = eye.length()
      camera.position.copy(look).add(eye)
      camera.fov = (2 * Math.atan(size / (2 * eye.length())) * 180) / Math.PI
      camera.lookAt(look)
      camera.translateX(-offsetX)
    } else if (menu) {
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
      // A car impact can remove two thirds of our speed in a single tick.
      // Ease the camera independently, keeping a fixed field of view on touch.
      const targetSpeed = clamp(r.speed / TOP_SPEED, 0, 1)
      cameraSpeed = wasMenu || intro === 1 ? targetSpeed : damp(cameraSpeed, targetSpeed, 3.6, dt)
      lensTuck = wasMenu || intro === 1 ? r.tuck : damp(lensTuck, r.tuck, 4, dt)
      const speed = cameraSpeed
      const choppy = motion ? r.hit : 0
      // Lead the vertical suspension slightly on takeoff. Limit lag even on a dropped frame.
      const rise = (r.height + r.ramp) * 0.91
      lift = clamp(damp(lift, rise + r.vy * 0.042, 14, dt), rise - 0.2, rise + 0.24)
      tilt = damp(tilt, motion ? -0.047 * r.lean - 0.036 * r.drift + p.bank * 0.28 : 0, 5, dt)
      const distance = 3.78 + 0.21 * speed
      camera.fov = touch ? 60 : motion ? 50 + speed * 12.5 + lensTuck * 3.5 : 58
      // Keep the rider in the lower third but look further into fast bends.
      const ahead = 6.5 + 6 * speed
      camera.position.copy(
        road(
          r.s - distance,
          camX,
          1.7 - 0.22 * lensTuck - 0.13 * speed + lift + choppy * Math.sin(t * 43) * 0.038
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
    if (others.length) rider.head.getWorldPosition(helmet).project(camera)
    for (const peer of others) {
      screen.copy(road(peer.r.s, peer.r.x, peer.r.height + peer.r.ramp + 1.8)).project(camera)
      peer.screenX = 0.5 + screen.x * 0.5
      peer.screenY = 0.5 - screen.y * 0.5
      peer.visible =
        screen.z < 1 &&
        screen.z > 0 &&
        peer.opacity > 0.6 &&
        // A distant label over the local helmet looks like our own name.
        (Math.abs(screen.x - helmet.x) * camera.aspect > 0.112 || screen.y > helmet.y + 0.112) &&
        peer.r.s > r.s - 1 &&
        peer.r.s < r.s + 85 &&
        !peer.r.finish
    }
    flock(camera.position, t)
    ground.reflect(renderer, scene, camera, r, rider.contact, others, rolling)
    cameraLens.draw(
      scene,
      camera,
      r,
      dt,
      rolling && motion,
      focalDistance,
      menu ? (editor ? 1.32 : 1) : intro,
      !menu,
      road
    )
    while (retired.length) retired.pop().dispose()
    return renderer.info.render
  }
  function device() {
    const gl = renderer.getContext()
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    const name = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) || 'WebGL 2'
    return name
      .replace(/^ANGLE \([^,]+, /, '')
      .replace(/ \(0x[\da-f]+\).*| Direct3D.*|, (?:OpenGL|D3D).*/i, '')
  }
  return { draw, resize, device, prepare }
}
