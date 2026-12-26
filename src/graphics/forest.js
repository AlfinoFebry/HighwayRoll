import * as T from 'three'
import { rng } from '../course.js'
import { shore } from './bay.js'
import { outputGLSL, sun } from './math.js'
import { haze } from './lighting.js'

// Four procedural evergreens in a single atlas. Rasterise boughs directly
// into packed pixels: issuing a canvas stroke per needle dominates startup
// on software-backed canvases. The atlas is shared by every clump of trees.
export function forestTexture() {
  const rand = rng(79481)
  const w = 1792,
    h = 896,
    size = w / 4
  const data = new Uint8Array(w * h * 4)
  const pixels = new Uint32Array(data.buffer)
  const tint = (r, g, b) => ((255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0
  const dark = tint(25, 21, 21),
    bark = tint(65, 46, 36),
    edge = tint(125, 76, 43)
  let left = 0
  function stroke(x, y, bx, by, r, c) {
    const dx = bx - x,
      dy = by - y
    const steps = 1 + Math.floor(Math.max(Math.abs(dx), Math.abs(dy)))
    for (let j = 0; j <= steps; j++) {
      const i = left + Math.floor(x + (dx * j) / steps),
        k = Math.round(y + (dy * j) / steps)
      if (i <= left + 5 || i >= left + size - 6 || k < 1 || k >= h - 1) continue
      const at = k * w + i
      pixels[at] = c
      if (r > 0.66) pixels[at + 1] = pixels[at + w] = c
      if (r > 1.34) pixels[at - 1] = pixels[at - w] = pixels[at + w + 1] = c
      if (r > 2.15) pixels[at + w - 1] = pixels[at + 2] = pixels[at - w - 1] = pixels[at - w + 1] = c
    }
  }
  for (let species = 0; species < 4; species++) {
    left = size * species
    const tall = h * 0.97
    const lean = rand() * 36 - 18,
      arc = rand() * 21 - 10
    const trunk = (f) => size * 0.5 + lean * f + Math.sin(Math.PI * f) * arc
    for (let y = 0; y < tall; y++) {
      const radius = (1 - y / tall) ** 0.83 * 6.9
      const x = Math.floor(trunk(y / tall))
      for (let k = -Math.ceil(radius); k <= radius; k++)
        pixels[y * w + left + x + k] = k > radius * 0.69 && rand() > 0.29 ? edge : rand() > 0.62 ? bark : dark
    }
    const start = [0.26, 0.12, 0.36, 0.21][species]
    const branches = []
    for (let f = start; f < 1; f += 0.018 + rand() * (species === 1 ? 0.022 : 0.042)) {
      const count = 3 + Math.floor(rand() * 5)
      const height = f * tall
      const width = 184 * (1 - f ** [1.37, 1.06, 2.22, 1.48][species]) ** 0.81
      const angle = rand() * 6.28
      for (let i = 0; i < count; i++) {
        const a = angle + (i * 6.283) / count
        const reach = width * (0.43 + rand() * 0.69)
        branches.push({
          f,
          height: height + rand() * 11,
          reach,
          dx: Math.sin(a) * reach,
          dz: Math.cos(a),
          sag: (rand() * 0.239 - (species === 1 ? 0.116 : 0.245)) * reach + f * 9,
        })
      }
    }
    branches.sort((a, b) => a.dz - b.dz)
    for (const { f, height, reach, dx, dz, sag } of branches) {
      const base = trunk(f)
      const light = rand() * 0.42 + 0.21 * f + 0.22 * dz + 0.2
      const step = 6 + Math.round(reach * 0.135)
      const tip = 12 + Math.max(0, sag) * 0.37
      let x = base,
        y = height
      for (let j = 1; j <= step; j++) {
        const u = j / step
        const px = x,
          py = y
        x = base + dx * u
        y = height + sag * u - reach * 0.084 * Math.sin(u * 3.14) + u * u * tip
        stroke(px, py, x, y, (1 - u) * 1.8, dark)
        const scale = (0.29 + Math.sqrt(1 - u) * 0.81) * Math.min(1, 0.14 + reach * 0.028)
        for (let side of [-1, 1]) {
          const ex = (0.15 + 0.16 * rand()) * dx * scale + side * (9 + rand() * 24) * scale * dz
          const ey = (rand() * 37 - 22 + u * 14) * scale
          const t = (light + 0.29 * u) * (0.74 + rand() * 0.33)
          const shade = tint(11 + t * 15, 18 + t * 24, 23 + t * 12)
          const bright =
            dx > 0 && rand() < 0.66
              ? tint(36 + 58 * t, 41 + 39 * t, 25 + t * 18)
              : tint(19 + 23 * t, 28 + 29 * t, 19 + 17 * t)
          stroke(x, y, x + ex, y + ey, 1.65, shade)
          // Tufts taper out towards the tip, with the upper side sunlit.
          for (let i = 0; i < 11; i++) {
            const k = rand(),
              sx = x + ex * k,
              sy = y + ey * k
            const x1 = sx + scale * ((rand() - 0.49) * 21 + ex * 0.17)
            const y1 = sy + scale * ((rand() - 0.44) * 25 + ey * 0.24)
            stroke(sx, sy, x1, y1, 0.53 + rand() * 1.72, y1 > sy && rand() > 0.51 ? bright : shade)
          }
        }
      }
    }
    for (let i = 0; i < 120; i++) {
      const f = 0.942 + rand() * 0.055,
        x = trunk(f),
        y = f * tall
      const r = Math.min(13, (1 - f) * 390)
      stroke(x, y, x + (rand() - 0.5) * r * 2, y + rand() * 13, 1.08, rand() > 0.7 ? bark : dark)
    }
  }
  const tex = new T.DataTexture(data, w, h)
  tex.generateMipmaps = true
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

// Thousands of pines share one instanced strip. At this distance an
// entire stand projects to only a handful of pixels above the ridge.
export function farForest(scene, texture) {
  const rand = rng(4279)
  const centers = [],
    data = []
  for (let i = 0; i < 9400; i++) {
    const s = rand() * 5250 - 530
    const t = 0.385 + rand() * 0.72
    const p = shore(s, t)
    if (p.y < -282 || Math.cos(t * 21 + s * 0.035) + Math.sin(s * 0.02 - t * 9) < -1.45) continue
    centers.push(p.x, p.y - 4, p.z)
    data.push(7.4 + rand() * 14.8, 0.79 + rand() * 0.53, rand() < 0.5 ? -1 : 1)
  }
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3))
  g.setIndex([0, 1, 2, 2, 3, 0])
  g.setAttribute('base', new T.InstancedBufferAttribute(new Float32Array(centers), 3))
  g.setAttribute('tuft', new T.InstancedBufferAttribute(new Float32Array(data), 3))
  g.instanceCount = centers.length / 3
  const mat = new T.ShaderMaterial({
    uniforms: { uMap: { value: texture }, uSun: { value: sun } },
    side: T.DoubleSide,
    vertexShader: `
      attribute vec3 base,tuft;
      varying vec2 st;
      varying vec3 light;
      varying vec3 fog;
      uniform vec3 uSun;
      ${haze}
      void main(){
        st=vec2(.5+position.x*tuft.z,position.y);
        vec3 ray=base-cameraPosition;
        float d=length(ray);
        vec3 v=ray/d;
        float mist=1.-smoothstep(-318.,-26.,base.y+24.);
        float clear=exp(-d*(.00039+mist*.000317));
        fog=scatterColor(v,uSun)*(1.-clear)+.057*mist*mist;
        float rim=exp(-length(v-uSun)*5.7);
        fog+=vec3(.398,.199,.064)*rim*smoothstep(0.,1560.,d);
        light=vec3(clear*tuft.y*(.52+.48*st.y));
        vec3 p=base;
        p.xz+=normalize(vec2(v.z,-v.x))*position.x*tuft.x*2.34;
        p.y+=st.y*tuft.x;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 st;
      varying vec3 light,fog;
      uniform sampler2D uMap;
      void main(){
        vec4 texel=texture2D(uMap,st);
        if(texel.a<.32)discard;
        vec3 col=fog+light*texel.rgb/texel.a;
        ${outputGLSL}
      }`,
  })
  const mesh = new T.Mesh(g, mat)
  mesh.layers.set(1)
  mesh.frustumCulled = false
  scene.add(mesh)
  return mesh
}

export function foliage(texture, grass = false) {
  return new T.ShaderMaterial({
    uniforms: { uMap: { value: texture }, uSun: { value: sun } },
    vertexColors: true,
    side: T.DoubleSide,
    vertexShader: `
      ${grass ? '' : 'attribute vec3 across;'}
      varying vec2 vUv;
      varying float tint;
      varying vec3 dir;
      void main(){
        tint=color.r;
        vUv=uv;
        vec3 world=position;
        ${
          grass
            ? ''
            : `
          // Turn distant silhouettes about their trunk. Vary the width
          // with the original growth axis, without ever going edge-on.
          vec2 root=position.xz-across.xy;
          vec2 eye=cameraPosition.xz-root;
          vec2 side=normalize(vec2(eye.y,-eye.x));
          float span=.78+.21*abs(dot(normalize(across.xy),side));
          world.xz=root+side*span*across.z;
        `
        }
        dir=world-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader: `
      varying vec2 vUv;
      varying float tint;
      varying vec3 dir;
      uniform vec3 uSun;
      uniform sampler2D uMap;
      ${haze}
      void main(){
        vec4 texel=texture2D(uMap,vUv);
        float d=length(dir);
        float alpha=texel.a;
        if(alpha<${grass ? '.44' : '.30'})discard;
        vec3 v=dir/d;
        float bloom=pow(max(0.,dot(v,uSun)),8.);
        ${
          grass
            ? `
          vec3 col=sRGBTransferOETF(texel).rgb*tint*(.47+.66*vUv.y);
          col+=vec3(.34,.185,.062)*bloom*vUv.y;
        `
            : `
          float branch=fract(vUv.x*4.);
          vec3 col=texel.rgb/max(alpha,.22)*(.62+.46*tint);
          float edge=pow(abs(branch-.45)*1.6,1.48)+.49*(1.-alpha);
          col+=vec3(.24,.125,.054)*bloom*(.38+edge*1.75)*(.45+vUv.y);
          col*=.59+.41*smoothstep(.06,.897,vUv.y);
        `
        }
        vec3 fog=scatterColor(v,uSun);
        col=mix(col,fog,1.-exp(-max(0.,d-7.)*.00498));
        ${outputGLSL}
      }`,
  })
}
