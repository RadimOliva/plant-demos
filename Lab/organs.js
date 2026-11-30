// Shared organ library: seeded RNG, blade (leaf/petal) geometry, tube (stem) geometry,
// one patterned "organ" material, and an instancing helper. Every experiment builds from these.
import * as THREE from 'three';

export function mulberry32(a) {
  a = a >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Uniforms shared by every organ material; the bench updates them each frame.
export const shared = {
  uTime: { value: 0 },
  uWindAmt: { value: 1 },
  lite: false,     // mobile tier: organMaterial returns the light, pre-painted version (set by the bench)
  renderer: null,  // needed to paint patterns into textures (set by the bench)
  uSunV: { value: new THREE.Vector3(0, 1, 0) },
  uRimV: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(1, 1, 1) },
  uRimCol: { value: new THREE.Color(1, 1, 1) },
};

// ---------------------------------------------------------------------------------------------
// Blade: a leaf or petal. Length runs along +Z, width along X, upper face is +Y.
// aUV = (u along length 0..1, v across -1..1) drives the procedural pattern in the material.
export function bladeGeometry(o = {}) {
  const p = Object.assign({
    L: 1, W: 0.3,          // length, max half-width
    a: 0.7, b: 0.9,        // a<1 widest near base, a>1 widest near tip; b>1 pointier
    lobes: 0, lobeDepth: 0,
    fold: 0.3,             // V-fold along the midrib
    ruffle: 0, ruffleFreq: 4, ruffleTip: 0, // wavy margin; ruffleTip biases it to the tip
    lift: 0.2, droop: 0.6, // spine angle: starts at +lift, bends down by droop at the tip
    twist: 0,
    cordate: 0,            // base lobes reaching back past the stalk (heart shape)
    teeth: 0, teethN: 10,  // saw-toothed margin: depth and count
    petiole: 0,            // fraction of length that is bare stalk
    nu: 36, nv: 10,
  }, o);
  const { nu, nv } = p;
  const pos = [], uv = [], idx = [];
  let sy = 0, sz = 0;
  const step = p.L / nu;
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    const ub = p.petiole > 0 ? Math.max(0, (u - p.petiole) / (1 - p.petiole)) : u; // blade-only u
    let w = p.W * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(ub, p.a))), p.b);
    if (p.lobes > 0) w *= 1 - p.lobeDepth * Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * (p.lobes + 0.5) * ub), 1.5);
    if (p.teeth > 0) w *= 1 - p.teeth * (1 - ((ub * p.teethN) % 1)) * Math.min(1, ub * 6);
    const stalk = p.petiole > 0 ? p.W * 0.05 * (1 - ub) : 0;
    w = Math.max(w, stalk);
    const phi = p.lift - p.droop * Math.pow(u, 1.6);
    const ny = Math.cos(phi), nz = -Math.sin(phi);
    const tw = p.twist * u, ct = Math.cos(tw), st = Math.sin(tw);
    const env = Math.min(1, (w / p.W) * 2.5);
    for (let j = 0; j <= nv; j++) {
      const v = (j / nv) * 2 - 1, av = Math.abs(v);
      let x = v * w;
      let y = p.fold * Math.pow(av, 1.3) * w;
      if (p.ruffle > 0) {
        const bias = 1 + p.ruffleTip * (ub * ub * 2 - 1);
        y += p.ruffle * p.L * Math.sin(2 * Math.PI * p.ruffleFreq * ub + (v > 0 ? 0 : 1.9)) * Math.pow(av, 1.5) * bias * env;
      }
      const xr = x * ct - y * st, yr = x * st + y * ct;
      // heart-shaped base: pull the margins back past the stalk. Scaled by the local width, so the
      // zero-width point where the leaf attaches (and any bare stalk) is not dragged out into a tail.
      const cz = p.cordate > 0 ? p.cordate * w * Math.pow(av, 1.3) * Math.pow(1 - ub, 4) : 0;
      pos.push(xr, sy + yr * ny, sz + yr * nz - cz);
      uv.push(ub, v);
    }
    sy += Math.sin(phi) * step;
    sz += Math.cos(phi) * step;
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j, b = a + nv + 1, c = a + 1, d = b + 1;
    idx.push(a, b, c, c, b, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------------------------------
// Tube along a polyline with per-point radius. Optional ribs. aUV = (t along length, angle -1..1).
export function tubeGeometry(pts, radii, o = {}) {
  const { radial = 12, ribs = 0, ribAmp = 0, capEnd = true } = o;
  const n = pts.length, pos = [], nor = [], uv = [], idx = [];
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3();
  const prevT = new THREE.Vector3(), ax = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    T.subVectors(pts[Math.min(i + 1, n - 1)], pts[Math.max(i - 1, 0)]).normalize();
    if (i === 0) {
      ax.set(Math.abs(T.x) < 0.9 ? 1 : 0, 0, Math.abs(T.x) < 0.9 ? 0 : 1);
      N.crossVectors(T, ax).normalize();
    } else {
      ax.crossVectors(prevT, T);
      const s = ax.length();
      if (s > 1e-6) N.applyAxisAngle(ax.normalize(), Math.asin(Math.min(1, s)));
      N.addScaledVector(T, -N.dot(T)).normalize();
    }
    B.crossVectors(T, N);
    for (let j = 0; j <= radial; j++) {
      const th = (j / radial) * Math.PI * 2;
      const r = radii[i] * (1 + ribAmp * Math.cos(ribs * th));
      d.copy(N).multiplyScalar(Math.cos(th)).addScaledVector(B, Math.sin(th));
      pos.push(pts[i].x + d.x * r, pts[i].y + d.y * r, pts[i].z + d.z * r);
      nor.push(d.x, d.y, d.z);
      uv.push(i / (n - 1), (j / radial) * 2 - 1);
    }
    prevT.copy(T);
  }
  const ring = radial + 1;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * ring + j, b = a + 1, c = a + ring, e = c + 1;
    idx.push(a, b, c, b, e, c);
  }
  if (capEnd) {
    const ci = pos.length / 3, last = pts[n - 1];
    pos.push(last.x, last.y, last.z); nor.push(T.x, T.y, T.z); uv.push(1, 0);
    for (let j = 0; j < radial; j++) idx.push(ci, (n - 1) * ring + j, (n - 1) * ring + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------------------------------------
// Organ material: physically lit, with a procedural pattern stack computed from aUV:
// length gradient -> variegation -> margin colour -> spots -> veins (+ net) -> underside tint,
// plus vein relief, backlit translucency and optional glow.
const DEFAULTS = {
  base: '#2d6a4f', tip: '#52b788', gradPow: 1,
  back: '#7a8f6a', backAmt: 0,
  edge: '#000000', edgeAmt: 0, edgeW: 0.25,
  veinCol: '#cfe8c0', vein: 0, veinN: 9, veinAng: 0.6, veinNet: 0, netScale: [14, 5],
  spotCol: '#000000', spot: 0, spotScale: 8, spotZone: [2, 3],
  varCol: '#ffffff', vari: 0, varScale: 1, varEdge: 0,
  stripe: 0, centre: 0, centreCol: '#ffffff',
  trans: 0, transCol: '#ffffff',
  glow: '#000000', glowVein: 0, glowBase: 0, glowSpot: 0,
  bump: 1, mirror: 0, wind: 0,
  roughness: 0.55, sheen: 0, sheenColor: '#ffffff', sheenRoughness: 0.5, clearcoat: 0,
};

const FRAG_PARS = /* glsl */`
varying vec2 vOUV; varying float vSeed;
uniform vec3 uBase, uTip, uBack, uEdge, uVeinCol, uSpotCol, uVarCol, uTransCol, uGlow;
uniform float uGradPow, uBackAmt, uEdgeAmt, uEdgeW, uVein, uVeinN, uVeinAng, uVeinNet;
uniform float uSpot, uSpotScale, uVari, uVarScale, uVarEdge, uTrans, uGlowVein, uGlowBase, uGlowSpot, uBump, uMirror;
uniform vec2 uNetScale, uSpotZone;
uniform float uStripe, uCentre; uniform vec3 uCentreCol;
uniform vec3 uSunV, uRimV, uSunCol, uRimCol;
float oh21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ovn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(oh21(i),oh21(i+vec2(1,0)),f.x), mix(oh21(i+vec2(0,1)),oh21(i+vec2(1,1)),f.x), f.y); }
float ofbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*ovn(p); p*=2.03; a*=.5; } return s; }
float ovoro(vec2 p){ vec2 i=floor(p), f=fract(p); float d1=9., d2=9.;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y));
    vec2 o=vec2(oh21(i+g), oh21(i+g+11.7)); float d=length(g+o-f);
    if(d<d1){ d2=d1; d1=d; } else if(d<d2){ d2=d; } }
  return d2-d1; }
vec3 oPerturb(vec3 sp, vec3 sn, float h){
  vec3 sx=dFdx(sp), sy=dFdy(sp); vec3 r1=cross(sy,sn), r2=cross(sn,sx); float det=dot(sx,r1);
  vec3 gr=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*sn-gr); }
`;

const FRAG_MAIN = /* glsl */`
float oU = clamp(vOUV.x,0.,1.); float oV = vOUV.y; float oAV = abs(oV);
vec2 oQ = vec2(oU, mix(oV, oAV, uMirror));
vec3 oCol = mix(uBase, uTip, pow(oU, uGradPow));
if(uVari>0.001){
  float vn = ofbm(oQ*vec2(5.,2.5)*uVarScale + vSeed*17.3) + uVarEdge*(oAV-0.5)*0.6;
  float th = mix(1.0, 0.3, uVari);
  oCol = mix(oCol, uVarCol, smoothstep(th, th+0.06, vn));
}
if(uStripe>0.001){ // bands between the side veins
  float st = (oU - oAV*uVeinAng - 0.25*oAV*oAV)*uVeinN + step(0.,oV)*0.5;
  float sb = smoothstep(0.2,0.27,abs(fract(st)-.5)) * smoothstep(0.04,0.14,oAV) * (1.-smoothstep(.72,.92,oAV));
  oCol = mix(oCol, uVarCol, sb*uStripe);
}
if(uCentre>0.001){ // blotch along the midrib
  float cw = uCentre*(0.35+0.65*sin(3.14159*clamp(oU*1.1,0.,1.)));
  float cm = 1.-smoothstep(cw, cw+0.1, oAV + (ofbm(oQ*vec2(9.,4.)+vSeed*3.1)-.5)*0.3);
  oCol = mix(oCol, uCentreCol, cm);
}
oCol = mix(oCol, uEdge, smoothstep(1.-uEdgeW, 1., oAV)*uEdgeAmt);
float oSp = 0.;
if(uSpot>0.001){
  vec2 gq = oQ*vec2(2.,1.)*uSpotScale + vSeed*31.7; vec2 id=floor(gq); vec2 f=fract(gq)-.5;
  vec2 off=(vec2(oh21(id+.3),oh21(id+7.3))-.5)*.5; float r=.14+.22*oh21(id+3.1);
  oSp = (1.-smoothstep(r*.55, r, length(f-off))) * step(1.-uSpot, oh21(id+1.7)) * (1.-smoothstep(uSpotZone.x,uSpotZone.y,oU));
  oCol = mix(oCol, uSpotCol, oSp);
}
float oVein = 0.;
if(uVeinN>0.5){
  float mid = 1.-smoothstep(0., 0.05*(1.-0.75*oU)+0.008, oAV);
  float tt = (oU - oAV*uVeinAng - 0.25*oAV*oAV)*uVeinN + step(0.,oV)*0.5;
  float wv = 0.012*uVeinN*(1.-.6*oAV);
  float sec = (1.-smoothstep(wv*.3, wv, abs(fract(tt)-.5))) * (1.-smoothstep(.8,1.,oAV)) * step(0.5, tt);
  float net = uVeinNet>0.001 ? (1.-smoothstep(0.,0.07, ovoro(oQ*uNetScale + vSeed*5.)))*uVeinNet : 0.;
  oVein = max(mid, max(sec*.85, net));
  oCol = mix(oCol, uVeinCol, oVein*uVein);
}
float oH = oVein*0.6 + 0.06*ovn(oQ*vec2(70.,30.));
if(!gl_FrontFacing) oCol = mix(oCol, uBack, uBackAmt);
`;

export function organMaterial(o = {}) {
  const p = Object.assign({}, DEFAULTS, o);
  const C = (h) => new THREE.Color(h);
  const U = {
    uBase: { value: C(p.base) }, uTip: { value: C(p.tip) }, uBack: { value: C(p.back) }, uEdge: { value: C(p.edge) },
    uVeinCol: { value: C(p.veinCol) }, uSpotCol: { value: C(p.spotCol) }, uVarCol: { value: C(p.varCol) },
    uTransCol: { value: C(p.transCol) }, uGlow: { value: C(p.glow) },
    uGradPow: { value: p.gradPow }, uBackAmt: { value: p.backAmt }, uEdgeAmt: { value: p.edgeAmt }, uEdgeW: { value: p.edgeW },
    uVein: { value: p.vein }, uVeinN: { value: p.veinN }, uVeinAng: { value: p.veinAng }, uVeinNet: { value: p.veinNet },
    uNetScale: { value: new THREE.Vector2(...p.netScale) }, uSpotZone: { value: new THREE.Vector2(...p.spotZone) },
    uSpot: { value: p.spot }, uSpotScale: { value: p.spotScale },
    uStripe: { value: p.stripe }, uCentre: { value: p.centre }, uCentreCol: { value: C(p.centreCol) },
    uVari: { value: p.vari }, uVarScale: { value: p.varScale }, uVarEdge: { value: p.varEdge },
    uTrans: { value: p.trans }, uGlowVein: { value: p.glowVein }, uGlowBase: { value: p.glowBase }, uGlowSpot: { value: p.glowSpot },
    uBump: { value: p.bump }, uMirror: { value: p.mirror }, uWind: { value: p.wind },
    uTime: shared.uTime, uWindAmt: shared.uWindAmt, uSunV: shared.uSunV, uRimV: shared.uRimV, uSunCol: shared.uSunCol, uRimCol: shared.uRimCol,
  };
  if (shared.lite && shared.renderer) return liteMaterial(p, U);
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: p.roughness, metalness: 0, side: THREE.DoubleSide,
    sheen: p.sheen, sheenColor: C(p.sheenColor), sheenRoughness: p.sheenRoughness,
    clearcoat: p.clearcoat, clearcoatRoughness: 0.35,
  });
  m.userData.uniforms = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 aUV; attribute float aSeed; varying vec2 vOUV; varying float vSeed;
uniform float uTime, uWind, uWindAmt;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vOUV = aUV; vSeed = aSeed;
{ float wu = clamp(aUV.x,0.,1.); float ws = uWind*uWindAmt*wu*wu;
  transformed.y += sin(uTime*1.3 + aSeed*40.)*ws;
  transformed.x += sin(uTime*0.9 + aSeed*23.)*ws*0.6; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('void main() {', 'void main() {\n' + FRAG_MAIN)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= oCol;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = oPerturb(-vViewPosition, normal, oH*uBump*0.004);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += uGlow * (oVein*uGlowVein + pow(1.-oU,3.)*uGlowBase + oSp*uGlowSpot);`)
      .replace('#include <opaque_fragment>', `{ vec3 tl = uSunCol*pow(max(dot(-normal,uSunV),0.),1.2) + uRimCol*pow(max(dot(-normal,uRimV),0.),1.2);
  outgoingLight += diffuseColor.rgb * uTransCol * tl * uTrans * (1.-0.45*oVein); }
#include <opaque_fragment>`);
  };
  return m;
}

