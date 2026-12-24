import * as T from 'three'
import { road, clamp } from '../course.js'
import { sun, vec } from './math.js'

// Keep the two light filters small. A single full-resolution pass combines
// their output with local occlusion, camera velocity and the colour grade.
const prefilter = /* glsl */ `
  varying vec2 st;
  uniform vec2 pixel;
  uniform sampler2D original;
  vec3 bright(vec2 uv){
    vec3 color=texture2D(original,uv).rgb;
    float high=max(max(color.r,color.g),color.b);
    float lum=dot(color,vec3(.26,.65,.09));
    return color*smoothstep(.38,.99,high*.24+lum*.76);
  }
  void main(){
    vec2 d=pixel*1.1;
    vec3 glow=bright(st+d)+bright(st-d)+bright(st+vec2(d.x,-d.y))+bright(st+vec2(-d.x,d.y));
    gl_FragColor=vec4(glow*.25,1.);
  }
`
const glow = /* glsl */ `
  varying vec2 st;
  uniform vec2 pixel;
  uniform vec3 light;
  uniform sampler2D highlights;
  void main(){
    vec2 d=pixel*10.;
    vec3 spread=texture2D(highlights,st).rgb;
    for(int i=0;i<8;i++){
      float a=6.2831853*(float(i)+.3)/8.;
      spread+=texture2D(highlights,st+d*vec2(cos(a),sin(a))).rgb;
    }
    spread/=9.;
    vec2 dir=light.xy-st;
    float atten=max(0.,1.-length(dir)*1.67)*light.z;
    if(atten>.002){
      vec3 air=vec3(0.);
      for(int i=1;i<=13;i++){
        vec2 uv=st+dir*(float(i)*.047);
        vec3 c=texture2D(highlights,uv).rgb;
        air+=c*c;
      }
      spread+=air*(.057*atten);
    }
    gl_FragColor=vec4(spread,1.);
  }
`
const finish = /* glsl */ `
  varying vec2 st;
  uniform vec2 pixel;
  uniform vec2 subject;
  uniform vec3 light;
  uniform float shutter;
  uniform float full;
  uniform sampler2D original;
  uniform sampler2D depth;
  uniform sampler2D highlights;
  uniform sampler2D glow;
  uniform mat4 reprojection;
  float metres(float d){
    return .065/(1.-d*.99999435);
  }
  float horizon(vec2 offset,float z){
    float a=z-metres(texture2D(depth,st+offset).r);
    float b=z-metres(texture2D(depth,st-offset).r);
    float aa=smoothstep(.016,.085,a)*(1.-smoothstep(.13,.44,a));
    float bb=smoothstep(.016,.085,b)*(1.-smoothstep(.13,.44,b));
    // A continuous sloping plane is not a contact edge.
    return (aa+bb)*smoothstep(.009,.088,abs(a+b));
  }
  void main(){
    float depthValue=texture2D(depth,st).r;
    float z=metres(depthValue);
    vec3 image=texture2D(original,st).rgb;
    vec2 relative=st-subject;
    relative.x*=pixel.y/pixel.x;
    float central=length(relative*vec2(1.,.65));
    if(full>.5 && z<9. && central<.48){
      vec2 stepUV=pixel*clamp(.044/(pixel.y*z),1.8,13.);
      float ao=horizon(vec2(stepUV.x,0.),z)+horizon(vec2(0.,stepUV.y),z)
        +horizon(stepUV*.48,z)+horizon(vec2(stepUV.x,-stepUV.y)*.48,z);
      image*=1.-min(.49,ao*.099)*(1.-smoothstep(.31,.48,central));
    }
    if(shutter>0. && central>.121 && z<170.){
      vec4 prev=reprojection*vec4(vec3(st,depthValue)*2.-1.,1.);
      vec2 velocity=(prev.xy/prev.w*.5+.5-st)*shutter;
      float speed=length(velocity);
      velocity*=min(1.,.021/(speed+.00001))*smoothstep(.121,.338,central);
      if(speed>pixel.x){
        // A short, centred shutter keeps signs readable. Reject samples
        // across large depth changes, especially around the skater.
        float weight=1.;
        for(int i=-3;i<=3;i++){
          if(i==0)continue;
          vec2 uv=st+float(i)*velocity/6.;
          float dz=abs(metres(texture2D(depth,uv).r)-z);
          float w=1.-smoothstep(.19,.74,dz/z);
          image+=texture2D(original,uv).rgb*w;
          weight+=w;
        }
        image/=weight;
      }
    }
    if(full>.5){
    vec3 local=texture2D(highlights,st).rgb;
    vec2 d=pixel*8.5;
    vec3 fog=texture2D(glow,st+d).rgb+texture2D(glow,st-d).rgb
      +texture2D(glow,st+vec2(d.x,-d.y)).rgb+texture2D(glow,st+vec2(-d.x,d.y)).rgb;
    image+=(fog*.043+local*.038)*(1.-.7*image);
    }

    // Gentle highlight shoulder, cool black point and a warm midtone.
    vec2 frame=st-.5;
    image*=1.064-.469*dot(frame,frame);
    image=image*(1.090+.641*image)/(1.+.74*image);
    vec3 col=sRGBTransferOETF(vec4(image,1.)).rgb;
    vec3 contrast=col*(col*(3.-2.*col));
    col=mix(col,contrast,.164);
    col+=vec3(.011,.021,.043)*(1.-col)*(1.-col);
    col*=vec3(1.01,.993,.982);
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    col+=(grain-.5)*.012;
    gl_FragColor=vec4(col,1.);
  }
`

