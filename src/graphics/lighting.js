// One sky texture per game view. The same sampler is bound to both the
// sky dome and opaque materials, including the road reflection pass.
export const skyMap = { value: null }
export const skyLookup = /* glsl */ `
uniform sampler2D uSky;
vec2 skyUV(vec3 direction){
  return vec2(atan(direction.x,-direction.z)*.15915494+.5,
    asin(clamp(direction.y,0.,.702))/.78);
}
`
// Compact, shared environment response in display space. The inland
// treeline breaks up glossy surfaces as they roll through the pass.
export const environment = /* glsl */ `
${skyLookup}
vec3 reflectedCoast(vec3 r, vec3 sunDir, float rough) {
  float sunDot = clamp(dot(r, sunDir), 0., 1.);
  float along = max(0.,dot(r.xz,sunDir.xz));
  float inland = 1.-smoothstep(-.72,.26,r.x);
  float ridge = .021 + inland * (.27 + .092*sin(13.*r.z)*cos(8.*r.x) + .05*sin(34.*r.z));
  ridge += (.009+.02*inland)*(cos(92.*r.x)*sin(63.*r.z)+.45*cos(181.*r.z));
  float haze = .008+.24*rough;
  float openSky = smoothstep(ridge-haze,ridge+haze,r.y);
  vec3 horizon = mix(vec3(.83,.60,.57),vec3(1.38,.97,.56),pow(along,8.));
  vec3 sky = textureLod(uSky,skyUV(r),.45+rough*6.).rgb*1.32;
  float glint = pow(sunDot, mix(490.,24.,rough));
  sky += vec3(1.,.72,.39) * glint * .96;
  vec3 slope = mix(vec3(.16,.14,.17),vec3(.062,.073,.102),inland);
  slope += horizon * .29 * pow(along,3.)*(1.-inland);
  slope *= .44+.56*smoothstep(-.53,.04,r.y);
  return mix(slope,sky,openSky);
}
`
export const haze = /* glsl */ `
vec3 scatterColor(vec3 direction,vec3 sunDir) {
  float d=length(direction-sunDir);
  float farCoast=exp(-2.49*d);
  vec3 cool=mix(vec3(.527,.567,.665),vec3(.72,.631,.626),smoothstep(.42,1.,dot(direction,sunDir)));
  return mix(cool,vec3(1.13,.762,.463),farCoast)+vec3(.178,.115,.057)*exp(-8.6*d);
}
`
