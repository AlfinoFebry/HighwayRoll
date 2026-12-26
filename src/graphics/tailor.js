import * as T from 'three'
import { canvasTexture, geometry, paint } from './math.js'
import { rng } from '../course.js'
import { loadout } from '../loadout.js'
import { kits, wheels, decks, boots } from '../finishes.js'

// Tailored horizontal cross sections [height, width radius, depth radius, z offset].
// The seam faces forward so the back of each jacket has continuous print UVs.
export function loft(rows, n = 28, fold = 0, exponent = 1) {
  const vertices = [],
    idx = [],
    uv = []
  const y0 = rows[0][0],
    span = rows.at(-1)[0] - y0
  const curve = (t) => Math.sign(t) * Math.pow(Math.abs(t), exponent)
  for (let j = 0; j < rows.length; j++) {
    const [y, w, d, z = 0] = rows[j],
      v = (y - y0) / span
    for (let i = 0; i <= n; i++) {
      const a = (i / n - 0.5) * Math.PI * 2
      const wrinkle =
        fold *
        (Math.sin(a * 6 + v * 14) * 0.32 +
          Math.sin(9 * a + Math.sin(32 * v + Math.cos(3 * a))) * 0.24 +
          Math.cos(v * 39 + Math.cos(4 * a) * 2) * 0.48)
      const r = 1 + wrinkle
      vertices.push(curve(Math.sin(a)) * w * r, y + wrinkle * 0.046, curve(Math.cos(a)) * d * r + z)
      uv.push(i / n, v)
      const k = vertices.length / 3 - 1
      if (i && j) idx.push(k - n - 2, k - n - 1, k, k, k - 1, k - n - 2)
    }
  }
  const g = geometry(vertices, idx, uv)
  // Weld normals across the UV seam.
  const normals = g.attributes.normal
  const a = new T.Vector3(),
    b = new T.Vector3()
  for (let k = 0; k < normals.count; k += n + 1) {
    a.fromBufferAttribute(normals, k)
      .add(b.fromBufferAttribute(normals, k + n))
      .normalize()
    normals.setXYZ(k, a.x, a.y, a.z)
    normals.setXYZ(k + n, a.x, a.y, a.z)
  }
  return g
}

function fabric(ctx, w, h) {
  const rand = rng(98739)
  ctx.fillStyle = 'rgba(11,7,9,.13)'
  for (let j = 0; j < (w * h) / 31; j++) ctx.fillRect(rand() * w, rand() * h, 0.8 + rand(), 1.7)
  ctx.fillStyle = 'rgba(255,237,205,.04)'
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 0.9)
}
function bars(ctx, x, y, width, rise, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.transform(1, 0, -0.45, 1, 0, 0)
  ctx.fillStyle = color
  for (let i = 0; i < 3; i++) ctx.fillRect((width * i) / 3, 0, width * 0.24, rise)
  ctx.restore()
}
const bone = '#ece7d8',
  ink = '#17191f'
function raceNumber(ctx, text, x, y, size, large = false) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 100, size / 100)
  ctx.transform(1, 0, -0.16, 1, 14, 0)
  ctx.textAlign = 'center'
  ctx.font = '1000 122px Arial, sans-serif'
  ctx.lineWidth = large ? 7 : 12
  ctx.strokeStyle = large ? bone : ink
  ctx.strokeText(text, 2, 3)
  ctx.lineWidth = 6
  ctx.strokeText(text, 0, 0)
  ctx.fillStyle = large ? ink : bone
  ctx.fillText(text, 0, 0)
  ctx.restore()
}

