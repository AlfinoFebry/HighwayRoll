import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { vec } from './math.js'

// Reuse one colored mesh per fixture, including the smaller metal fittings.
function timberwork() {
  const pieces = []
  function part(g, color, x = 0, y = 0, z = 0, rotation = 0) {
    const tint = new T.Color(color)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    g.rotateZ(rotation).translate(x, y, z)
    pieces.push(g)
  }
  const block = (color, x, y, z, w, h, d, angle) => part(new T.BoxGeometry(w, h, d), color, x, y, z, angle)
  const round = (color, x, y, z, r, h, taper = 1, angle = 0) =>
    part(new T.CylinderGeometry(r * taper, r, h, 16), color, x, y, z, angle)
  return { part, block, round, finish: () => mergeGeometries(pieces) }
}

const lacquer = 0xe03516,
  ink = 0x211a22,
  brass = 0xffbd55

export function torii() {
  const { part, block, round, finish } = timberwork()
  // Slightly inclined pillars, black sleeves and tapered stone footings.
  // The feet extend into both banks even when the road is cambered.
  for (const side of [-1, 1]) {
    const pillar = (color, y, r, h, taper) =>
      round(color, side * (6.94 - y * 0.051), y, 0, r, h, taper, side * 0.051)
    pillar(0x544d51, -1.4, 0.8, 3.24, 0.92)
    pillar(ink, 0.98, 0.59, 1.54, 0.91)
    pillar(brass, 1.71, 0.55, 0.071)
    pillar(lacquer, 5.42, 0.525, 7.4, 0.84)
    pillar(ink, 8.99, 0.56, 0.22, 1.12)
    pillar(brass, 8.86, 0.48, 0.066)
    block(0xab2216, side * 6.5, 9.19, 0, 1.52, 0.28, 1.23)
    block(ink, side * 8.31, 7.23, 0, 0.14, 0.56, 0.56)
  }
  block(lacquer, 0, 7.23, 0, 16.52, 0.54, 0.54)
  // Layered lintel and the upswept, overhanging black cap.
  function beam(color, y, width, height, depth) {
    const g = new T.BoxGeometry(width, height, depth, 40)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      p.setY(i, p.getY(i) + 1.16 * (x / 10.6) ** 4)
    }
    g.computeVertexNormals()
    part(g, color, 0, y)
  }
  beam(0xb12510, 9.38, 19.5, 0.3, 1.04)
  beam(lacquer, 9.78, 20.25, 0.56, 1.24)
  beam(0x421924, 10.1, 20.87, 0.15, 1.49)
  beam(ink, 10.26, 21.26, 0.24, 1.66)
  block(0xc72c18, 0, 8.27, 0, 1.17, 2.12, 0.65)
  block(brass, 0, 8.33, 0.365, 1.17, 1.84, 0.14)
  block(ink, 0, 8.33, 0.447, 1.02, 1.69, 0.062)
  // A five-petal flower inset in a small gilt tablet.
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.4
    const petal = new T.SphereGeometry(1, 9, 6).scale(0.106, 0.19, 0.034)
    part(petal, brass, -0.226 * Math.sin(a), 8.33 + 0.226 * Math.cos(a), 0.49, a)
  }
  // A shallow straw rope with folded white paper streamers.
  const sag = (x) => 6.22 + 0.014 * x * x
  const line = Array.from({ length: 17 }, (_, i) => {
    const x = (i - 8) * 0.815
    return vec(x, sag(x), 0.38)
  })
  part(new T.TubeGeometry(new T.CatmullRomCurve3(line), 32, 0.055, 6), 0xd6a45f)
  for (let i = -3; i <= 3; i++) {
    const x = i * 1.55
    for (let j = 0; j < 4; j++) {
      block(
        0xfff6e6,
        x + (j % 2) * 0.088,
        sag(x) - 0.107 - j * 0.147,
        0.38 + j * 0.009,
        0.143,
        0.217,
        0.025,
        j % 2 ? -0.45 : 0.47
      )
    }
  }
  return finish()
}

export function lantern() {
  const { block, round, finish } = timberwork()
  block(0x39353e, 0, -0.32, 0, 0.58, 1.21, 0.58)
  block(0x171624, 0, 0.49, 0, 0.36, 0.78, 0.36)
  block(0xb52614, 0, 1.32, 0, 0.21, 1.7, 0.21)
  block(ink, 0, 2.06, 0, 0.75, 0.12, 0.75)
  block(0xff7932, 0, 2.51, 0, 0.54, 0.82, 0.54)
  for (const side of [-1, 1]) {
    for (const dir of [-1, 1]) block(0x632820, side * 0.28, 2.51, dir * 0.28, 0.052, 0.86, 0.052)
    block(0xffe9a2, 0, 2.53, side * 0.272, 0.41, 0.65, 0.016)
    block(0xffc878, side * 0.272, 2.53, 0, 0.016, 0.65, 0.41)
    block(0x9a4a26, 0, 2.51 + side * 0.23, 0, 0.592, 0.025, 0.592)
  }
  block(0x272330, 0, 2.96, 0, 0.92, 0.1, 0.92)
  block(0x372735, 0, 3.048, 0, 0.69, 0.097, 0.69)
  block(0x1d1c28, 0, 3.13, 0, 0.47, 0.086, 0.47)
  round(0xb2794b, 0, 3.258, 0, 0.122, 0.19, 0.37)
  return finish()
}
