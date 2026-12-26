import * as T from 'three'
import { rng } from '../course.js'
import { canvasTexture, geometry, outputGLSL, sun, vec } from './math.js'
import { haze } from './lighting.js'

// Four cutouts of flowering sprays. Each is made from many individual
// blossoms, with fine, sparse edges so adjacent sprays can interleave.
function blossomAtlas() {
  const random = rng(31419)
  return canvasTexture(1024, 256, (ctx) => {
    const palette = ['#b75476', '#df799c', '#ffa2b9', '#ffc5d4', '#ffdfeb', '#fff3f3']
    for (let variant = 0; variant < 4; variant++) {
      ctx.save()
      ctx.translate(128 + variant * 256, 125)
      ctx.beginPath()
      ctx.rect(-126, -123, 252, 252)
      ctx.clip()
      for (let i = 0; i < 42; i++) {
        const angle = random() * 2 * Math.PI
        const radius = (i < 28 ? 98 : 66) * Math.sqrt(random())
        const x = Math.cos(angle) * radius
        const y = Math.sin(angle) * radius * 0.86 - (i > 26 ? 13 : 0)
        const light = 2.17 - y * 0.015 + random() * 1.45
        const width = 14 + random() * 23
        ctx.fillStyle = '#95345680'
        ctx.beginPath()
        ctx.ellipse(x, y, width * 0.55, width * 0.51, angle, 0, Math.PI * 2)
        ctx.fill()
        for (let j = 0; j < 59; j++) {
          const a = random() * Math.PI * 2
          const r = width * Math.sqrt(random())
          const u = x + Math.sin(a) * r,
            v = y + Math.cos(a) * r
          const size = (2 + 4 * random()) * (1.31 - (0.52 * r) / width)
          const shade = Math.floor(light + (y - v) * 0.048 + 2.21 * random() - 0.95)
          ctx.fillStyle = palette[Math.max(0, Math.min(5, shade))]
          ctx.beginPath()
          // Resolve small five-lobed flowers at the tips of the spray.
          if (j % 4 === 0) {
            for (let k = 0; k < 5; k++) {
              const theta = a + k * Math.PI * 0.4
              const px = u + Math.cos(theta) * size * 0.65
              const py = v + Math.sin(theta) * size * 0.65
              ctx.moveTo(px + size * 0.54, py)
              ctx.arc(px, py, size * 0.54, 0, Math.PI * 2)
            }
          } else ctx.ellipse(u, v, size, size * 0.71, a, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.restore()
    }
  })
}

export function blossoms(time) {
  return new T.ShaderMaterial({
    uniforms: { uMap: { value: blossomAtlas() }, uSun: { value: sun }, uTime: time },
    side: T.DoubleSide,
    vertexShader: `
      attribute vec3 spread;
      uniform vec3 uSun;
      uniform float uTime;
      varying vec2 st;
      varying vec3 mist;
      varying vec3 tint;
      ${haze}
      void main(){
        st=uv;
        vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
        float scale=length(instanceMatrix[0].xyz);
        vec3 ray=p-cameraPosition;
        float d=length(ray);
        vec3 view=ray/d;
        float warm=pow(max(0.,dot(view,uSun)),5.);
        float above=(uv.y-.5)*.22;
        float clear=exp(-max(0.,d-9.)*.0054);
        vec3 face=normalize(vec3(position.x,position.y-6.5,position.z));
        float rim=dot(mat3(instanceMatrix)*face,uSun);
        tint=mix(vec3(.71,.525,.71),vec3(1.1,1.04,1.03),clamp(spread.z+above+rim*.16,0.,1.));
        tint+=vec3(.131,.118,.074)*warm;
        tint*=clear;
        mist=scatterColor(view,uSun)*(1.-clear);
        vec4 eye=viewMatrix*vec4(p,1.);
        eye.xy+=spread.xy*scale;
        eye.x+=.048*sin(p.z*1.28+p.y*.68+uTime*1.25);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec2 st;
      varying vec3 mist,tint;
      uniform sampler2D uMap;
      void main(){
        vec4 sampleColor=texture2D(uMap,st);
        if(sampleColor.a<.355) discard;
        vec3 col=sRGBTransferOETF(sampleColor).rgb*tint+mist;
        ${outputGLSL}
      }`,
  })
}

// Irregular vertical furrows and short horizontal marks in the cherry bark.
// Project in tree space so a branch and its parent share a continuous grain.
export function barkMaterial(noise) {
  return new T.ShaderMaterial({
    uniforms: { uNoise: { value: noise }, uSun: { value: sun } },
    vertexColors: true,
    side: T.DoubleSide,
    vertexShader: `
      varying vec3 tint,mist;
      varying vec3 local;
      uniform vec3 uSun;
      ${haze}
      void main(){
        local=position;
        vec3 p=(instanceMatrix*vec4(position,1.)).xyz;
        vec3 ray=p-cameraPosition;
        vec3 view=normalize(ray);
        vec3 n=normalize(mat3(instanceMatrix)*normal);
        float light=clamp(dot(n,uSun)*.77+.15,0.,1.);
        float rim=pow(1.-abs(dot(n,view)),3.);
        float clear=exp(-length(ray)*.0054);
        vec3 warm=vec3(.44,.31,.18)*light*(.55+.88*rim);
        tint=(sqrt(color)*vec3(.87,.98,1.14)+warm+.085*rim)*clear;
        mist=scatterColor(view,uSun)*(1.-clear);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 tint,mist;
      varying vec3 local;
      uniform sampler2D uNoise;
      void main(){
        vec2 p=vec2(local.x-.67*local.z,local.y+.24*local.x+.16*local.z);
        vec4 grooves=texture2D(uNoise,p*vec2(.58,.113));
        vec4 grain=texture2D(uNoise,p*vec2(.133,.626)+grooves.ra*.012);
        float marks=smoothstep(.685,.825,.47*grain.g+.53*grain.a);
        float cracks=smoothstep(.59,.81,grooves.r+.35*(grooves.g-.5));
        vec3 col=tint*(.89+.26*grain.r+.3*(grooves.a-.5)-.39*cracks+.52*marks)+mist;
        ${outputGLSL}
      }`,
  })
}

// Grow crooked trunks and forked boughs as tapered rings. The foliage
// primitives are fixed to the tips in 3D, so the canopy has parallax.
export function cherry(seed) {
  const random = rng(seed)
  const bark = [],
    faces = [],
    twigs = [],
    colors = []
  const centers = [],
    spread = [],
    uv = [],
    indices = [],
    wisps = []
  function limb(points, radii, sides = 6, triangles = faces) {
    const across = vec(1, 0, 0)
    for (let i = 0; i < points.length; i++) {
      const p = points[i]
      const dir = vec()
        .subVectors(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)])
        .normalize()
      const normal = vec().crossVectors(dir, across).normalize()
      across.crossVectors(normal, dir).normalize()
      for (let j = 0; j < sides; j++) {
        const angle = (j * Math.PI * 2) / sides
        const radius = radii[i] * (0.85 + random() * 0.29)
        const q = p
          .clone()
          .addScaledVector(normal, Math.sin(angle) * radius)
          .addScaledVector(across, Math.cos(angle) * radius)
        const k = bark.length / 3
        bark.push(q.x, q.y, q.z)
        const grain = 0.56 + random() * 0.81
        colors.push(0.096 * grain, 0.042 * grain, 0.045 * grain)
        if (!i) continue
        const next = j + 1 === sides ? k + 1 - sides : k + 1
        triangles.push(k - sides, next - sides, k, next - sides, next, k)
      }
    }
  }
  function spray(p, width, height, triangles = indices) {
    const first = centers.length / 3
    const u0 = Math.floor(random() * 4) / 4
    const shade = 0.4 + (p.y - 6) * 0.117 + random() * 0.36
    const flip = random() > 0.5 ? 1 : -1
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      centers.push(p.x, p.y, p.z)
      spread.push((u - 0.5) * width * flip, (v - 0.5) * height, shade)
      uv.push(u0 + 0.25 * u, v)
    }
    triangles.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }

  const knee = vec(random() * 0.48 - 0.24, 3.4, random() * 0.44 - 0.22)
  const fork = vec(0.4, 4.48, -0.31)
  const crown = vec(0.04, 5.71, 0.23)
  limb(
    [vec(0, -0.68), vec(-0.12, 1.27, 0.09), knee, fork, crown, vec(0.64, 7.62, 0.11)],
    [0.59, 0.436, 0.37, 0.31, 0.19, 0.052],
    10
  )
  const phase = random() * 6.28
  for (let i = 0; i < 10; i++) {
    const angle = phase + i * 2.396 + random() * 0.4
    const base = i < 2 ? knee : i < 6 ? fork : crown
    const reach = (i < 6 ? 4.45 : 2.77) * (0.78 + 0.43 * random())
    const rise = (i < 2 ? 3.12 : 2.42) + 1.54 * random()
    const toward = (a, d, h) => vec(Math.cos(a) * d, h, Math.sin(a) * d)
    const a = base.clone().add(toward(angle + 0.22, reach * 0.34, rise * 0.43))
    const b = base.clone().add(toward(angle - 0.11, reach * 0.74, rise * 0.61))
    const c = base.clone().add(toward(angle, reach, rise))
    limb([base, a, b, c], [i < 6 ? 0.184 : 0.128, 0.113, 0.058, 0.009])
    for (let j = 0; j < 4; j++) {
      const root = [a, b, b, c][j]
      const side = j % 2 ? 1 : -1
      const az = angle + side * (0.58 + random() * 0.93)
      const elbow = root.clone().add(toward(az, 0.39 + random() * 0.64, random() * 0.81 + 0.42))
      const tip = elbow.clone().add(toward(az + 0.28, random() * 0.68 + 0.3, random() * 0.52 + 0.18))
      limb([root, elbow, tip], [0.068, 0.032, 0.008], 4, twigs)
      const tuft = 1.65 + random() * 1.3
      spray(tip, tuft, tuft * (0.67 + random() * 0.41))
      spray(elbow, tuft * 0.94, tuft * 0.74)
      spray(tip.clone().add(toward(az + 1.1, 1.02, random() - 0.77)), tuft * 0.58, tuft * 0.57, wisps)
    }
  }
  const flowers = new T.BufferGeometry()
  flowers.setAttribute('position', new T.Float32BufferAttribute(centers, 3))
  flowers.setAttribute('spread', new T.Float32BufferAttribute(spread, 3))
  flowers.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  // Keep fine branches and the smallest sprays at the end of each buffer
  // so Performance can skip them without rebuilding the trees.
  flowers.setIndex(indices.concat(wisps))
  const trunk = geometry(bark, faces.concat(twigs), null, colors)
  function detail(_s, quality) {
    trunk.setDrawRange(0, quality === 'low' ? faces.length : Infinity)
    flowers.setDrawRange(0, quality === 'low' ? indices.length : Infinity)
  }
  return { trunk, flowers, detail }
}
