import * as T from 'three'
import { clamp } from '../course.js'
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
  uniform bool cinema;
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
    if(cinema && atten>.001){
      // March toward the bright opening through the silhouettes of the
      // trees. Integrating the mask here costs 1/36 of a full-screen pass.
      vec3 shafts=vec3(0.);
      float weight=1.;
      float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
      for(int i=0;i<38;i++){
        vec2 uv=st+dir*((float(i)+seed)/38.);
        vec3 c=texture2D(highlights,uv).rgb;
        shafts+=min(c,vec3(1.5))*weight;
        weight*=.969;
      }
      spread+=shafts*vec3(1.,.7,.36)*.056*atten;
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
  uniform vec2 focus;
  uniform float full;
  uniform bool race;
  uniform bool cinema;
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
    if(cinema && z<55.){
      // Near occlusion on the rider and a second, wider radius at the
      // rock foot, bumper, verge and guardrail. Sample in scene metres.
      vec2 radius=pixel*clamp(.052/(pixel.y*z),1.35,23.);
      float occ=0.;
      for(int i=0;i<5;i++){
        float a=float(i)*.6283185;
        vec2 d=vec2(cos(a),sin(a))*radius;
        occ+=horizon(d*.46,z)+.66*horizon(d*1.45,z);
      }
      image*=1.-min(.52,occ*.066)*(1.-smoothstep(18.,55.,z));
    } else if(full>.5 && z<9. && central<.48){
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
    // Use a shallow lens in the gear viewer and opening shot only. Reject
    // samples in front of the focus plane to keep the rider silhouette clean.
    float coc=focus.y*clamp((abs(z-focus.x)-.62)/z,0.,1.);
    if(cinema && coc>.06) {
      vec2 scale=vec2(pixel.x/pixel.y,1.)*(coc*.0045);
      vec3 blurred=image;
      float weight=1.;
      for(int i=0;i<14;i++){
        float a=float(i)*2.39996;
        vec2 uv=st+scale*sqrt((float(i)+.5)/14.)*vec2(cos(a),sin(a));
        float z2=metres(texture2D(depth,uv).r);
        float w=smoothstep(.12,.86,abs(z2-focus.x));
        blurred+=w*texture2D(original,uv).rgb;
        weight+=w;
      }
      image=mix(image,blurred/weight,smoothstep(.06,.42,coc));
    } else if(cinema){
      vec3 average=(texture2D(original,st+vec2(pixel.x,0.)).rgb
        +texture2D(original,st-vec2(pixel.x,0.)).rgb
        +texture2D(original,st+vec2(0.,pixel.y)).rgb
        +texture2D(original,st-vec2(0.,pixel.y)).rgb)*.25;
      vec3 detail=texture2D(original,st).rgb-average;
      vec3 limit=(.004+.048*min(image,vec3(1.)))*(1.-min(.8,shutter));
      image+=clamp(detail*.28,-limit,limit);
    }
    if(full>.5){
    vec3 local=texture2D(highlights,st).rgb;
    vec2 d=pixel*8.5;
    vec3 fog=texture2D(glow,st+d).rgb+texture2D(glow,st-d).rgb
      +texture2D(glow,st+vec2(d.x,-d.y)).rgb+texture2D(glow,st+vec2(-d.x,d.y)).rgb;
    image+=(fog*.043+local*.038)*max(vec3(.05),1.-.7*image)*(cinema ? .76 : 1.);
    }

    // Gentle highlight shoulder, cool black point and a warm midtone.
    vec2 frame=st-.5;
    image*=1.064-.469*dot(frame,frame);
    if(cinema){
      // Roll the floating-point sky and specular streaks into display
      // range while leaving the diffuse midtones in place.
      image=max(image,vec3(0.));
      vec3 excess=max(vec3(0.), image-.68);
      image=min(image,vec3(.68))+.358*(1.-exp(-excess*2.9));
      image*=vec3(1.025,1.012,1.016);
    }
    image=image*(1.090+.641*image)/(1.+.74*image);
    vec3 col=sRGBTransferOETF(vec4(image,1.)).rgb;
    vec3 contrast=col*(col*(3.-2.*col));
    col=mix(col,contrast,.164);
    col+=vec3(.011,.021,.043)*(1.-col)*(1.-col);
    col*=vec3(1.01,.993,.982);
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    col+=(grain-.5)*.012;
    // Apply the off-centre vignette here to avoid a second full-screen
    // multiply layer in the browser compositor.
    float edgeDistance=length((st-vec2(.57,.58))/vec2(.806,.82));
    col*=1.-vec3(.271,.272,.26)*clamp((edgeDistance-.49)/.51,0.,1.);
    // Shade the two screen edges behind the HUD here. Compositing two
    // full-size CSS gradients every frame was particularly costly in WebKit.
    if(race){
      col=mix(col,vec3(.063,.063,.110),.38*max(0.,5.*st.y-4.));
      col=mix(col,vec3(.051,.055,.094),.25*max(0.,1.-st.y/.22));
    }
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
  const gl = renderer.getContext()
  const hdr = renderer.extensions.has('EXT_color_buffer_float')
  const msaa = (format) => gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)?.[0] || 0
  const cinemaSamples = Math.min(4, msaa(hdr ? gl.RGBA16F : gl.SRGB8_ALPHA8), msaa(gl.DEPTH_COMPONENT24))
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
    focus: { value: new T.Vector2() },
    full: { value: 1 },
    cinema: { value: false },
    race: { value: false },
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
    const ultra = quality === 'ultra'
    uniforms.cinema.value = ultra
    uniforms.full.value = enabled ? 1 : 0
    const samples = ultra ? cinemaSamples : quality === 'high' ? 2 : 0
    const type = ultra && hdr ? T.HalfFloatType : T.UnsignedByteType
    if (color.samples !== samples || color.texture.type !== type) {
      color.dispose()
      color.samples = samples
      color.texture.type = type
      color.texture.colorSpace = type === T.HalfFloatType ? T.LinearSRGBColorSpace : T.SRGBColorSpace
      for (const field of [highlights, glowField]) {
        field.dispose()
        field.texture.type = type
      }
    }
    color.setSize(w, h)
    const factor = ultra ? 3 : 4
    highlights.setSize(enabled ? Math.ceil(w / factor) : 1, enabled ? Math.ceil(h / factor) : 1)
    glowField.setSize(enabled ? Math.ceil(w / (factor * 2)) : 1, enabled ? Math.ceil(h / (factor * 2)) : 1)
    uniforms.pixel.value.set(1 / w, 1 / h)
  }
  function draw(scene, camera, r, dt, moving, distance, aperture, race, road) {
    uniforms.race.value = race
    uniforms.focus.value.set(distance, aperture)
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
