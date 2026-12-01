// The one primitive everything is made of: a "ribbon".
// A ribbon is a flat grid of triangles that the GPU bends into shape. Petals, sepals, leaves, stamens,
// quills, disc florets and flower stalks are all ribbons with different numbers.
//
// The grid itself carries no shape. Each copy (instance) carries about 25 numbers: length, width,
// outline, how it leans, bends, curls, cups, twists and ruffles, when it opens, and three colours.
// The vertex shader turns those into a surface, and blends from a closed "bud" pose to the open pose
// as the uAge clock runs. So a flower blooms with no geometry rebuilt: only one number changes per frame.
import * as THREE from 'three';

export const shared = {
  uAge: { value: 1 }, uTime: { value: 0 }, uWindAmt: { value: 1 },
  uSunV: { value: new THREE.Vector3(0, 1, 0) }, uRimV: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(1, 1, 1) }, uRimCol: { value: new THREE.Color(1, 1, 1) },
};

// Every option a ribbon material understands. Colours are linear RGB triples.
export const DEFAULTS = {
  // outline
  profile: 0,        // 0 = blade (petal, leaf), 1 = filament (thin tube, optional knob at the tip)
  knob: 0,           // filament: knob radius as a multiple of the tube radius (anther, disc floret)
  tipEnd: 1,         // blade: below 1 the outline is cut off before it closes, giving a blunt tip
  tipRound: 0, notch: 0, fringe: 0, fringeN: 12, // shape of that blunt tip
  cupTip: 1,         // how much of the cupping remains at the tip (0 = a rolled petal that opens flat: a spoon)
  rufFreq: 4, rufTip: 0.5,
  // closed pose
  budPose: [0.12, -0.55, 0, 1.2], budLen: 0.55,
  wind: 1,
  // colour pattern
  tipStep: 0,       // 1 = colour B only on the last fifth (an anther on its filament)
  gradPow: 1, streak: 0, tri: 0, mid: 0.5, midCol: [1, 1, 1],
  band: 0, bandPos: 0.5, bandW: 0.1,
  eye: 0, eyeAmt: 1, eyeFeather: 0.15, eyeCol: [0, 0, 0],
  vein: 0, veinN: 11, veinW: 0.14, veinCol: [1, 1, 1],
  net: 0, netScale: [10, 5],
  stripe: 0, stripeW: 0.12,
  speck: 0, speckScale: 10, speckZone: [0, 1.2],
  edge: 0, edgeW: 0.15,
  backTint: [0.85, 0.85, 0.85], budCol: [0.3, 0.5, 0.2], budAmt: 0,
  aoReach: 0.5, glow: 0, trans: 0.5, transCol: [1, 1, 1], bump: 1,
  roughness: 0.55, sheen: 0.2, sheenColor: [1, 1, 1], clearcoat: 0,
};

const VERT_PARS = /* glsl */`
attribute vec4 aShape, aPose, aForm, aTime;
attribute vec3 aColA, aColB, aColC;
uniform float uAge, uTime, uWindAmt, uWind;
uniform vec4 uBudPose;
uniform float uBudLen, uProfile, uKnob, uCupTip, uRufFreq, uRufTip, uTipEnd, uTipRound, uNotch, uFringe, uFringeN;
varying vec2 vRuv; varying vec3 vColA, vColB, vColC; varying vec4 vInfo;
float rbWn;
// outline: half-width (0..1) at distance u along the ribbon
float rbWidth(float u){
  if(uProfile > 0.5){
    float kb = (u - 0.9) / 0.1;
    return max((1. - 0.45*u) * (1. - smoothstep(0.96, 1., u)), uKnob * sqrt(max(0., 1. - kb*kb)));
  }
  return pow(max(sin(3.14159265 * pow(u, aShape.z) * uTipEnd), 0.), aShape.w);
}
// the surface: where grid point (u along, v across) ends up, for openness k (0 bud, 1 open)
vec3 rbPoint(vec2 uv, float k){
  float v = uv.y, av = abs(v);
  float cut = uTipRound*av*av*av*av + uNotch*(1.-av)*(1.-av) + uFringe*(0.5 + 0.5*cos(v*uFringeN*3.14159265));
  float u = uv.x * (1. - cut);
  vec4 pose = mix(uBudPose, aPose, k);
  float grow = mix(uBudLen, 1., k);
  float L = aShape.x * grow;
  rbWn = rbWidth(u);
  float w = max(aShape.y * mix(0.5 + 0.5*uBudLen, 1., k) * rbWn, 1e-5);
  float th0 = pose.x + uWind*uWindAmt*sin(uTime*1.6 + aTime.w*40.)*0.03;
  // spine: walk along the ribbon, turning by bend (even) and curl (concentrated at the tip)
  vec2 p = vec2(0.);
  for(int i = 0; i < 12; i++){
    float uu = u * (float(i) + 0.5) / 12.;
    float th = th0 + pose.y*uu + pose.z*uu*uu*uu*uu;
    p += vec2(sin(th), cos(th));
  }
  p *= u * L / 12.;
  float th = th0 + pose.y*u + pose.z*u*u*u*u;
  // cross-section: an arc. A small angle is a gently cupped petal, pi is a closed tube.
  float c = pose.w * mix(1., uCupTip, u);
  float x, h;
  if(abs(c) < 0.02){ x = v*w; h = 0.5*c*v*v*w; }
  else { float R = w / c; x = R*sin(v*c); h = R*(1. - cos(v*c)); }
  h += aForm.y * k * L * sin(6.2832*uRufFreq*u + (v > 0. ? 0. : 1.9) + aTime.w*20.)
       * pow(av, 1.5) * smoothstep(0., 0.3, u) * mix(1., u*1.8, uRufTip);
  float tw = aForm.x * u * k, ct = cos(tw), st = sin(tw);
  float x2 = x*ct - h*st + aForm.z * L * u*u * k, h2 = x*st + h*ct;
  return vec3(x2, p.y + h2*sin(th), p.x - h2*cos(th));
}
`;