function pass(uniforms, fragmentShader) {
  const plane = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    })
  )
  plane.frustumCulled = false
  return plane
}

export function lens(renderer) {
  const color = new T.WebGLRenderTarget(1, 1, { depthTexture: new T.DepthTexture(1, 1), samples: 2 })
  color.texture.colorSpace = T.SRGBColorSpace
  const highlights = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const glowField = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const last = new T.Matrix4(),
    inv = new T.Matrix4()
  const beacon = vec(),
    eye = vec()
  const uniforms = {
    original: { value: color.texture },
    depth: { value: color.depthTexture },
    highlights: { value: highlights.texture },
    glow: { value: glowField.texture },
    pixel: { value: new T.Vector2() },
    subject: { value: new T.Vector2() },
    light: { value: beacon },
    reprojection: { value: new T.Matrix4() },
    shutter: { value: 0 },
    full: { value: 1 },
  }
  const extract = pass(uniforms, prefilter),
    scatter = pass(uniforms, glow),
    grade = pass(uniforms, finish)
  const screen = new T.Camera()
  let ready = false,
    enabled = true,
    lastS = 0
  function resize(w, h, quality) {
    ready = false
    enabled = quality !== 'low'
    // Keep one output colour space at every setting. Jumping between
    // onscreen and offscreen materials otherwise recompiles the whole scene.
    uniforms.full.value = enabled ? 1 : 0
    const samples = quality === 'high' ? 2 : 0
    if (color.samples !== samples) {
      color.dispose()
      color.samples = samples
    }
    color.setSize(w, h)
    highlights.setSize(enabled ? Math.ceil(w / 4) : 1, enabled ? Math.ceil(h / 4) : 1)
    glowField.setSize(enabled ? Math.ceil(w / 8) : 1, enabled ? Math.ceil(h / 8) : 1)
    uniforms.pixel.value.set(1 / w, 1 / h)
  }
  function draw(scene, camera, r, dt, moving) {
    inv.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
    uniforms.reprojection.value.multiplyMatrices(last, inv)
    last.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const valid = enabled && ready && moving && dt > 0 && dt < 0.15 && Math.abs(r.s - lastS) < 8
    uniforms.shutter.value = valid ? Math.min(0.92, 0.0078 / dt) * clamp((r.speed - 13) / 22, 0, 1) : 0
    lastS = r.s
    ready = moving
    eye.copy(road(r.s, r.x, r.height + r.ramp + 0.71)).project(camera)
    uniforms.subject.value.set(0.5 + 0.5 * eye.x, 0.5 + 0.5 * eye.y)
    beacon.copy(sun).transformDirection(camera.matrixWorldInverse)
    if (beacon.z < -0.1) {
      beacon.applyMatrix4(camera.projectionMatrix)
      beacon.set(beacon.x * 0.5 + 0.5, beacon.y * 0.5 + 0.5, clamp((1.09 - Math.abs(beacon.x)) * 6, 0, 1))
    } else beacon.set(0, 0, 0)
    renderer.setRenderTarget(color)
    renderer.render(scene, camera)
    if (enabled) {
      renderer.setRenderTarget(highlights)
      renderer.render(extract, screen)
      renderer.setRenderTarget(glowField)
      renderer.render(scatter, screen)
    }
    renderer.setRenderTarget(null)
    renderer.render(grade, screen)
  }
  return { resize, draw }
}
