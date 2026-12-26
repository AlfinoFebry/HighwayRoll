import * as T from 'three'
import { foliage, farForest } from './forest.js'
import { haze } from './lighting.js'
import { cliff } from './exposure.js'
import { verge } from './verge.js'
import { rng } from '../course.js'
import { geometry, add, sun, canvasTexture, outputGLSL } from './math.js'

// The road cut is a continuous irregular mesh, with a world-space mineral
// shader so changing mesh density does not stretch the strata.
function rockMaterial(noise, stone) {
  return new T.ShaderMaterial({
    uniforms: { uStone: { value: stone }, uNoise: { value: noise }, uSun: { value: sun } },
    side: T.DoubleSide,
    vertexColors: true,
    vertexShader: `
      varying vec3 vPos; varying vec3 vNormal; varying vec3 vColor;
      void main(){
        #ifdef USE_INSTANCING
          vPos=(instanceMatrix*vec4(position,1.)).xyz;
          mat3 axes=mat3(instanceMatrix);
          vNormal=normalize(axes*(normal/vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]))));
          vColor=color*instanceColor;
        #else
          vPos=position;
          vNormal=normal;
          vColor=color;
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
      }`,
    fragmentShader: `
      varying vec3 vPos; varying vec3 vNormal; varying vec3 vColor;
      uniform sampler2D uNoise;
      uniform sampler2D uStone;
      uniform vec3 uSun;
      ${haze}
      void main(){
        vec3 v=vPos-cameraPosition;
        float d=length(v);
        v/=d;
        vec3 flatN=normalize(cross(dFdx(vPos),dFdy(vPos)));
        vec3 face=normalize(mix(flatN,normalize(vNormal),.81));
        if(dot(face,v)>.0) face=-face;
        // Tri-planar projection on the retaining cut and the scree below it.
        vec3 weights=pow(abs(face),vec3(3.));
        weights/=max(.001,dot(weights,vec3(1.)));
        vec3 q=vPos*vec3(.125,.217,.125);
        q.y+=q.x*.267-q.z*.237;
        vec4 east=texture2D(uStone,q.zy);
        vec4 top=texture2D(uStone,q.xz);
        vec4 south=texture2D(uStone,q.xy);
        vec4 rock=east*weights.x+top*weights.y+south*weights.z;
        vec3 micro=vec3(0.,east.g-.5,east.r-.5)*weights.x+
                   vec3(top.r-.5,0.,top.g-.5)*weights.y+
                   vec3(south.r-.5,south.g-.5,0.)*weights.z;
        vec2 p=vec2(q.x*.724+q.z,q.y);
        vec4 grit=texture2D(uStone,p*3.52);
        vec4 mass=texture2D(uNoise,p*vec2(.18,.22));
        vec4 shards=texture2D(uNoise,p*vec2(1.83,4.13));
        float ao=.52+.39*rock.a+.09*grit.a;
        vec3 n=normalize(face+micro*.92+vec3(grit.r-.5,grit.g-.5,0.)*.24);
        float light=max(0.,dot(n,uSun));
        float sediment=(.51*rock.b+.25*grit.b+.24*mass.a);
        float iron=smoothstep(.28,.813,mass.r+grit.a*.14);
        vec3 mineral=mix(vec3(.348,.365,.388),vec3(.537,.429,.337),iron);
        mineral*=.28+1.24*sediment+.245*(shards.g-.5);
        float moss=smoothstep(.39,.89,face.y+mass.r*.51+grit.g*.29-.29);
        mineral=mix(mineral,vec3(.211,.209,.118)*(.43+rock.b+grit.b*.46),moss);
        vec3 ambient=mix(vec3(.43,.528,.73),vec3(.84,.894,1.),smoothstep(-.31,.88,n.y));
        vec3 col=mineral*vColor*ao*(ambient+light*vec3(1.24,.77,.34));
        vec3 halfV=normalize(uSun-v);
        float shine=pow(max(0.,dot(n,halfV)),27.)*smoothstep(.44,.83,mass.r);
        col+=vec3(.68,.49,.26)*shine*(1.-moss);
        float edge=pow(1.-clamp(dot(n,-v),0.,1.),3.);
        col+=vec3(.026,.034,.05)*edge*rock.a;
        col=mix(col,scatterColor(v,uSun),1.-exp(-max(0.,d-8.)*.00508));
        ${outputGLSL}
      }`,
  })
}