// ---------------------------------------------------------------------------------------------
// Mobile tier. The desktop material computes the whole pattern stack for every pixel of every frame,
// which is what a phone cannot afford. Here the same pattern code is run ONCE per material into a small
// texture (4 variants stacked in rows, so leaves do not all look identical), and the runtime shader
// only reads it. Also: no clear-coat or sheen, no vein relief, and a cheap built-in shading toward the
// leaf base that stands in for screen-space ambient occlusion.
const BAKE_W = 256, BAKE_ROW = 96, BAKE_ROWS = 4, BAKE_KEEP = 32;
const bakeCache = new Map();
let bakeScene = null, bakeCam = null, bakeMesh = null;
function bakePattern(p, U) {
  const key = JSON.stringify(p);
  if (bakeCache.has(key)) { const rt = bakeCache.get(key); bakeCache.delete(key); bakeCache.set(key, rt); return rt.texture; }
  if (!bakeScene) {
    bakeScene = new THREE.Scene(); bakeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    bakeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); bakeMesh.frustumCulled = false; bakeScene.add(bakeMesh);
  }
  const rt = new THREE.WebGLRenderTarget(BAKE_W, BAKE_ROW * BAKE_ROWS, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: "varying vec2 vB; void main(){ vB = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: FRAG_PARS.replace("varying vec2 vOUV; varying float vSeed;", "vec2 vOUV; float vSeed; varying vec2 vB;") + `
void main(){
  float fy = vB.y * ${BAKE_ROWS}.0;
  vOUV = vec2(vB.x, (fract(fy) - 0.5) / 0.44);   // v = -1..1 sits inside each row with a small margin
  vSeed = floor(fy) * 0.25 + 0.13;
  ` + FRAG_MAIN.replace("if(!gl_FrontFacing) oCol = mix(oCol, uBack, uBackAmt);", "") + `
  float e = oVein*uGlowVein + pow(1.-oU,3.)*uGlowBase + oSp*uGlowSpot;
  gl_FragColor = vec4(sqrt(max(oCol, 0.)), clamp(e * 0.5, 0., 1.)); // colour stored gamma-2, glow in alpha
}`,
  });
  const R = shared.renderer, prev = R.getRenderTarget();
  bakeMesh.material = mat; R.setRenderTarget(rt); R.render(bakeScene, bakeCam); R.setRenderTarget(prev);
  mat.dispose();
  bakeCache.set(key, rt);
  if (bakeCache.size > BAKE_KEEP) { const old = bakeCache.keys().next().value; bakeCache.get(old).dispose(); bakeCache.delete(old); }
  return rt.texture;
}

function liteMaterial(p, U) {
  const UL = {
    uBake: { value: bakePattern(p, U) }, uBack: U.uBack, uBackAmt: U.uBackAmt, uTrans: U.uTrans, uTransCol: U.uTransCol, uGlow: U.uGlow,
    uShade: { value: p.mirror ? 0 : 0.38 }, uWind: U.uWind,
    uTime: shared.uTime, uWindAmt: shared.uWindAmt, uSunV: shared.uSunV, uRimV: shared.uRimV, uSunCol: shared.uSunCol, uRimCol: shared.uRimCol,
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: p.roughness, metalness: 0, side: THREE.DoubleSide });
  m.userData.uniforms = UL;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, UL);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>
attribute vec2 aUV; attribute float aSeed; varying vec2 vOUV; varying float vSeed;
uniform float uTime, uWind, uWindAmt;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
vOUV = aUV; vSeed = aSeed;
{ float wu = clamp(aUV.x,0.,1.); float ws = uWind*uWindAmt*wu*wu;
  transformed.y += sin(uTime*1.3 + aSeed*40.)*ws;
  transformed.x += sin(uTime*0.9 + aSeed*23.)*ws*0.6; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec2 vOUV; varying float vSeed;
uniform sampler2D uBake; uniform vec3 uBack, uTransCol, uGlow, uSunV, uRimV, uSunCol, uRimCol;
uniform float uBackAmt, uTrans, uShade;`)
      .replace("void main() {", `void main() {
float oU = clamp(vOUV.x, 0., 1.);
float oRow = floor(fract(vSeed * 7.31) * ${BAKE_ROWS}.0);
vec4 oBk = texture2D(uBake, vec2(oU, (oRow + 0.5 + clamp(vOUV.y, -1., 1.) * 0.44) / ${BAKE_ROWS}.0));
vec3 oCol = oBk.rgb * oBk.rgb;
if(!gl_FrontFacing) oCol = mix(oCol, uBack, uBackAmt);
oCol *= mix(1. - uShade, 1., smoothstep(0., 0.55, oU)); // darker toward the base: stand-in for ambient occlusion`)
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= oCol;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += uGlow * oBk.a * 2.;")
      .replace("#include <opaque_fragment>", `{ vec3 tl = uSunCol*max(dot(-normal,uSunV),0.) + uRimCol*max(dot(-normal,uRimV),0.);
  outgoingLight += diffuseColor.rgb * uTransCol * tl * uTrans; }
#include <opaque_fragment>`);
  };
  return m;
}