const VERT_NORMAL = /* glsl */`
vec2 rbUV = vec2(position.z, position.x);
float rbK = aTime.z * smoothstep(aTime.x, aTime.x + aTime.y, uAge);
float rbSu = rbUV.x > 0.5 ? -1. : 1., rbSv = rbUV.y > 0. ? -1. : 1.;
vec3 rbPu = rbPoint(rbUV + vec2(rbSu*0.01, 0.), rbK);
vec3 rbPv = rbPoint(rbUV + vec2(0., rbSv*0.03), rbK);
vec3 rbP = rbPoint(rbUV, rbK);
vec3 rbN = cross((rbPu - rbP)*rbSu, (rbPv - rbP)*rbSv);
float rbNl = length(rbN);
vec3 objectNormal = rbNl > 1e-11 ? rbN / rbNl : vec3(0., 1., 0.);
vRuv = rbUV; vColA = aColA; vColB = aColB; vColC = aColC; vInfo = vec4(rbK, aTime.w, aForm.w, rbWn);
`;

const VERT_DEPTH = /* glsl */`
vec2 rbUV = vec2(position.z, position.x);
float rbK = aTime.z * smoothstep(aTime.x, aTime.x + aTime.y, uAge);
vec3 transformed = rbPoint(rbUV, rbK);
`;

const FRAG_PARS = /* glsl */`
varying vec2 vRuv; varying vec3 vColA, vColB, vColC; varying vec4 vInfo;
uniform float uGradPow, uStreak, uTri, uMid, uBand, uBandPos, uBandW, uEye, uEyeAmt, uEyeFeather;
uniform float uVein, uVeinN, uVeinW, uNet, uStripe, uStripeW, uSpeck, uSpeckScale, uEdge, uEdgeW;
uniform float uBudAmt, uAoReach, uGlow, uTrans, uBump, uTipStep;
uniform vec2 uNetScale, uSpeckZone;
uniform vec3 uMidCol, uEyeCol, uVeinCol, uBackTint, uBudCol, uTransCol;
uniform vec3 uSunV, uRimV, uSunCol, uRimCol;
float rh21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float rvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(rh21(i), rh21(i + vec2(1, 0)), f.x), mix(rh21(i + vec2(0, 1)), rh21(i + vec2(1, 1)), f.x), f.y); }
float rfbm(vec2 p){ float a = .5, s = 0.; for(int i = 0; i < 4; i++){ s += a*rvn(p); p *= 2.03; a *= .5; } return s; }
float rvoro(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9.;
  for(int y = -1; y <= 1; y++) for(int x = -1; x <= 1; x++){ vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(rh21(i + g), rh21(i + g + 11.7)); float d = length(g + o - f);
    if(d < d1){ d2 = d1; d1 = d; } else if(d < d2){ d2 = d; } }
  return d2 - d1; }
vec3 rPerturb(vec3 sp, vec3 sn, float h){
  vec3 sx = dFdx(sp), sy = dFdy(sp); vec3 r1 = cross(sy, sn), r2 = cross(sn, sx); float det = dot(sx, r1);
  vec3 gr = sign(det)*(dFdx(h)*r1 + dFdy(h)*r2); return normalize(abs(det)*sn - gr); }
`;