function rockFace(parent, material, start, end, side, road) {
  // Seed per cross section so neighbouring cells share the exact same edge.
  const vert = [],
    ind = [],
    colors = []
  const layers =
    side === -1
      ? [
          [-0.8, -0.25],
          [0.4, -0.04],
          [1.3, 0.24],
          [1.7, 0.84],
          [2.3, 1.7],
          [3.4, 3.6],
          [4.9, 6.4],
          [6.7, 9],
          [10, 10],
          [15, 11.5],
          [22, 10.4],
        ]
      : [
          [-0.8, -0.23],
          [0.3, -0.09],
          [1, -0.5],
          [2, -1.7],
          [3.6, -6.5],
          [6, -14],
          [9, -21],
          [10, -29],
          [13, -34],
          [13.4, -42],
          [16, -54],
          [16.8, -64],
          [20, -72],
          [21, -87],
          [21.6, -103],
          [23, -124],
          [24, -153],
          [24, -203],
          [24, -253],
          [24, -308],
        ]
  // A tighter sampling at the inner shoulder retains the near rock edges.
  // Two metres per cross-section pays for deeper ledges on the sea side.
  for (let s = start; s <= end; s += side < 0 ? 1 : 2) {
    const rand = rng(723 * 31 + Math.imul(s, 327169))
    const variation = cliff(s) / 10
    const roughness = 0.6 * Math.sin(s * 0.91) + 0.54 * Math.sin(s * 0.178) + 0.4 * Math.sin(s * 1.7)
    for (let j = 0; j < layers.length; j++) {
      const [u, h] = layers[j]
      const r = j > 1 ? 1 : 0.03
      const offset = Math.min(1, Math.abs(h) * 0.37)
      const x = side * (6.14 + u + offset * (roughness * 0.77 + rand() * 0.82))
      const y =
        h * (side === -1 && j > 2 ? Math.max(0.35, variation) : 1) +
        ((rand() - 0.5) * 1.45 + roughness * 0.63) * offset
      const p = road(s, x, y)
      // Vary the fall line with depth. On a hairpin a very wide road
      // offset folds back on itself, so the lower shelves run out to sea.
      const deep = Math.max(0, Math.min(1, (-h - 3) / 40))
      const fold =
        Math.cos(0.182 * s + 0.055 * h) +
        0.55 * Math.sin(0.38 * s - 0.16 * h) +
        0.36 * Math.sin(0.91 * s + 0.25 * h)
      p.x += deep * (-h * 0.229 + fold * 2.76)
      p.y += deep * fold * 3.8
      p.z += deep * (1.9 * Math.sin(0.16 * h + 0.067 * s) + 1.1 * roughness)
      vert.push(p.x, p.y, p.z)
      const shade = 0.76 + 0.318 * rand() + 0.094 * roughness * r + deep * (0.063 * fold - 0.23)
      colors.push(shade, shade, shade)
      const v = vert.length / 3 - 1,
        n = layers.length
      if (s !== start && j !== 0) {
        if (side === 1) ind.push(v - n - 1, v - n, v, v, v - 1, v - n - 1)
        else ind.push(v - n - 1, v - 1, v, v, v - n, v - n - 1)
      }
    }
  }
  const surface = add(parent, geometry(vert, ind, null, colors), material)
  surface.renderOrder = -150
  // The seaward slope is below the reflection plane.
  if (side > 0) surface.layers.set(1)
  return surface.geometry.attributes.position
}

function grassTexture() {
  return canvasTexture(512, 256, (ctx) => {
    const rand = rng(938)
    for (let i = 0; i < 920; i++) {
      const x = rand() * 512
      const h = (0.18 + 0.82 * Math.sin((Math.PI * x) / 512)) * rand() * 245
      const lean = (rand() - 0.5) * 111 + 45 * (x / 256 - 1)
      ctx.fillStyle = ['#493426', '#b18a50', '#796031', '#54472a', '#737043', '#deaf69', '#474828'][
        Math.floor(rand() * 7)
      ]
      ctx.beginPath()
      ctx.moveTo(x, 256)
      ctx.quadraticCurveTo(x + lean * 0.43, 224 - h * 0.45, x + lean, 256 - h)
      ctx.lineTo(x + 2.2 + rand() * 1.7, 256)
      ctx.fill()
    }
  })
}

