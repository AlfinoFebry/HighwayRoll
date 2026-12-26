import * as T from 'three'
import { sun } from './math.js'

// Statically integrate the cloud layer once. Both cameras and all specular
// materials can then use the same image of the sky. RGBA8 stores daylight
// scaled by 1/1.32 and the remaining sun transmittance in alpha.
const fragmentShader = /* glsl */ `
uniform sampler2D uNoise;
uniform vec3 uSun;
uniform int uLayers;
uniform bool uSpring;
varying vec2 st;

float layer(vec2 point) {
  mat2 rot=mat2(.74,.673,-.673,.74);
  vec4 a=textureLod(uNoise,point,0.);
  vec4 b=textureLod(uNoise,rot*point*2.78+.072*a.ra,0.);
  vec4 c=textureLod(uNoise,rot*point*7.3+.058*b.ar,0.);
  vec4 f=textureLod(uNoise,point*18.3+.091*c.ar,.3);
  return .61*a.r+.255*b.r+.162*c.r+.108*f.r+.12*(c.a-.5)-.02;
}

void main(){
  float a=(st.x-.5)*6.2831853;
  float y=st.y*.78;
  vec3 ray=vec3(sin(a)*cos(y),sin(y),-cos(a)*cos(y));
  float angle=length(ray-uSun);
  float sunward=exp(-angle*2.57);
  vec3 warm=vec3(1.17,.686,.395);
  vec3 haze=mix(vec3(.835,.649,.608),vec3(1.13,.78,.49),sunward);
  vec3 sky=mix(haze,mix(vec3(.51,.59,.704),vec3(.94,.641,.49),sunward),
    smoothstep(-.015,.176,y));
  sky=mix(sky,vec3(.208,.399,.592)+sunward*vec3(.33,.14,.06),smoothstep(.082,.335,y));
  sky=mix(sky,vec3(.084,.215,.375),smoothstep(.32,.84,y));
  // High, translucent ice crystals and thin streaks above the cloud bank.
  vec2 cirrus=vec2(-.136,.338)+ray.xz*vec2(.043,.148)/(ray.y+.069);
  float wisps=layer(cirrus+.032*layer(cirrus*1.71));
  sky=mix(sky,vec3(.977,.765,.688)+.12*sunward,.51*smoothstep(.49,.79,wisps)*smoothstep(.03,.23,y));
  sky+=vec3(.317,.187,.088)*sunward;

  // March a shallow layer with a soft, variable base and billowing top.
  // Heights and distances are relative to the height of the cloud base.
  float trans=1.;
  vec3 cloud=vec3(0.);
  vec2 hit=ray.xz*vec2(.065,.091)/(.055+ray.y);
  vec2 drift=vec2(.413,.171);
  float coverage=.487+.132*exp(-angle*5.);
  float jitter=texture2D(uNoise,gl_FragCoord.xy/512.).b-.5;
  for(int i=0;i<20;i++){
    if(i>=uLayers) break;
    float h=(float(i)+.5+jitter*.4)/float(uLayers);
    vec2 p=drift+hit*(.98+.168*h)+vec2(-.023,.008)*h;
    float shape=layer(p);
    float base=coverage+.14*abs(h-.44)+.067*h*h;
    float density=smoothstep(base-.015,base+.079,shape);
    if (density>.002){
      // Sun-facing lips and the cool, optically thicker interior.
      vec2 toward=normalize(uSun.xz)*.013;
      float ahead=layer(p+toward);
      float diff=clamp(.43+5.1*(shape-ahead)+(h-.43)*.62,0.,1.);
      float scatter=exp(-max(0.,ahead-base+.044)*16.);
      float rim=pow(1.-density,2.);
      vec3 blue=mix(vec3(.565,.401,.421),vec3(.228,.298,.421),smoothstep(.03,.41,y));
      vec3 pink=mix(vec3(.97,.579,.422),vec3(1.26,.855,.575),sunward);
      vec3 light=mix(blue,pink,clamp(.06+.61*diff+.49*scatter+.27*rim-.16*density,0.,1.));
      light+=warm*sunward*(.24+.39*rim);
      float absorb=1.-exp(-density*5.9/float(uLayers));
      cloud+=light*trans*absorb;
      trans*=1.-absorb;
    }
    if(trans<.02)break;
  }
  float fade=smoothstep(.007,.076,y)*.984;
  vec3 col=mix(sky,cloud+sky*trans,fade);
  col=mix(col,haze+.05,(1.-smoothstep(0.,.062,y))*.65);
  if(uSpring){
    vec3 dawn=mix(vec3(1.,.798,.811),vec3(.42,.69,.89),smoothstep(.018,.33,y));
    col=mix(col*vec3(.98,1.05,1.21),dawn,.37);
    col+=vec3(.075,.042,.035)*trans;
  }
  gl_FragColor=vec4(col/1.32,mix(1.,trans,fade));
}`

export function atmosphere(renderer, noise) {
  const target = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false })
  const layers = { value: 10 }
  const spring = { value: false }
  target.texture.wrapS = T.RepeatWrapping
  target.texture.minFilter = T.LinearMipmapLinearFilter
  target.texture.generateMipmaps = true
  const camera = new T.Camera()
  const bake = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { uSun: { value: sun }, uNoise: { value: noise }, uLayers: layers, uSpring: spring },
      depthTest: false,
      depthWrite: false,
      vertexShader: `
    varying vec2 st;
    void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader,
    })
  )
  bake.frustumCulled = false
  function render() {
    const old = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    renderer.render(bake, camera)
    renderer.setRenderTarget(old)
  }
  function resize(ultra, dawn) {
    const w = ultra ? 4096 : 2304
    if (target.width === w && spring.value === dawn) return
    spring.value = dawn
    target.setSize(w, ultra ? 640 : 352)
    layers.value = ultra ? 20 : 10
    render()
  }
  renderer.domElement.addEventListener('webglcontextrestored', render)
  return { texture: target.texture, resize }
}