// The colour of one pixel, built in layers from (u along, v across) and the three per-ribbon colours.
const FRAG_MAIN = /* glsl */`
float rU = clamp(vRuv.x, 0., 1.), rV = vRuv.y, rAV = abs(rV), rSeed = vInfo.y;
float rG = pow(rU, uGradPow);
if(uStreak > 0.001) rG += uStreak * (rfbm(vec2(rV*4. + rSeed*9., rU*1.4 + rSeed)) - .5) * 2. * sin(3.14159*rU);
if(uTipStep > 0.5) rG = smoothstep(.76, .86, rU);
rG = clamp(rG, 0., 1.);
vec3 rCol = uTri > 0.5 ? (rG < uMid ? mix(vColA, uMidCol, rG/uMid) : mix(uMidCol, vColB, (rG - uMid)/(1. - uMid))) : mix(vColA, vColB, rG);
if(uBand > 0.001){
  float bd = 1. - smoothstep(uBandW*.5, uBandW, abs(rU - uBandPos - 0.08*rAV*rAV + (rvn(vec2(rV*9., rSeed*7.)) - .5)*.05));
  rCol = mix(rCol, vColC, bd*uBand); }
if(uEye > 0.001){
  float ey = 1. - smoothstep(uEye*.55, uEye, rU + (rfbm(vec2(rV*12. + rSeed*5., rU*2.)) - .5)*uEyeFeather);
  rCol = mix(rCol, uEyeCol, ey*uEyeAmt); }
float rVein = 0.;
if(uVein > 0.001){
  float q = rV*uVeinN*.5*(1. + .3*rU);
  rVein = (1. - smoothstep(0., uVeinW, abs(fract(q + .5) - .5))) * smoothstep(0., .15, rU) * (1. - .7*smoothstep(.6, 1., rU)) * uVein;
  rCol = mix(rCol, uVeinCol, rVein); }
float rNet = 0.;
if(uNet > 0.001){
  rNet = (1. - smoothstep(0.03, 0.16, rvoro(vec2(rU*uNetScale.x, rV*uNetScale.y) + rSeed*3.))) * uNet * smoothstep(0., .12, rU);
  rCol = mix(rCol, uVeinCol, rNet); }
if(uStripe > 0.001){
  float sr = (1. - smoothstep(uStripeW*.4, uStripeW, rAV)) * (1. - smoothstep(.5, .95, rU));
  rCol = mix(rCol, uEyeCol, sr*uStripe); }
float rSp = 0.;
if(uSpeck > 0.001){
  vec2 gq = vec2(rU*2., rV)*uSpeckScale + rSeed*31.7; vec2 id = floor(gq); vec2 f = fract(gq) - .5;
  vec2 off = (vec2(rh21(id + .3), rh21(id + 7.3)) - .5)*.5; float rr = .14 + .22*rh21(id + 3.1);
  rSp = (1. - smoothstep(rr*.5, rr, length(f - off))) * step(1. - uSpeck, rh21(id + 1.7))
      * smoothstep(uSpeckZone.x, uSpeckZone.x + .1, rU) * (1. - smoothstep(uSpeckZone.y - .1, uSpeckZone.y, rU));
  rCol = mix(rCol, vColC, rSp); }
float rEdge = 0.;
if(uEdge > 0.001){
  float dm = (1. - rAV)*vInfo.w + (rvn(vec2(rU*30., rV*4. + rSeed)) - .5)*uEdgeW*.4;
  rEdge = (1. - smoothstep(uEdgeW*.45, uEdgeW, dm)) * uEdge * smoothstep(0.02, .2, rU);
  rCol = mix(rCol, vColC, rEdge); }
float rH = rVein*.6 + rNet*.5 + .05*rvn(vec2(rU*60., rV*24.));
if(!gl_FrontFacing) rCol *= uBackTint;
rCol = mix(rCol, uBudCol, uBudAmt*(1. - vInfo.x)*(1. - vInfo.x));
rCol *= mix(1. - vInfo.z, 1., smoothstep(0., uAoReach, rU));
`;

const v2 = (a) => new THREE.Vector2(a[0], a[1]);
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

