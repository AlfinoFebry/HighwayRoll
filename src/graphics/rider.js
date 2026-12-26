import { MeshDepthMaterial } from 'three'
import { vec, group, oval, box, rod, add, at } from './math.js'
import { loft, wardrobe } from './tailor.js'
import { batch, shoe, deck, skateCuff } from './gear.js'
import { poseFor, riderMotion } from './pose.js'
import { raceBoot, raceGlove } from './lod.js'
import { limbCloth, shirt } from './cloth.js'

function glove(parent, m, side) {
  const hand = group(parent)
  oval(hand, m.rubber, 0, -0.062, 0, 0.051, 0.088, 0.037)
  oval(hand, m.pad, 0, -0.079, 0.025, 0.045, 0.056, 0.016)
  oval(hand, m.white, 0, -0.098, -0.042, 0.044, 0.047, 0.021)
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.021
    const a = vec(x, -0.11, 0),
      b = vec(x * 1.08, -0.166 + Math.abs(i - 1) * 0.008, -0.012)
    const c = vec(x, -0.18 + Math.abs(i - 1) * 0.012, 0.005)
    rod(hand, m.rubber, a, b, 0.011)
    rod(hand, m.rubber, b, c, 0.011)
  }
  oval(hand, m.rubber, -side * 0.045, -0.064, -0.018, 0.02, 0.047, 0.026).rotation.z = -side * 0.47
  box(hand, m.color, 0, -0.046, 0.036, 0.048, 0.011, 0.006)
  batch(hand)
  return hand
}

function headgear(parent, m, detail) {
  const head = group(parent)
  const shell = loft(
    [
      [-0.138, 0.045, 0.05, 0.006],
      [-0.131, 0.101, 0.11, 0.008],
      [-0.11, 0.131, 0.144, 0.009],
      [-0.071, 0.148, 0.169, 0.001],
      [-0.026, 0.155, 0.177, -0.005],
      [0.016, 0.155, 0.182, -0.008],
      [0.055, 0.149, 0.173, -0.005],
      [0.095, 0.131, 0.157],
      [0.131, 0.09, 0.115],
      [0.146, 0.059, 0.071],
      [0.154, 0.021, 0.026],
      [0.155, 0, 0],
    ],
    detail ? 48 : 16,
    0,
    0.91
  )
  add(head, shell, m.shell)
  // Continuous chin guard under the smoked, wrap-around visor.
  add(
    head,
    loft(
      [
        [-0.154, 0.07, 0.06, -0.09],
        [-0.15, 0.103, 0.105, -0.073],
        [-0.13, 0.12, 0.151, -0.057],
        [-0.09, 0.131, 0.159, -0.049],
        [-0.08, 0.136, 0.151, -0.041],
      ],
      detail ? 32 : 12,
      0,
      0.85
    ),
    m.rubber
  )
  add(
    head,
    loft(
      [
        [-0.094, 0.109, 0.108, -0.091],
        [-0.079, 0.129, 0.139, -0.077],
        [-0.046, 0.15, 0.153, -0.067],
        [0.011, 0.156, 0.15, -0.063],
        [0.042, 0.148, 0.127, -0.058],
        [0.051, 0.126, 0.11, -0.067],
      ],
      detail ? 36 : 12,
      0,
      0.87
    ),
    m.visor
  )
  add(
    head,
    loft(
      [
        [-0.134, 0.105, 0.137],
        [-0.112, 0.132, 0.148],
      ],
      32
    ),
    m.rubber
  )
  if (detail)
    for (const side of [-1, 1]) {
      oval(head, m.silver, 0.153 * side, -0.028, -0.042, 0.009, 0.021, 0.021)
      oval(head, m.rubber, 0.16 * side, -0.028, -0.042, 0.005, 0.014, 0.014)
      oval(head, m.rubber, 0.086 * side, 0.102, 0.101, 0.024, 0.009, 0.035).rotation.x = 0.56
      oval(head, m.pad, 0.074 * side, -0.089, 0.128, 0.029, 0.006, 0.017)
    }
  batch(head)
  head.scale.set(0.853, 0.923, 0.925)
  return head
}