function quads(parent, mat, list, forest = false) {
  const vert = [],
    uv = [],
    indices = [],
    across = [],
    cols = []
  for (const { p, w, h, a, c, u0, u1 } of list) {
    const v = vert.length / 3
    const dx = (Math.cos(a) * w) / 2,
      dz = (Math.sin(a) * w) / 2
    vert.push(
      p.x - dx,
      p.y,
      p.z - dz,
      p.x + dx,
      p.y,
      p.z + dz,
      p.x + dx,
      p.y + h,
      p.z + dz,
      p.x - dx,
      p.y + h,
      p.z - dz
    )
    uv.push(u0, 0, u1, 0, u1, 1, u0, 1)
    if (forest) across.push(-dx, -dz, -w * 0.5, dx, dz, w * 0.5, dx, dz, w * 0.5, -dx, -dz, -w * 0.5)
    indices.push(v, v + 1, v + 2, v, v + 2, v + 3)
    for (let i = 0; i < 4; i++) cols.push(c, c, c)
  }
  if (vert.length) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(vert, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(cols, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    if (forest) g.setAttribute('across', new T.Float32BufferAttribute(across, 3))
    g.setIndex(indices)
    const mesh = add(parent, g, mat)
    if (parent.userData.detail) mesh.layers.set(1)
  }
}

export function landscape(scene, noise, stone, { road, length }, atlas) {
  const rock = rockMaterial(noise, stone)
  const forest = foliage(atlas)
  const grass = foliage(grassTexture(), true)
  const chunks = []
  for (let s = -80; s < length + 240; s += 80) {
    const chunk = new T.Group(),
      detail = new T.Group(),
      far = [],
      tufts = []
    detail.userData.detail = true
    chunk.add(detail)
    scene.add(chunk)
    const ledges = rockFace(chunk, rock, s, s + 80, -1, road)
    rockFace(chunk, rock, s, s + 80, 1, road)
    const rand = rng(8644 + s)
    for (let i = 0; i < 82; i++) {
      const k = s + rand() * 80
      const near = i % 4 === 0
      const right = i % 17 === 0 && k > 112 && Math.cos(k * 0.036) < -0.27
      const x = right ? 9.4 + rand() * 2 : near ? -9.5 - rand() * 6.3 : -16.8 - rand() * 10.2
      // Root trees inside the flanks even on the steepest road cuts.
      const y = right
        ? -7.7 - (x - 9.4) * 3.4
        : near
          ? Math.min(1, (-x - 8) * 0.112) * cliff(k) - 2
          : cliff(k) * 0.87 - 1.5
      const h = right ? 9 + rand() * 9 : near ? 9 + rand() * 10 : 11 + rand() * 17
      const u0 = Math.floor(rand() * 4) / 4
      const card = {
        p: road(k, x, y),
        w: h * (0.41 + rand() * 0.18),
        h,
        a: road(k).heading * 0.45 + rand() * 1.7 - 0.85,
        c: 0.5 + rand() * 0.76,
        u0,
        u1: u0 + 0.25,
      }
      far.push(card)
    }
    for (let i = 0; i < 467; i++) {
      const k = s + rand() * 80,
        side = rand() > 0.52 ? -1 : 1
      const x = side * (6.03 + rand() * 0.92)
      const h = (0.125 + rand() ** 2 * 0.54) * (0.8 + 0.44 * Math.sin(k))
      tufts.push({
        p: road(k, x, side > 0 ? -0.163 : -0.102),
        w: h * 1.72,
        h,
        a: road(k).heading + rand() * 2 - 1,
        c: 0.57 + rand() * 0.65,
        u0: 0,
        u1: 1,
      })
    }
    quads(chunk, forest, far, true)
    quads(detail, grass, tufts)
    chunks.push({ s, chunk, detail, ledges })
  }
  let foreground, farTrees
  return (s, range, ultra) => {
    if (ultra && !foreground) {
      foreground = verge(chunks, rock, noise, road)
      farTrees = farForest(scene, atlas)
    }
    if (farTrees) farTrees.visible = ultra
    if (foreground) foreground(s, ultra)
    for (const c of chunks) {
      c.chunk.visible = c.s > s - 115 && c.s < s + range
      c.detail.visible = c.s < s + (ultra ? 260 : 151)
    }
  }
}
