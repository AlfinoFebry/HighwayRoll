import * as T from 'three'
import { geometry, vec, sun, add, outputGLSL } from './math.js'
import { rng, sunset, sakura } from '../course.js'
import { skyLookup, skyMap, haze } from './lighting.js'
import { shore, bay } from './bay.js'

const skyGLSL = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uSun;
uniform float uTime;
varying vec3 ray;
${skyLookup}
void main(){
  vec3 v=normalize(ray);
  float d=length(v-uSun);
  vec2 st=skyUV(v);
  st.x+=sin(uTime*.009)*.0028;
  vec4 sampled=texture2D(uSky,st);
  float trans=.25+.75*sampled.a;
  vec3 col=sampled.rgb*1.32;
  col+=vec3(.114,.096,.041)*exp(-d*6.54);
  col+=vec3(.414,.336,.217)*exp(-d*21.)*trans;
  col+=vec3(.58,.475,.319)*exp(-d*58.)*trans;
  col+=vec3(.98,.89,.75)*(1.-smoothstep(.0175,.0189,d))*trans;
  col+=vec3(.014)*(texture2D(uNoise,gl_FragCoord.xy/512.).g-.5);
  col-=vec3(0.,.014,.009)*smoothstep(.47,1.,col.r);
  ${outputGLSL}
}
`
export function sky(scene, noise, time, course = sunset) {
  const dome = add(
    scene,
    new T.SphereGeometry(9000, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      depthTest: true,
      uniforms: { uSky: skyMap, uTime: time, uSun: { value: sun }, uNoise: { value: noise } },
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w;
      }
    `,
      fragmentShader: skyGLSL,
    })
  )
  // Render the cloud field last so opaque scenery rejects covered pixels.
  dome.renderOrder = 1000
  dome.frustumCulled = false

  const coast = bay(scene, course === sakura)
  const water = add(
    scene,
    new T.PlaneGeometry(16000, 16000),
    new T.ShaderMaterial({
      uniforms: { uSun: { value: sun }, uTime: time, uNoise: { value: noise }, uCoast: { value: coast } },
      vertexShader: `
      varying vec3 vPos;
      void main(){
        vPos=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.);
      }
    `,
      fragmentShader: `
      varying vec3 vPos;
      uniform sampler2D uNoise;
      uniform vec3 uSun;
      uniform float uTime;
      uniform sampler2D uCoast;
      ${haze}
      vec4 coast(float s){
        return texture2D(uCoast,vec2(.25+(s+2.)/8192.,.5));
      }
      void main(){
        vec3 path=vPos-cameraPosition;
        float distanceToSea=length(path);
        vec3 ray=path/distanceToSea;
        vec2 wind=mat2(.857,-.515,.515,.857)*vPos.xz;
        vec2 drift=vec2(uTime*.0006,-uTime*.0018);
        vec4 broad=texture2D(uNoise,wind*vec2(.00071,.0018)+drift);
        vec4 swells=texture2D(uNoise,wind*vec2(.0031,.011)+broad.ra*.065+drift);
        vec4 ripple=texture2D(uNoise,wind*vec2(.013,.057)+swells.ra*.036-drift*2.);
        vec2 wave=vec2(dot(swells.ra,vec2(.65,.35)),ripple.r)-.5;
        float surface=.74*wave.y+.53*wave.x+.31*(broad.r-.5);
        float glint=length(normalize(ray.xz)-normalize(uSun.xz));
        float horizon=exp(3.15*ray.y);
        vec3 col=mix(vec3(.118,.234,.301),vec3(.573,.62,.728),horizon);
        col+=vec3(.31,.129,.056)*exp(-glint*2.7);
        // Intersect a reflected ray with the shore in two cheap lookups.
        // Ripples scatter the city reflections more than the distant ridge.
        float crossBay=max(.23,ray.x);
        vec4 region=coast(-vPos.z-(1220.-vPos.x)*ray.z/crossBay);
        float along=max(0.,800.+region.r*840.-vPos.x)/crossBay;
        vec4 land=coast(-vPos.z-along*(ray.z+wave.x*.083));
        float distanceToBank=800.+840.*land.r-vPos.x;
        float bank=smoothstep(.12,.58,ray.x)*smoothstep(-24.,15.,distanceToBank);
        float height=max(0.,-ray.y+.14*surface)*max(0.,distanceToBank)/crossBay;
        float reflected=1.-smoothstep(-31.,82.,height-land.g*272.);
        col=mix(col,vec3(.282,.288,.392),.37*reflected*bank);
        col+=surface*(.16+.245*horizon)+.084*(ripple.a-.5);
        float lamp=bank*land.b*(1.-smoothstep(0.,65.,height-land.a*99.));
        col+=vec3(.72,.364,.149)*lamp*(.094+smoothstep(.071,.31,surface));
        float glare=exp(-glint*9.2)*(.35+.75*horizon);
        col+=vec3(1.,.545,.247)*glare*(.69+surface);
        col+=vec3(1.,.935,.738)*exp(-glint*33.)*smoothstep(-.18,.243,surface)*1.32;
        vec3 fog=scatterColor(ray,uSun);
        col=mix(col,fog,1.-exp(-.00053*distanceToSea));
        ${outputGLSL}
      }
    `,
    }),
    0,
    -300,
    -1500
  )
  water.rotation.x = -Math.PI / 2
  water.renderOrder = 95
  water.layers.set(1)
  mountains(scene, noise, course)
  if (course === sakura) volcano(scene, noise)
  return dome
}