function waist(parent, m) {
  const hips = group(parent)
  add(
    hips,
    loft(
      [
        [-0.107, 0.109, 0.075, 0.02],
        [-0.087, 0.147, 0.107, 0.029],
        [-0.048, 0.172, 0.128, 0.014],
        [0.008, 0.169, 0.127, 0.008],
        [0.048, 0.149, 0.099],
        [0.073, 0.112, 0.076],
      ],
      28,
      0.035,
      0.82
    ),
    m.pants
  )
  batch(hips)
  return hips
}
export function skater(scene, slot, inline, detail = true, gear) {
  const m = wardrobe(slot, detail, gear, inline)
  const anchor = group(scene),
    root = group(anchor)
  const board = inline ? null : deck(root, m, detail)
  const hips = waist(root, m),
    torso = shirt(root, m.jacket, detail)
  const head = headgear(root, m, detail)
  const neck = oval(root, m.rubber, 0, 0, 0, 0.079, 0.117, 0.082, true)
  const pairs = [-1, 1].map((side) => ({
    sleeve: limbCloth(root, m.sleeve, true, detail),
    leg: limbCloth(root, m.thigh, false, detail, inline),
    cuff: inline && detail ? skateCuff(root, m) : null,
    foot: detail ? shoe(root, m, inline) : raceBoot(root, m, inline),
    hand: detail ? glove(root, m, side) : raceGlove(root, m),
  }))
  const visibility = { value: 1 }
  // Keep the rider's shadow pass independent of the instanced roadside
  // batches. Switching between them can recompile the depth shader on Go.
  const depth = new MeshDepthMaterial()
  const materials = new Set()
  anchor.traverse((o) => {
    if (!o.isMesh) return
    if (o.castShadow) o.customDepthMaterial = depth
    materials.add(o.material)
  })
  // Use one program variant for local and remote materials, so the first
  // opponent doesn't trigger a separate shader compile during a countdown.
  for (const material of materials) {
    const prepare = material.onBeforeCompile
    material.onBeforeCompile = (shader, renderer) => {
      prepare.call(material, shader, renderer)
      shader.uniforms.uVisibility = visibility
      shader.fragmentShader =
        'uniform float uVisibility;\n' +
        shader.fragmentShader.replace(
          '#include <alphatest_fragment>',
          `#include <alphatest_fragment>
        if(uVisibility<.999 && fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))>uVisibility)discard;`
        )
    }
  }
  const contact = Array.from({ length: 4 }, () => vec())
  const tip = vec(),
    motion = riderMotion()
  function pose(r, t, showcase, road) {
    const state = motion(r, t, showcase)
    const p = poseFor(state, t, inline, showcase)
    at(anchor, road(r.s, r.x, r.height + r.ramp))
    root.quaternion.copy(p.rootQ)
    if (board) board.quaternion.copy(p.boardQ)
    if (detail) {
      for (let i = 0; i < 4; i++) {
        const side = i < 2 ? -1 : 1,
          end = i % 2 ? 1 : -1
        const point = contact[i]
        if (inline) {
          const boot = p.limbs[i < 2 ? 0 : 1].foot
          point
            .set(0, -0.096, end * 0.104 - 0.025)
            .applyQuaternion(boot.q)
            .add(boot.position)
        } else point.set(0.118 * side, 0, 0.422 * end).applyQuaternion(p.boardQ)
        point.applyQuaternion(p.rootQ)
        point.set(point.x + r.x, r.s - point.z, Math.max(0, 1 - (point.y + r.height + r.ramp) * 5))
      }
    }
    hips.position.copy(p.pelvis)
    hips.quaternion.copy(p.hipQ)
    torso(p, t)
    neck.position.copy(p.neck)
    neck.quaternion.copy(p.chestQ)
    head.position.copy(p.head)
    head.quaternion.copy(p.headQ)
    for (let i = 0; i < 2; i++) {
      const { leg, sleeve, foot, hand } = pairs[i],
        l = p.limbs[i]
      leg(l.hip, l.knee, l.foot.ankle)
      pairs[i].cuff?.(l.foot, l.knee)
      sleeve(l.shoulder, l.elbow, l.wrist)
      foot.position.copy(l.foot.position)
      foot.quaternion.copy(l.foot.q)
      hand.position.copy(l.wrist)
      hand.quaternion.copy(l.handQ)
      if (l.side === (state.drift < 0 ? -1 : 1)) tip.copy(l.tip).applyQuaternion(p.rootQ)
    }
  }
  return {
    anchor,
    head,
    pose,
    tip,
    contact,
    visibility,
    slot,
    inline,
    dispose() {
      scene.remove(anchor)
      depth.dispose()
      anchor.traverse((o) => {
        // The unbatched neck uses the shared oval from math.js.
        if (o.isMesh && o !== neck) o.geometry.dispose()
      })
      for (const m of materials) {
        m.map?.dispose()
        m.dispose()
      }
    },
  }
}