// ---------------------------------------------------------------------------------------------
// Collects instances (matrix, tint, seed) and bakes them into one InstancedMesh.
const WHITE = new THREE.Color(1, 1, 1);
export class Inst {
  constructor(geom, mat) { this.geom = geom; this.mat = mat; this.m = []; this.c = []; this.s = []; }
  add(matrix, seed = 0, color = WHITE) { this.m.push(matrix.clone()); this.c.push(color.clone()); this.s.push(seed); }
  build() {
    if (!this.m.length) return null;
    const mesh = new THREE.InstancedMesh(this.geom, this.mat, this.m.length);
    this.m.forEach((mx, i) => { mesh.setMatrixAt(i, mx); mesh.setColorAt(i, this.c[i]); });
    this.geom.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(this.s), 1));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }
}

// Matrix for an organ whose length axis (+Z) points along `dir`, face (+Y) as close to `up` as possible.
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
export function organMatrix(pos, dir, up, scale, out = new THREE.Matrix4()) {
  _z.copy(dir).normalize();
  _x.crossVectors(up, _z);
  if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
  _x.normalize();
  _y.crossVectors(_z, _x);
  out.makeBasis(_x, _y, _z);
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  out.scale(new THREE.Vector3(s[0], s[1], s[2]));
  out.setPosition(pos);
  return out;
}
