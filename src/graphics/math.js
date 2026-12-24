import * as T from 'three'
import { environment, skyMap } from './lighting.js'
import { road, rng } from '../course.js'

export const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export const position = ({ x, y, z }) => vec(x, y, z)
export const sun = vec(0.36, 0.095, -1).normalize()

export function at(object, s, lane = 0, height = 0) {
  const p = road(s, lane, height)
  object.position.copy(p)
  object.rotation.set(-Math.atan(p.grade), -p.heading, Math.atan(p.bank), 'YXZ')
  return object
}

export function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export function geometry(vertices, indices, uv, colors) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  if (indices) g.setIndex(indices)
  if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  if (colors) g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

export function add(parent, geo, material, x = 0, y = 0, z = 0, cast = false) {
  const mesh = new T.Mesh(geo, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = cast
  parent.add(mesh)
  return mesh
}

export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  parent.add(g)
  g.position.set(x, y, z)
  return g
}

const cube = new T.BoxGeometry()
const ball = new T.SphereGeometry(1, 16, 11)
const pipe = new T.CylinderGeometry(1, 1, 1, 9)
export const box = (p, m, x, y, z, w, h, d, cast = false) => {
  const a = add(p, cube, m, x, y, z, cast)
  a.scale.set(w, h, d)
  return a
}
export const oval = (p, m, x, y, z, w, h, d, cast = false) => {
  const a = add(p, ball, m, x, y, z, cast)
  a.scale.set(w, h, d)
  return a
}
export function rod(parent, m, a, b, r, cast = false) {
  const mesh = add(parent, pipe, m, 0, 0, 0, cast)
  mesh.position.lerpVectors(a, b, 0.5)
  mesh.scale.set(r, a.distanceTo(b), r)
  mesh.quaternion.setFromUnitVectors(vec(0, 1, 0), vec().subVectors(b, a).normalize())
  return mesh
}

export const basic = (color, options = {}) => new T.MeshBasicMaterial({ color, ...options })
// Analytic environment response for the sunset. Use the world normal to
// retain a cool sky reflection on clear coat even on the back-facing side.
function sunsetFinish(shader) {
  shader.uniforms.uSky = skyMap
  shader.uniforms.uSun = { value: sun }
  shader.fragmentShader = ('uniform vec3 uSun;\n' + environment + shader.fragmentShader).replace(
    '#include <opaque_fragment>',
    `
    vec3 worldN=transformNormalByInverseViewMatrix(normal,viewMatrix);
    vec3 eyeN=normalize((vec4(geometryViewDir,0.)*viewMatrix).xyz);
    vec3 reflected=reflect(-eyeN,worldN);
    float grazing=pow(1.-clamp(dot(geometryViewDir,normal),0.,1.),3.);
    float polish=pow(1.-roughnessFactor,2.);
    outgoingLight*=.76+.217*worldN.y;
    if(roughnessFactor<.59){
      vec3 env=reflectedCoast(reflected,uSun,roughnessFactor);
      outgoingLight+=env*env*(.24+.92*grazing)*polish;
    }
    float golden=smoothstep(-.03,.57,dot(worldN,uSun));
    outgoingLight+=vec3(1.,.465,.17)*(.019+grazing*.37)*golden;
    outgoingLight+=grazing*vec3(.021,.037,.052)*(.52+.48*worldN.y);
    #include <opaque_fragment>`
  )
}
export function paint(color, options = {}) {
  const mat = new T.MeshStandardMaterial({ color, roughness: 0.68, ...options })
  mat.onBeforeCompile = sunsetFinish
  return mat
}

// A packed tiling texture. R = fractal terrain, G = fine aggregate,
// B = random lattice, A = correlated ridges for stone and cloud detail.
export function noiseMap(n = 512) {
  const rand = rng(2908327)
  const lattice = new Float32Array(n * n)
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < lattice.length; i++) lattice[i] = rand()
  function octave(x, y, period) {
    const q = n / period
    const a = Math.floor(x / q),
      b = Math.floor(y / q)
    let u = x / q - a,
      v = y / q - b
    u = u * u * (3 - 2 * u)
    v = v * v * (3 - 2 * v)
    const c = (a + 1) % period,
      d = (b + 1) % period
    return (
      (lattice[b * n + a] * (1 - u) + lattice[b * n + c] * u) * (1 - v) +
      (lattice[d * n + a] * (1 - u) + lattice[d * n + c] * u) * v
    )
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x
      let f = 0,
        a = 0,
        w = 1,
        r = 0
      for (let p = 4; p <= n; p *= 2) {
        const h = octave(x, y, p)
        f += h * w
        r += Math.abs(h * 2 - 1) * w
        a += w
        w *= 0.62
      }
      data[4 * i] = Math.min(255, Math.max(0, 128 + (f / a - 0.5) * 368))
      data[4 * i + 1] = 255 * (rand() * 0.65 + octave(x, y, n / 2) * 0.35)
      data[4 * i + 2] = lattice[i] * 255
      data[4 * i + 3] = (255 * r) / a
    }
  const texture = new T.DataTexture(data, n, n)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.generateMipmaps = true
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.needsUpdate = true
  return texture
}

export function glowMap() {
  return canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [t, a] of [
      [0, 1],
      [0.08, 0.7],
      [0.21, 0.26],
      [0.42, 0.09],
      [1, 0],
    ])
      g.addColorStop(t, 'rgba(255,255,255,' + a + ')')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  })
}
export function glow(parent, map, color, x, y, z, w, h = w, opacity = 1) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map,
      color,
      opacity,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      fog: false,
    })
  )
  sprite.position.set(x, y, z)
  sprite.scale.set(w, h, 1)
  parent.add(sprite)
  return sprite
}

export const outputGLSL = /* glsl */ `
  gl_FragColor=sRGBTransferEOTF(vec4(clamp(col,0.,1.),1.));
  #include <colorspace_fragment>
`