// A broad, truncated cone above the lake. Radial fluting carries the snow
// farther down the gullies than the wind-scoured intervening ridges.
function volcano(scene, noise) {
  const verts = [],
    indices = [],
    uv = []
  const slices = 224,
    rings = 28
  for (let i = 0; i <= slices; i++) {
    const a = (i / slices) * 2 * Math.PI
    for (let j = 0; j <= rings; j++) {
      const t = j / rings
      const az = a + 0.016 * Math.cos(a * 7 + 14 * t)
      const ridge = Math.sin(az * 57) + 0.74 * Math.cos(az * 21) + 0.42 * Math.sin(az * 103)
      const radius = 128 + t * 2800 + ridge * (6 + 31 * t)
      const y = 905 - 1280 * (1 - (1 - t) ** 1.68) + ridge * (4 + 11 * t) + 5 * Math.sin(16 * az)
      verts.push(698 + radius * Math.sin(a), y, -7030 + radius * Math.cos(a))
      uv.push(t, ridge)
      const v = verts.length / 3 - 1
      if (i && j) indices.push(v - rings - 2, v - 1, v, v, v - rings - 1, v - rings - 2)
    }
  }
  const material = new T.ShaderMaterial({
    uniforms: { uNoise: { value: noise } },
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 slope;
      varying vec3 p;
      void main(){
        slope=uv;
        p=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D uNoise;
      varying vec2 slope;
      varying vec3 p;
      void main(){
        vec2 q=vec2(atan(p.x-698.,p.z+7030.)*3.4,slope.x*.91);
        vec3 grain=texture2D(uNoise,q*.52).rgb;
        float relief=grain.r*.7+grain.g*.27+slope.y*.13;
        float sunlit=smoothstep(.21,.84,relief+clamp((p.x-698.)*.00041,-.21,.21));
        float ice=1.-smoothstep(.128,.156,slope.x+.128*(relief-.57));
        vec3 rock=mix(vec3(.265,.30,.48),vec3(.604,.528,.649),sunlit);
        vec3 snow=mix(vec3(.701,.729,.901),vec3(1.,.935,.898),sunlit);
        vec3 col=mix(rock,snow,ice);
        float mist=smoothstep(.05,.75,slope.x+.14*(grain.r-.5));
        col=mix(col,vec3(.94,.802,.799),.12+.65*mist);
        ${outputGLSL}
      }`,
  })
  add(scene, geometry(verts, indices, uv), material).layers.set(1)
}

// Receding layers of broken granite ridges. Each contour has smaller fractal
// spurs so the silhouette remains legible in the golden haze.
function mountains(scene, noise, { road, length }) {
  const rand = rng(732)
  const mat = new T.ShaderMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    uniforms: { uSun: { value: sun }, uNoise: { value: noise } },
    vertexShader: `
      varying vec3 base;
      varying vec3 vPos;
      varying vec3 N;
      void main(){
        N=normal;
        base=color;
        vPos=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 base;
      varying vec3 vPos;
      varying vec3 N;
      uniform vec3 uSun;
      uniform sampler2D uNoise;
      ${haze}
      void main(){
        vec3 ray=vPos-cameraPosition;
        float d=length(ray);
        vec3 view=normalize(ray);
        float h=length(view-uSun);
        vec3 slope=normalize(N);
        if(slope.y<0.)slope=-slope;
        vec2 ground=vec2(vPos.z-.653*vPos.x,vPos.y+.44*vPos.x+.207*vPos.z);
        vec4 relief=textureLod(uNoise,ground*.0013,.12);
        vec2 fissure=ground*vec2(.00467,.00292)+.128*relief.ra;
        vec4 ridged=textureLod(uNoise,fissure,.63);
        vec4 forest=textureLod(uNoise,ground*.016,.78);
        float trees=smoothstep(.18,.79,slope.y+.45*(relief.r-.5)+.27*(forest.b-.5));
        vec3 mineral=mix(vec3(.241,.204,.203),vec3(.46,.386,.322),ridged.r);
        vec3 pine=vec3(.125,.168,.153)+.23*(forest.r-.5)+.235*(forest.g-.5)+.171*(relief.a-.5);
        float outcrop=smoothstep(.51,.78,relief.a*.43+ridged.r*.51+forest.r*.29);
        vec3 surface=mix(mineral,pine,trees*(1.-.92*outcrop))*base;
        float light=max(0.,dot(slope,uSun)*.76+.68*(ridged.a-.5)+.87*(relief.r-.5));
        light*=.58+.49*forest.r;
        float ridge=smoothstep(.277,.635,ridged.a+.177*(relief.r-.5));
        vec3 rock=surface*(vec3(.512,.661,.851)+vec3(1.38,.84,.395)*light)*(.75+.35*ridge);
        // Valleys collect cool sea mist. Upper spurs stay distinct, with
        // only the sun-facing ridge catching a copper edge.
        float mist=1.-smoothstep(-318.,-26.,vPos.y+relief.r*56.);
        float fog=1.-exp(-d*(.00039+mist*.000317));
        vec3 col=mix(rock,scatterColor(view,uSun),fog);
        col+=vec3(.398,.199,.064)*exp(-h*5.7)*smoothstep(0.,1560.,d);
        col+=vec3(.057,.055,.061)*mist*mist;
        ${outputGLSL}
      }`,
  })

  // A periodic profile keeps both ends of each ring coincident. Heights
  // vary with depth while radius stays monotone to prevent folded faces.
  for (let layer = 0; layer < 3; layer++) {
    const radius = 2880 + 1540 * layer
    const ph = rand() * 100
    const crest = (a, t) => {
      const u = a + 0.028 * t * Math.sin(a * 17 + ph)
      return (
        94 * Math.sin(6 * u + ph) +
        38 * Math.cos(15 * u - ph) +
        19 * Math.sin(34 * u + ph) -
        14 * Math.abs(Math.sin(72 * u + ph + t)) +
        7 * Math.sin(126 * a + 0.7 * t) +
        4 * Math.sin(327 * a + ph) +
        2 * Math.cos(509 * a)
      )
    }
    const sectors = 12,
      n = 160,
      m = layer === 0 ? 8 : 4
    for (let sector = 0; sector < sectors; sector++) {
      const verts = [],
        indices = [],
        colors = []
      for (let i = 0; i <= n; i++) {
        const a = ((sector + i / n) * Math.PI * 2) / sectors
        for (let j = 0; j <= m; j++) {
          const t = j / m
          const ripple = crest(a, t)
          const r = radius - t * (626 + 102 * layer)
          const peak = -96 + 148 * layer + ripple * (1 + layer * 0.127)
          const y =
            peak - (peak + 323) * Math.pow(t, 1.04) + Math.sin(t * Math.PI) * 43 * Math.sin(a * 27 + 3.85 * t)
          verts.push(40 + Math.sin(a) * r, y, -1420 - Math.cos(a) * r)
          const shade = 0.936 + 0.0009 * ripple - 0.084 * t
          colors.push(shade, shade, shade)
          const v = i * (m + 1) + j
          if (i && j) indices.push(v - m - 2, v, v - 1, v, v - m - 2, v - m - 1)
        }
      }
      add(scene, geometry(verts, indices, null, colors), mat).layers.set(1)
    }
  }
  // Lower foothills across the water with perpendicular erosion gullies.
  for (let b = 0; b < 7; b++) {
    const verts = [],
      indices = [],
      colors = []
    const rows = 25
    for (let i = 0; i <= 160; i++) {
      const s = (i + 160 * b) * 6.5 - 1710
      for (let j = 0; j < rows; j++) {
        const t = j / 16
        const { x, y } = shore(s, t)
        verts.push(x, y, -s)
        colors.push(0.94, 0.969, 1)
        const v = i * rows + j
        if (i && j) indices.push(v - rows - 1, v - rows, v, v, v - 1, v - rows - 1)
      }
    }
    add(scene, geometry(verts, indices, null, colors), mat).layers.set(1)
  }
  // Lower headlands follow the road far below the rail.
  const verts = [],
    colors = [],
    indices = []
  for (let i = 0; i <= (length + 480) / 8; i++) {
    const s = i * 8 - 130,
      p = road(s)
    const edge = 300 + 145 * Math.sin(s * 0.006) + 90 * Math.cos(s * 0.012) + 34 * Math.sin(s * 0.029)
    for (let j = 0; j <= 15; j++) {
      const t = j / 15
      const h = Math.max(
        -340,
        p.y - (75 + 42 * Math.sin(s * 0.008)) * (0.6 + t) + (0.4 + Math.cos(s * 0.025)) * (1 - t) * 15
      )
      // The first row is directly below the lanes. Roughness must never
      // lift the hillside through the asphalt on the shallow final descent.
      const y = Math.min(p.y - 20, h - (h + 316) * Math.pow(t, 3) + rand() * 5)
      verts.push(p.x + edge * t - 8 + rand() * 3, y, p.z)
      const shade = 0.042 * rand()
      colors.push(0.86 + shade, 0.912 + shade, 0.964 + shade)
      const v = i * 16 + j
      if (j && i) indices.push(v - 17, v - 16, v, v, v - 1, v - 17)
    }
  }
  add(scene, geometry(verts, indices, null, colors), mat).layers.set(1)
}

export function birds(scene) {
  const rand = rng(333)
  const birds = []
  const geo = geometry(
    [
      -1, 0, 0, -0.52, 0.16, 0, 0, -0.06, 0, 0.53, 0.2, 0, 1, 0.08, 0, -0.48, 0.06, 0.24, 0, -0.16, 0.23,
      0.48, 0.1, 0.24,
    ],
    [0, 1, 5, 5, 1, 2, 5, 2, 6, 2, 3, 7, 7, 6, 2, 3, 4, 7]
  )
  const mat = new T.MeshBasicMaterial({ color: 0x5e4140, side: T.DoubleSide, fog: false })
  const flock = new T.InstancedMesh(geo, mat, 11)
  flock.layers.set(1)
  scene.add(flock)
  for (let i = 0; i < flock.count; i++) {
    const bird = new T.Object3D()
    birds.push(bird)
    bird.position.set((rand() - 0.5) * 36, rand() * 8, rand() * 12)
    bird.scale.setScalar(0.52 + rand() * 0.64)
    bird.rotation.z = rand() - 0.5
  }
  return (pos, t) => {
    flock.position.copy(pos).add(vec(12 + Math.sin(0.095 * t) * 27, 21 + Math.cos(0.12 * t) * 3, -138))
    birds.forEach((b, i) => {
      b.rotation.x = 0.3 * Math.sin(t * 2.9 + i)
      b.updateMatrix()
      flock.setMatrixAt(i, b.matrix)
    })
    flock.instanceMatrix.needsUpdate = true
  }
}