function materials(o) {
  const U = {
    uBudPose: { value: new THREE.Vector4(...o.budPose) }, uBudLen: { value: o.budLen }, uProfile: { value: o.profile }, uKnob: { value: o.knob },
    uCupTip: { value: o.cupTip }, uRufFreq: { value: o.rufFreq }, uRufTip: { value: o.rufTip }, uTipEnd: { value: o.tipEnd },
    uTipRound: { value: o.tipRound }, uNotch: { value: o.notch }, uFringe: { value: o.fringe }, uFringeN: { value: o.fringeN }, uWind: { value: o.wind },
    uGradPow: { value: o.gradPow }, uTipStep: { value: o.tipStep }, uStreak: { value: o.streak }, uTri: { value: o.tri }, uMid: { value: o.mid }, uMidCol: { value: v3(o.midCol) },
    uBand: { value: o.band }, uBandPos: { value: o.bandPos }, uBandW: { value: o.bandW },
    uEye: { value: o.eye }, uEyeAmt: { value: o.eyeAmt }, uEyeFeather: { value: o.eyeFeather }, uEyeCol: { value: v3(o.eyeCol) },
    uVein: { value: o.vein }, uVeinN: { value: o.veinN }, uVeinW: { value: o.veinW }, uVeinCol: { value: v3(o.veinCol) },
    uNet: { value: o.net }, uNetScale: { value: v2(o.netScale) }, uStripe: { value: o.stripe }, uStripeW: { value: o.stripeW },
    uSpeck: { value: o.speck }, uSpeckScale: { value: o.speckScale }, uSpeckZone: { value: v2(o.speckZone) },
    uEdge: { value: o.edge }, uEdgeW: { value: o.edgeW }, uBackTint: { value: v3(o.backTint) }, uBudCol: { value: v3(o.budCol) }, uBudAmt: { value: o.budAmt },
    uAoReach: { value: o.aoReach }, uGlow: { value: o.glow }, uTrans: { value: o.trans }, uTransCol: { value: v3(o.transCol) }, uBump: { value: o.bump },
    uAge: shared.uAge, uTime: shared.uTime, uWindAmt: shared.uWindAmt,
    uSunV: shared.uSunV, uRimV: shared.uRimV, uSunCol: shared.uSunCol, uRimCol: shared.uRimCol,
  };
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: o.roughness, metalness: 0, side: THREE.DoubleSide,
    sheen: Math.max(0.01, o.sheen), sheenColor: new THREE.Color(...o.sheenColor), sheenRoughness: 0.45,
    clearcoat: o.clearcoat, clearcoatRoughness: 0.35,
  });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <beginnormal_vertex>', VERT_NORMAL)
      .replace('#include <begin_vertex>', 'vec3 transformed = rbP;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('void main() {', 'void main() {\n' + FRAG_MAIN)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= rCol;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = rPerturb(-vViewPosition, normal, rH*uBump*0.004);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += uGlow * (vColC*(rEdge + rSp) + uVeinCol*(rVein + rNet));`)
      .replace('#include <opaque_fragment>', `{ vec3 tl = uSunCol*pow(max(dot(-normal, uSunV), 0.), 1.2) + uRimCol*pow(max(dot(-normal, uRimV), 0.), 1.2);
  outgoingLight += diffuseColor.rgb * uTransCol * tl * uTrans * (1. - 0.4*rVein); }
#include <opaque_fragment>`);
  };
  // shadows must be cast by the bent shape, not the flat grid
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', VERT_DEPTH);
  };
  return { mat, depth };
}

// flat grid: position = (v across -1..1, 0, u along 0..1), rows packed closer toward the tip
function grid(nu, nv) {
  const pos = [], idx = [];
  for (let i = 0; i <= nu; i++) {
    const u = 1 - Math.pow(1 - i / nu, 2);
    for (let j = 0; j <= nv; j++) pos.push((j / nv) * 2 - 1, 0, u);
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + nv + 1, c = a + 1, d = b + 1;
    idx.push(a, b, c, c, b, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const ATTRS = { aShape: 4, aPose: 4, aForm: 4, aTime: 4, aColA: 3, aColB: 3, aColC: 3 };

// Collects ribbons that share one material (one pattern) and draws them all in a single call.
export class Batch {
  constructor(opts = {}, res = [24, 8]) {
    this.o = { ...DEFAULTS, ...opts }; this.res = res; this.n = 0; this.M = [];
    this.a = {}; for (const k in ATTRS) this.a[k] = [];
  }
  // shape [length, halfWidth, widestAt, pointiness] · pose [lean, bend, curl, cup]
  // form [twist, ruffle, skew, shade] · time [openStart, openDuration, maxOpen, seed] · three colours
  add(matrix, shape, pose, form, time, A, B, C) {
    matrix.toArray(this.M, this.n * 16);
    const a = this.a;
    a.aShape.push(...shape); a.aPose.push(...pose); a.aForm.push(...form); a.aTime.push(...time);
    a.aColA.push(...A); a.aColB.push(...B); a.aColC.push(...C);
    this.n++;
  }
  build() {
    if (!this.n) return null;
    const g = grid(this.res[0], this.res[1]);
    for (const k in ATTRS) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(this.a[k]), ATTRS[k]));
    const { mat, depth } = materials(this.o);
    const mesh = new THREE.InstancedMesh(g, mat, this.n);
    mesh.instanceMatrix.array.set(this.M); mesh.instanceMatrix.needsUpdate = true;
    mesh.customDepthMaterial = depth;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }
}