export function wardrobe(slot, detail = true, choice, inline = false) {
  const texture = (w, h, draw) =>
    detail
      ? canvasTexture(w, h, draw)
      : canvasTexture(w / 2, h / 2, (ctx) => {
          ctx.scale(0.5, 0.5)
          draw(ctx, w, h)
        })
  const gear = loadout(choice, slot)
  const kit = kits[gear.jersey][1],
    lid = kits[gear.helmet][1]
  const num = String(gear.number).padStart(2, '0')
  const midnight = gear.pattern === 2
  const light = gear.pattern === 0 || (gear.pattern === 1 && gear.jersey === 6)
  const jacket = texture(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = midnight ? ink : gear.pattern === 1 ? kit : bone
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = kit
    ctx.fillRect(0, 0, w, 101)
    ctx.fillRect(0, h - 63, w, 63)
    ctx.fillStyle = ink
    ctx.fillRect(0, 0, w, 30)
    ctx.fillRect(0, h - 26, w, 26)
    ctx.fillRect(0, 117, w, 7)
    ctx.fillRect(0, 438, w, 6)
    ctx.fillStyle = '#17181d37'
    for (let y = 116; y < 414; y += 6)
      for (let x = 220; x < 819; x += 6) ctx.fillRect(x + (y % 12 ? 2 : 0), y, 1.35, 1.6)
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(w * 0.5, 0)
      ctx.scale(s, 1)
      ctx.fillStyle = kit
      ctx.beginPath()
      ctx.moveTo(95, 83)
      ctx.lineTo(220, 188)
      ctx.lineTo(282, 488)
      ctx.lineTo(170, 488)
      ctx.lineTo(144, 175)
      ctx.fill()
      ctx.fillStyle = ink
      ctx.beginPath()
      ctx.moveTo(110, 106)
      ctx.lineTo(153, 153)
      ctx.lineTo(219, 478)
      ctx.lineTo(191, 478)
      ctx.lineTo(141, 169)
      ctx.fill()
      ctx.restore()
    }
    if (midnight) {
      ctx.save()
      ctx.transform(1, -0.45, 0, 1, 0, 0)
      ctx.fillStyle = kit
      for (const y of [393, 415, 548, 569]) ctx.fillRect(0, y, w, 12)
      ctx.fillStyle = '#fff5eb22'
      for (let x = 0; x < w; x += 24)
        for (let y = 431; y < 546; y += 24) ctx.fillRect(x + (y % 48 < 24 ? 12 : 0), y, 12, 12)
      ctx.restore()
    } else if (gear.pattern === 1) {
      ctx.fillStyle = '#11162742'
      for (let x = 0; x < w; x += 28) ctx.fillRect(x, 125, 3, 311)
    }
    ctx.fillStyle = light ? ink : bone
    ctx.textAlign = 'center'
    ctx.font = 'italic 900 25px Arial'
    ctx.fillText('H I G H W A Y', 512, 168)
    raceNumber(ctx, num, 501, 340, 158, light)
    bars(ctx, 486, 376, 65, 14, gear.pattern === 1 ? bone : kit)
    ctx.fillStyle = bone
    ctx.fillRect(600, 458, 65, 21)
    ctx.fillStyle = ink
    ctx.font = 'bold 11px Arial'
    ctx.fillText('RACING', 632, 473)
    fabric(ctx, w, h)
  })
  const sleeve = texture(384, 768, (ctx, w, h) => {
    ctx.fillStyle = kit
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = ink
    ctx.fillRect(0, 276, w, h - 276)
    ctx.fillStyle = bone
    ctx.fillRect(0, 154, w, 53)
    ctx.fillRect(0, 219, w, 11)
    for (let j = 0; j < 3; j++) bars(ctx, 32 + j * 128, 165, 67, 29, ink)
    ctx.fillStyle = '#30323a'
    ctx.fillRect(0, 315, w, 149)
    ctx.fillStyle = '#171820'
    ctx.fillRect(0, 332, w, 8)
    ctx.fillRect(0, 447, w, 8)
    ctx.fillRect(0, 675, w, 69)
    ctx.fillStyle = kit
    ctx.fillRect(0, 688, w, 15)
    for (let x = 22; x < w; x += 128) bars(ctx, x, 366, 66, 28, '#15171c')
    fabric(ctx, w, h)
  })
  const helmet = texture(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = lid
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#10131a'
    ctx.fillRect(0, 0, 429, 308)
    ctx.fillRect(595, 0, 429, 308)
    ctx.fillRect(0, 365, w, h)
    ctx.fillStyle = lid
    ctx.fillRect(0, 310, w, 45)
    ctx.fillStyle = bone
    ctx.fillRect(429, 0, 8, 308)
    ctx.fillRect(587, 0, 8, 308)
    ctx.fillRect(0, 365, w, 8)
    ctx.fillStyle = ink
    ctx.fillRect(397, 195, 230, 102)
    bars(ctx, 469, 220, 115, 52, bone)
    for (const x of [247, 772]) raceNumber(ctx, num, x, 284, 73)
  })
  const trousers = texture(512, 768, (ctx, w, h) => {
    ctx.fillStyle = '#383842'
    ctx.fillRect(0, 0, w, h)
    for (const x of [66, 322]) {
      ctx.fillStyle = '#2b2c34'
      ctx.fillRect(x, 0, 96, h)
      ctx.fillStyle = '#16171d'
      ctx.fillRect(x - 6, 0, 6, h)
      ctx.fillRect(x + 94, 0, 6, h)
      ctx.fillStyle = '#54535b'
      for (let y = 0; y < h; y += 8) {
        ctx.fillRect(x - 8, y, 1.6, 4)
        ctx.fillRect(x + 101, y, 1.6, 4)
      }
      ctx.fillStyle = '#11121a'
      ctx.fillRect(x - 2, 85, 100, 11)
      ctx.fillStyle = kit
      ctx.fillRect(x + 72, 90, 21, 5)
      bars(ctx, x + 27, 125, 63, 20, '#8d8b86')
    }
    ctx.fillStyle = '#171a20'
    ctx.fillRect(0, 296, w, 19)
    ctx.fillRect(0, 463, w, 17)
    ctx.fillStyle = '#292b31'
    ctx.fillRect(0, 315, w, 148)
    ctx.fillStyle = '#161920'
    for (const x of [0, w]) {
      ctx.beginPath()
      ctx.ellipse(x, 388, 81, 68, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#1d2026'
    ctx.fillRect(0, 733, w, 35)
    ctx.fillStyle = '#d7d1bc'
    ctx.fillRect(0, 744, w, 3)
    const rand = rng(3821)
    for (let j = 0; j < 99; j++) {
      ctx.fillStyle = j % 2 === 0 ? '#12131a24' : '#ffffff09'
      ctx.beginPath()
      const y = rand() * h,
        x = rand() * w
      ctx.moveTo(x, y)
      ctx.lineTo(x + rand() * 80, y - 5)
      ctx.lineTo(x + rand() * 109, y + rand() * 23)
      ctx.fill()
    }
    fabric(ctx, w, h)
  })
  const material = (map) => paint(0xffffff, { map, roughness: 0.89, vertexColors: true, side: T.DoubleSide })
  return {
    jacket: material(jacket),
    sleeve: material(sleeve),
    color: paint(kit),
    shell: paint(0xffffff, { map: helmet, roughness: 0.21, metalness: 0.18 }),
    rubber: paint(0x131419, { roughness: 0.84 }),
    pad: paint(0x242832, { roughness: 0.43 }),
    thigh: material(trousers),
    pants: paint(0x30303b, { roughness: 0.85 }),
    white: paint(0xf3e4cb),
    visor: paint(0x171625, { roughness: 0.075, metalness: 0.53 }),
    silver: paint(0xd1c8b6, { metalness: 0.54, roughness: 0.36 }),
    wheel: paint(wheels[inline ? gear.rollers : gear.wheels][1], { roughness: 0.36 }),
    deck: gear.deck,
    edge: paint(decks[gear.deck][3]),
    boot: paint(boots[gear.boots][1], { roughness: 0.44 }),
    buckle: paint(boots[gear.boots][2]),
    frame: paint(boots[gear.boots][3], { metalness: 0.35 }),
  }
}
