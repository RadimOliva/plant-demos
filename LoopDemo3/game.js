// Loop Demo 3: one plant, one plain light. Hold the light button to grow; slide it up for more intensity.
// Intensity only changes HOW the plant grows (leggy at the bottom, bushy at the top). What has grown stays as it is.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { shared, mulberry32, bladeGeometry, organMaterial, organMatrix } from '../Lab/organs.js';

// ------------------------------------------------------------------------------------------------
// TUNING. Every number worth arguing about lives here. Distances are in scene units (pot is ~0.9 wide).
// The ones listed in SETTINGS further down can be changed live from the settings menu (top left).
const T = {
  // the light
  budget: 75,         // seconds of held light one plant gets. Maturity is the share of it used, at any intensity.
  smooth: 0.25,       // the slider is averaged over about this long before growth sees it (s), so thumb jitter does not show
  // what intensity does, as [low, middle, high]; anything in between is a straight blend
  segLen: [1.8, 1, 0.6],     // stem segment length (x)
  rate: [1.8, 1, 0.6],       // how fast tips extend (x)
  branch: [0.05, 0.2, 0.45], // chance of a side shoot per node
  leafSize: [0.6, 1, 1.5],   // leaf size (x)
  leafP: [0.6, 1, 1],        // chance that a node carries a leaf at all
  thick: [0.7, 1, 1.4],      // stem thickness (x)
  flop: [1.8, 1, 0.5],       // how much stems wander (x)
  bloom: [0, 0.5, 1],        // how readily it blooms (x bloomP and crownP)
  // fast feedback, before any structure has grown
  feel: 0.06,         // how quickly leaves and tips answer the light (s)
  tilt: 0.5,          // how far leaves lift toward the lamp at full intensity
  tipGlow: 1.0,       // how much growing tips brighten at full intensity
  // the lamp: one point above the plant, shining straight down
  lampMin: 4.2,       // lowest the lamp hangs (scene height)
  lampGap: 1.9,       // it rises to stay at least this far above the top of the plant
  lampBright: 1.3,    // how bright the lit plant looks at full intensity
  // growth
  speed: 0.045,       // shoot length per second of light at middle intensity
  internode: 0.1,     // stem segment length at middle intensity
  apical: 0.1,        // a side bud wakes once the tip has grown this far past it
  branchFall: 0.7,    // side shoot chance is multiplied by this for each branch order (limbs branch less than the trunk)
  leafRate: 0.5,      // how fast a leaf opens
  bloomP: 0.12,       // chance of a bloom at a new node at full intensity
  crownP: 0.6,        // chance that a finished branch ends in a large bloom at full intensity
  bloomRate: 0.14,    // how fast a bloom opens
  step: 0.035,        // stem polyline step
  trunkLen: 1.9,      // sets how long side branches get; the trunk itself grows for as long as there is light
  rTip: 0.005, rK: 0.0095,
  maxBranches: 260,
  // pruning
  regrowAgain: 0.05,  // chance of new shoots when regrowth from an earlier cut is cut again (a first cut always regrows)
  bite: 13,           // shears radius (screen px)
  cutThrough: true,   // true: cut every branch under the shears, even hidden ones
  tremor: 3,          // resting hand wobble (px)
  shakeGain: 0.12, shakeMax: 26, shakeDecay: 0.3, // extra wobble from moving the mouse
};

const POT = { soilY: 0.6, soilR: 0.41 };
const UP = new THREE.Vector3(0, 1, 0);
const sstep = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp;
const $ = (id) => document.getElementById(id);
// Quality tier, as in the Lab bench (Lab/LOG.md, entry 06). Phones get "mobile": leaf patterns painted once into textures instead of
// computed per pixel, no screen-wide passes (occlusion, bloom, vignette, grain), plain soft shadows, pixel ratio capped at 1.5.
// Force either with ?tier=mobile or ?tier=desktop.
const MOBILE = (() => { const t = new URLSearchParams(location.search).get('tier'); return t === 'mobile' || (t !== 'desktop' && /Android|iPhone|iPad/.test(navigator.userAgent)); })();
const MAX_DPR = MOBILE ? 1.5 : 2;

// ------------------------------------------------------------------------------------------------
// Stage (trimmed copy of the Lab bench, dusk rig so the lamp reads clearly)
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = MOBILE ? THREE.PCFShadowMap : THREE.VSMShadowMap;
document.body.prepend(renderer.domElement);
shared.renderer = renderer; shared.lite = MOBILE; // must be set before any organ material is made

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.3, 40);
camera.position.set(1.9, 2.1, 6.1);
scene.add(camera);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.05, 0); controls.enableDamping = true; controls.enablePan = false;
controls.minDistance = 1.0; controls.maxDistance = 18;
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const ENV = 0.3;

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }));
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, 4, 4);
gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 16 });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
if (gtao.normalMaterial) gtao.normalMaterial.side = THREE.DoubleSide;
composer.addPass(gtao);
composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.4, 0.75, 1.0));
composer.addPass(new OutputPass());
const finalPass = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.5 }, uGrain: { value: 0.022 }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uGrain, uT; varying vec2 vUv;
    float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    void main(){ vec4 c=texture2D(tDiffuse,vUv); vec2 d=vUv-.5; c.rgb*=1.-uVig*dot(d,d)*1.5;
      c.rgb+=(h(vUv*913.+uT)-.5)*uGrain; gl_FragColor=c; }`,
});
composer.addPass(finalPass);
// three r160 quirk (see Lab/bench.js): hide the texture background during the AO normal pass
{
  const ov = gtao.overrideVisibility.bind(gtao), rv = gtao.restoreVisibility.bind(gtao);
  let saved = null;
  gtao.overrideVisibility = () => { ov(); saved = scene.background; scene.background = null; };
  gtao.restoreVisibility = () => { rv(); scene.background = saved; };
}

const LIGHT_AIM = new THREE.Vector3(0, 1.75, 0);
const key = new THREE.DirectionalLight('#cfe0ff', 2.6), rim = new THREE.DirectionalLight('#ffa46e', 2.0), hemi = new THREE.HemisphereLight('#5c8c9c', '#161d22', 1.3);
key.position.set(3, 6, 3.5).add(LIGHT_AIM); rim.position.set(-4, 2.5, -3.5).add(LIGHT_AIM);
key.target.position.copy(LIGHT_AIM); rim.target.position.copy(LIGHT_AIM);
key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 5.5, bottom: -3.5, near: 0.5, far: 25 });
key.shadow.camera.updateProjectionMatrix();
key.shadow.bias = -0.0003; key.shadow.normalBias = 0.03; key.shadow.radius = MOBILE ? 2.5 : 9; key.shadow.blurSamples = 20;
scene.add(key, key.target, rim, rim.target, hemi);

// the lamp: a single plain white light overhead, shining straight down.
const LAMP = new THREE.Vector3(0, T.lampMin, 0), DOWN = new THREE.Vector3(0, -1, 0);
const lamp = new THREE.SpotLight('#ffffff', 0, 0, 0.8, 0.7, 2);
const bulbMat = new THREE.MeshBasicMaterial({ color: '#222222' });
const lampRig = new THREE.Group();
{
  lamp.target.position.set(0, -1, 0);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), bulbMat);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.2, 32, 1, true), new THREE.MeshStandardMaterial({ color: '#20272c', roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide, envMapIntensity: ENV }));
  shade.position.y = 0.09;
  lampRig.add(lamp, lamp.target, bulb, shade); lampRig.position.copy(LAMP); scene.add(lampRig);
}

{
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const x = c.getContext('2d');
  const lg = x.createLinearGradient(0, 0, 0, 512); lg.addColorStop(0, '#2c4048'); lg.addColorStop(1, '#0e161a');
  x.fillStyle = lg; x.fillRect(0, 0, 512, 512);
  const rg = x.createRadialGradient(256, 215, 0, 256, 215, 330); rg.addColorStop(0, 'rgba(120,175,185,0.4)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = rg; x.fillRect(0, 0, 512, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.45 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const soilMat = new THREE.MeshStandardMaterial({ color: '#3a2c22', roughness: 1 });
{
  const pr = [[0, 0], [0.3, 0], [0.335, 0.03], [0.45, 0.6], [0.475, 0.63], [0.48, 0.69], [0.455, 0.71], [0.43, 0.69], [0.425, 0.6], [0.41, 0.58]];
  const pot = new THREE.Mesh(new THREE.LatheGeometry(pr.map((p) => new THREE.Vector2(p[0], p[1])), 64),
    new THREE.MeshPhysicalMaterial({ color: '#59646e', roughness: 0.55, clearcoat: MOBILE ? 0 : 0.5, clearcoatRoughness: 0.4, envMapIntensity: ENV }));
  pot.castShadow = pot.receiveShadow = true; scene.add(pot);
  const sg = new THREE.CircleGeometry(POT.soilR + 0.02, 48); sg.rotateX(-Math.PI / 2);
  const soil = new THREE.Mesh(sg, soilMat); soil.position.y = POT.soilY; soil.receiveShadow = true; scene.add(soil);
  const rnd = mulberry32(77), n = 260;
  const grit = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: ENV }), n);
  const mx = new THREE.Matrix4(), qd = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(rnd()) * POT.soilR, a = rnd() * 6.283, s = 0.012 + rnd() * 0.022;
    e.set(rnd() * 6, rnd() * 6, rnd() * 6); qd.setFromEuler(e);
    mx.compose(new THREE.Vector3(Math.cos(a) * r, POT.soilY + s * 0.3, Math.sin(a) * r), qd, new THREE.Vector3(s, s * 0.6, s));
    grit.setMatrixAt(i, mx);
    grit.setColorAt(i, c.setHSL(0.07 + rnd() * 0.04, 0.12 + rnd() * 0.15, 0.12 + rnd() * 0.3));
  }
  grit.castShadow = grit.receiveShadow = true; scene.add(grit);
}

// ------------------------------------------------------------------------------------------------
// The plant: the yellow "Sunbloom" from Loop Demo 2, on its own. No blending with other strains.
//   HAB    how shoots grow: lenMul = branch length by order (trunk, limb, twig, twiglet), up = pull upward by order,
//          angle = how far side shoots lean out
const HAB = { wander: 0.09, up: [0.06, 0.02, 0.02, 0.01], angle: [0.8, 0.4], lenMul: [0.75, 0.9, 0.9, 0.9], leafSize: 0.25 };
const WOOD = new THREE.Color('#6b5330'), SHOOT = new THREE.Color('#b4c658'), PETAL = new THREE.Color('#ffd24a');
const PETAL_CORE = PETAL.clone().lerp(new THREE.Color(1, 1, 1), 0.4).multiplyScalar(2.6);
const LEAF = {
  mat: organMaterial({ base: '#3f6a1a', tip: '#b9d048', gradPow: 0.8, back: '#a09a48', backAmt: 0.35, edge: '#2c4a14', edgeAmt: 0.4, edgeW: 0.1,
    veinCol: '#fff4b0', vein: 0.5, veinN: 8, veinAng: 0.6, veinNet: 0.25, netScale: [20, 9], centre: 0.22, centreCol: '#e8e070',
    trans: 0.9, transCol: '#e0f078', glow: '#ffe14a', glowVein: 0.25, wind: 0.03, roughness: 0.5, clearcoat: 0.1 }),
  geo: bladeGeometry({ L: 1, W: 0.44, a: 0.95, b: 0.45, fold: 0.15, ruffle: 0.01, ruffleFreq: 3, lift: 0.3, droop: 0.3, cordate: 0, teeth: 0, teethN: 9, petiole: 0.22, nu: 36, nv: 6 }),
};
LEAF.mat.envMapIntensity = ENV;
// Leaf colour by intensity, as a tint on top of the leaf material: washed out at low light, deep green at high.
const PALE = new THREE.Color(1.5, 1.3, 1.9), RICH = new THREE.Color(0.8, 0.95, 0.55);
// Stems: one white material, the colour comes per vertex.
const barkMat = organMaterial({ base: '#ffffff', tip: '#ffffff', gradPow: 1, mirror: 1, veinN: 0, roughness: 0.75, bump: 2 });
barkMat.vertexColors = true; barkMat.envMapIntensity = ENV;
// Blooms: white petals tinted per bloom, and a small glowing heart that the bloom pass picks up.
const petalGeo = bladeGeometry({ L: 1, W: 0.3, a: 0.85, b: 0.7, fold: 0.35, lift: 0.15, droop: 0.6, ruffle: 0.02, ruffleFreq: 3, nu: 14, nv: 4 });
const petalMat = organMaterial({ base: '#b8b8b8', tip: '#ffffff', gradPow: 0.6, back: '#ffffff', veinCol: '#ffffff', vein: 0.3, veinN: 6, veinAng: 0.25,
  trans: 1, transCol: '#ffffff', wind: 0.02, roughness: 0.4 });
petalMat.envMapIntensity = ENV;
const coreGeo = new THREE.SphereGeometry(1, 10, 8), coreMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

const RAD = 7, RING = RAD + 1, COS = [], SIN = [];
for (let j = 0; j <= RAD; j++) { COS.push(Math.cos((j / RAD) * Math.PI * 2)); SIN.push(Math.sin((j / RAD) * Math.PI * 2)); }
const YOUNG = new THREE.Color('#e9f3c4'), BURNT = new THREE.Color('#2e1a0c'), WHITE = new THREE.Color(1, 1, 1);

// One tube mesh for all stems, one instanced mesh per leaf bucket, and two instanced meshes for blooms.
class PlantMesh {
  constructor(maxPts, maxBranches, maxLeaves) {
    this.maxV = maxPts * RING + maxBranches; this.maxLeaves = maxLeaves; this.maxFlowers = Math.min(500, maxLeaves);
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.maxV * 3); this.nor = new Float32Array(this.maxV * 3); this.uv = new Float32Array(this.maxV * 2); this.col = new Float32Array(this.maxV * 3);
    this.idx = new Uint32Array(maxPts * RAD * 6 + maxBranches * RAD * 3);
    for (const [name, arr, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['aUV', this.uv, 2], ['color', this.col, 3]]) {
      const a = new THREE.BufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a);
    }
    g.setIndex(new THREE.BufferAttribute(this.idx, 1)); g.index.setUsage(THREE.DynamicDrawUsage);
    this.tube = new THREE.Mesh(g, barkMat); this.tube.castShadow = this.tube.receiveShadow = true; this.tube.frustumCulled = false;
    this.group = new THREE.Group(); this.group.add(this.tube);
    this.lm = new Map(); this.petals = null; this.cores = null; this.leafCount = 0;
  }
  inst(geo, mat, n, shadow = true) {
    const g = geo.clone(), m = new THREE.InstancedMesh(g, mat, n);
    m.seeds = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('aSeed', m.seeds);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    m.castShadow = m.receiveShadow = shadow; m.frustumCulled = false; m.count = 0; m.n = 0; m.cap = n;
    this.group.add(m);
    return m;
  }
  put(m, matrix, color, seed) {
    if (m.n >= m.cap) return;
    m.setMatrixAt(m.n, matrix); m.setColorAt(m.n, color); m.seeds.array[m.n] = seed; m.n++;
  }
  update(list) {
    const P = this.pos, N = this.nor, U = this.uv, C = this.col, I = this.idx;
    let v = 0, ii = 0, li = 0;
    const glow = this.live ? sim.glow * T.tipGlow : 0, tilt = this.live ? sim.glow * T.tilt : 0; // only the living plant answers the light
    for (const m of this.lm.values()) m.n = 0;
    if (this.petals) this.petals.n = this.cores.n = 0;
    for (const b of list) {
      const n = b.pts.length;
      if (b.len < 1e-4 || v + n * RING + 1 > this.maxV) continue;
      const start = v;
      for (let i = 0; i < n; i++) {
        tT.subVectors(b.pts[Math.min(i + 1, n - 1)], b.pts[Math.max(i - 1, 0)]);
        if (tT.lengthSq() < 1e-10) tT.copy(i > 0 ? pT : b.dir);
        tT.normalize();
        if (i === 0) { ax.set(Math.abs(tT.x) < 0.9 ? 1 : 0, 0, Math.abs(tT.x) < 0.9 ? 0 : 1); tN.crossVectors(tT, ax).normalize(); }
        else {
          ax.crossVectors(pT, tT); const s = ax.length();
          if (s > 1e-6) tN.applyAxisAngle(ax.multiplyScalar(1 / s), Math.asin(Math.min(1, s)));
          tN.addScaledVector(tT, -tN.dot(tT)).normalize();
        }
        tB.crossVectors(tT, tN);
        const r = i === n - 1 && !b.dead ? 0.0035 : b.r[i], p = b.pts[i];
        const cu = 1 - sstep(r, 0.007, 0.026); // thin = fresh shoot, thick = wood
        const hot = b.dead || b.done ? 0 : glow * clamp(1 - (b.len - b.s[i]) / 0.14, 0, 1); // growing tips brighten with the light
        const cr = WOOD.r + (SHOOT.r - WOOD.r) * cu + hot * 1.6, cg = WOOD.g + (SHOOT.g - WOOD.g) * cu + hot * 1.4, cb = WOOD.b + (SHOOT.b - WOOD.b) * cu + hot * 0.5;
        for (let j = 0; j <= RAD; j++) {
          const dx = tN.x * COS[j] + tB.x * SIN[j], dy = tN.y * COS[j] + tB.y * SIN[j], dz = tN.z * COS[j] + tB.z * SIN[j];
          P[v * 3] = p.x + dx * r; P[v * 3 + 1] = p.y + dy * r; P[v * 3 + 2] = p.z + dz * r;
          N[v * 3] = dx; N[v * 3 + 1] = dy; N[v * 3 + 2] = dz;
          C[v * 3] = cr; C[v * 3 + 1] = cg; C[v * 3 + 2] = cb;
          U[v * 2] = cu; U[v * 2 + 1] = (j / RAD) * 2 - 1; v++;
        }
        pT.copy(tT);
      }
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < RAD; j++) {
        const a = start + i * RING + j, c = a + RING;
        I[ii++] = a; I[ii++] = a + 1; I[ii++] = c; I[ii++] = a + 1; I[ii++] = c + 1; I[ii++] = c;
      }
      const last = b.pts[n - 1], ringStart = start + (n - 1) * RING; // end cap
      P[v * 3] = last.x; P[v * 3 + 1] = last.y; P[v * 3 + 2] = last.z; N[v * 3] = tT.x; N[v * 3 + 1] = tT.y; N[v * 3 + 2] = tT.z;
      C[v * 3] = C[v * 3 - 3]; C[v * 3 + 1] = C[v * 3 - 2]; C[v * 3 + 2] = C[v * 3 - 1];
      U[v * 2] = U[(v - 1) * 2]; U[v * 2 + 1] = 0;
      for (let j = 0; j < RAD; j++) { I[ii++] = v; I[ii++] = ringStart + j; I[ii++] = ringStart + j + 1; }
      v++;
      for (const nd of b.nodes) {
        const lf = nd.leaf, fl = nd.flower;
        if (lf) {
          const e = lf.g * lf.g * (3 - 2 * lf.g);
          const sc = lf.size * e * (1 - sstep(nd.r, 0.028, 0.045)) * (1 - 0.4 * lf.burn); // old thick wood sheds its leaves
          if (sc >= 0.004) {
            let m = this.lm.get(lf.bk);
            if (!m) { m = this.inst(lf.bk.geo, lf.bk.mat, this.maxLeaves); this.lm.set(lf.bk, m); }
            _p.copy(nd.pos).addScaledVector(nd.side, nd.r * 0.7);
            _d.copy(nd.side).multiplyScalar(0.85).addScaledVector(nd.dir, 0.5); _d.y += 0.1 - 0.6 * lf.burn + tilt; // leaves lift toward the lamp while it is on
            _u.copy(UP).addScaledVector(_c.crossVectors(_d, UP), lf.roll);
            _col.copy(YOUNG).lerp(WHITE, e).multiplyScalar(lf.tint).multiply(lf.col).lerp(BURNT, lf.burn * 0.92);
            this.put(m, organMatrix(_p, _d, _u, sc, _m), _col, lf.seed); li++;
          }
        }
        if (fl && fl.g > 0.03) {
          if (!this.petals) { this.petals = this.inst(petalGeo, petalMat, this.maxFlowers * 6); this.cores = this.inst(coreGeo, coreMat, this.maxFlowers, false); }
          const e = fl.g * fl.g * (3 - 2 * fl.g), wilt = lf ? lf.burn : (b.burn || 0), sc = fl.size * (0.25 + 0.75 * e) * (1 - 0.5 * wilt);
          if (fl.terminal) _fa.copy(nd.dir); else _fa.copy(nd.side).multiplyScalar(0.75).add(UP).normalize();
          _fp.copy(nd.pos).addScaledVector(fl.terminal ? nd.dir : nd.side, nd.r).addScaledVector(_fa, sc * 0.12);
          const open = (0.12 + (fl.open - 0.12) * e) * (1 + 0.5 * wilt);
          _col.copy(fl.col).lerp(BURNT, wilt * 0.9);
          for (let k = 0; k < fl.n; k++) {
            sideOf(_fa, fl.seed * 6.283 + (k / fl.n) * 6.283, _fr);
            _fd.copy(_fa).multiplyScalar(Math.cos(open)).addScaledVector(_fr, Math.sin(open));
            this.put(this.petals, organMatrix(_fp, _fd, _fa, sc, _m), _col, fl.seed + k * 0.13);
          }
          _col.copy(fl.core).multiplyScalar(e * (1 - wilt));
          const cs = sc * 0.13;
          this.put(this.cores, _m.makeScale(cs, cs, cs).setPosition(_fp.addScaledVector(_fa, cs * 0.6)), _col, 0);
        }
      }
    }
    this.geo.setDrawRange(0, ii);
    for (const k of ['position', 'normal', 'aUV', 'color']) this.geo.attributes[k].needsUpdate = true;
    this.geo.index.needsUpdate = true;
    for (const m of [...this.lm.values(), this.petals, this.cores]) {
      if (!m) continue;
      m.count = m.n; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = m.seeds.needsUpdate = true;
    }
    this.leafCount = li;
  }
  dispose() {
    this.geo.dispose();
    for (const m of [...this.lm.values(), this.petals, this.cores]) if (m) { m.geometry.dispose(); m.dispose(); }
  }
}
const tT = new THREE.Vector3(), tN = new THREE.Vector3(), tB = new THREE.Vector3(), pT = new THREE.Vector3(), ax = new THREE.Vector3();
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _c = new THREE.Vector3(), _w = new THREE.Vector3();
const _fa = new THREE.Vector3(), _fp = new THREE.Vector3(), _fr = new THREE.Vector3(), _fd = new THREE.Vector3();
const _m = new THREE.Matrix4(), _col = new THREE.Color(), _v4 = new THREE.Vector4();
const plantMesh = new PlantMesh(14000, T.maxBranches + 40, 3200);
plantMesh.live = true;
scene.add(plantMesh.group);

// ------------------------------------------------------------------------------------------------
// Plant simulation. A branch is a polyline that only ever gets longer at its tip. Nodes along it carry
// a leaf, maybe a bloom, and a dormant bud. Buds wake once the tip has moved on (or the tip is cut off).
// Nothing happens while the light is off: no growth and no decay.
const sim = { seed: 1, rnd: Math.random, branches: [], root: null, time: 0, dirty: true, prune: false,
  held: false,   // the light button is down
  I: 0,          // where the slider sits: 0 at the bottom, 1 at the top
  Is: 0,         // the same, averaged over T.smooth. This is what growth uses.
  glow: 0,       // the fast visual answer to the light: 0 dark, up to 1 lit at full intensity
  used: 0,       // seconds of light used so far
  height: 0 };
const maturity = () => clamp(sim.used / T.budget, 0, 1);
const lit = () => sim.held && sim.used < T.budget;
const byLight = (a, x) => (x < 0.5 ? a[0] + (a[1] - a[0]) * x * 2 : a[1] + (a[2] - a[1]) * (x * 2 - 1));
let G = null; // growing style at the current intensity: applies to whatever is made right now
let Q = null; // what a stretch of stem grown right now remembers: { k: thickness }
function setStyle(x) {
  G = { x, seg: byLight(T.segLen, x), rate: byLight(T.rate, x), branch: byLight(T.branch, x), leafSize: byLight(T.leafSize, x),
    leafP: byLight(T.leafP, x), flop: byLight(T.flop, x), bloom: byLight(T.bloom, x) };
  const k = byLight(T.thick, x);
  if (!Q || Q.k !== k) Q = { k };
}
function makeBranch(parent, attachS, origin, dir, order, maxLen) {
  const b = { parent, attachS, order, maxLen, pts: [origin.clone(), origin.clone()], s: [0, 0], r: [0, 0], q: [Q, Q], dir: dir.clone().normalize(), len: 0,
    prog: 0, // 0..1+: how much of its allotted length is used up. Length per unit of progress depends on the light mix.
    nodes: [], children: [], nextNode: 0.05 + 0.05 * sim.rnd(), az: sim.rnd() * 6.283, dead: false, done: false, stalled: false, burn: 0, bare: 0,
    pruned: parent ? parent.pruned : 0, // how many times this spot has been cut; regrowth inherits it
    load: 0 };
  if (parent) parent.children.push(b);
  sim.branches.push(b);
  return b;
}
function sideOf(dir, az, out) {
  _c.set(Math.abs(dir.y) < 0.9 ? 0 : 1, Math.abs(dir.y) < 0.9 ? 1 : 0, 0);
  _u.crossVectors(dir, _c).normalize(); _w.crossVectors(dir, _u);
  return out.copy(_u).multiplyScalar(Math.cos(az)).addScaledVector(_w, Math.sin(az));
}
function makeFlower(terminal) {
  const rnd = sim.rnd;
  return { g: 0, terminal, size: (terminal ? 0.19 : 0.115) * (0.85 + 0.3 * rnd()), n: 5 + (rnd() < 0.4 ? 1 : 0), seed: rnd(), open: 0.95 + 0.3 * rnd(),
    col: PETAL, core: PETAL_CORE };
}
function addNode(b) {
  const rnd = sim.rnd, tip = b.pts[b.pts.length - 1], x = G.x;
  b.az += 2.4 + (rnd() - 0.5) * 0.5;
  const nd = { s: b.len, p: b.prog, pos: tip.clone(), dir: b.dir.clone(), side: sideOf(b.dir, b.az, new THREE.Vector3()), r: T.rTip, bud: 0, budT: 0, sprouted: false, leader: false,
    leaf: rnd() < G.leafP ? { g: 0, bk: LEAF, size: HAB.leafSize * G.leafSize * (0.8 + 0.4 * rnd()) * (b.order === 3 ? 0.85 : 1), burn: 0, seed: rnd(), roll: (rnd() - 0.5) * 0.6, tint: 0.88 + 0.2 * rnd(),
      col: x < 0.5 ? PALE.clone().lerp(WHITE, x * 2) : WHITE.clone().lerp(RICH, x * 2 - 1) } : null,
    flower: b.len > 0.2 && rnd() < T.bloomP * G.bloom ? makeFlower(false) : null };
  if (b.order < 3 && b.len > 0.12 && rnd() < G.branch * T.branchFall ** b.order) nd.bud = 1;
  b.nodes.push(nd);
  b.nextNode = b.len + T.internode * G.seg * (0.85 + 0.3 * rnd());
}
function steer(b) {
  const rnd = sim.rnd, w = HAB.wander * G.flop * (b.order ? 1 : 0.6) * 2, tip = b.pts[b.pts.length - 1];
  b.dir.x += (rnd() - 0.5) * w; b.dir.y += (rnd() - 0.5) * w + HAB.up[b.order]; b.dir.z += (rnd() - 0.5) * w;
  // keep out of the soil; drooping shoots may hang over the rim, but not into the table
  if (tip.y < (Math.hypot(tip.x, tip.z) < POT.soilR + 0.12 ? POT.soilY + 0.12 : 0.12)) b.dir.y += 0.3;
  b.dir.normalize();
}
function growBranch(b, d) {
  const perLen = 1 / (b.maxLen * HAB.lenMul[b.order] * G.seg); // longer segments also mean a longer branch
  while (d > 1e-7) {
    const n = b.pts.length, room = T.step - (b.len - b.s[n - 2]), step = Math.min(d, room);
    b.pts[n - 1].addScaledVector(b.dir, step); b.len += step; b.s[n - 1] = b.len; b.q[n - 1] = Q; b.prog += step * perLen; d -= step;
    if (b.len >= b.nextNode) addNode(b);
    if (step >= room - 1e-9) { b.pts.push(b.pts[n - 1].clone()); b.s.push(b.len); b.r.push(0); b.q.push(Q); steer(b); }
  }
}
function sprout(b, nd, forced) {
  nd.bud = 0;
  if (sim.branches.length >= T.maxBranches) return;
  const rnd = sim.rnd, ang = forced && nd.leader ? 0.3 + 0.2 * rnd() : HAB.angle[0] + HAB.angle[1] * rnd(), p = Math.min(1, nd.p);
  _d.copy(nd.dir).multiplyScalar(Math.cos(ang)).addScaledVector(nd.side, Math.sin(ang));
  let order, maxLen;
  if (forced) { order = nd.leader ? b.order : Math.min(3, b.order + 1); maxLen = Math.max(0.35, b.maxLen * (1 - p) * (nd.leader ? 0.95 : 0.7)); }
  else { order = b.order + 1; maxLen = b.maxLen * ((b.order ? 0.55 : 0.75) + 0.3 * rnd()) * (1 - 0.3 * p); } // main limbs nearly as long as the trunk's nominal length
  makeBranch(b, nd.s, nd.pos, _d, order, maxLen);
  nd.sprouted = true;
}
function bareNode(b, pos, dir, s) {
  return { s, p: Math.min(1, b.prog), pos, dir, side: sideOf(dir, sim.rnd() * 6.283, new THREE.Vector3()), r: T.rTip, bud: 0, budT: 0, sprouted: false, leader: false, leaf: null, flower: null };
}
// The tip is gone (cut or burnt): wake the top buds. The highest one takes over as the new leader.
function releaseBuds(b) {
  const free = b.nodes.filter((n) => !n.sprouted && n.s > b.len - 0.6);
  if (!free.length && !b.children.length) { // bare stump: push a fresh shoot from the cut
    const n = b.pts.length, dir = new THREE.Vector3().subVectors(b.pts[n - 1], b.pts[Math.max(0, n - 3)]);
    if (dir.lengthSq() < 1e-8) dir.copy(UP);
    dir.normalize();
    const nd = bareNode(b, b.pts[n - 1].clone().addScaledVector(dir, -0.012), dir, Math.max(0, b.len - 0.012));
    b.nodes.push(nd); free.push(nd);
  }
  free.slice(-2).reverse().forEach((n, k) => { n.bud = 2; n.budT = 0.25 + 0.25 * k; n.leader = k === 0; });
}
// A branch that finishes its length may end in a large bloom, more often the stronger the light.
function crown(b) {
  if (b.len < 0.2 || sim.rnd() > T.crownP * G.bloom) return;
  const nd = bareNode(b, b.pts[b.pts.length - 1].clone(), b.dir.clone(), b.len);
  nd.sprouted = true; nd.flower = makeFlower(true);
  b.nodes.push(nd);
}

function newPlant(seed) {
  sim.seed = seed; sim.rnd = mulberry32(seed);
  sim.branches = []; sim.used = 0; sim.height = 0; sim.glow = 0;
  for (const d of debris) { scene.remove(d.g); d.pm.dispose(); }
  debris.length = 0;
  setStyle(0.5); // the seedling itself is a middle-of-the-road sprout
  const rnd = sim.rnd;
  sim.root = makeBranch(null, 0, new THREE.Vector3((rnd() - 0.5) * 0.06, POT.soilY - 0.02, (rnd() - 0.5) * 0.06),
    new THREE.Vector3((rnd() - 0.5) * 0.3, 1, (rnd() - 0.5) * 0.3), 0, T.trunkLen * (0.9 + 0.2 * rnd()));
  growBranch(sim.root, 0.17); // a seedling, so the pot is not empty
  for (const n of sim.root.nodes) { if (n.leaf) n.leaf.g = 0.55; n.flower = null; n.bud = 0; }
  sim.Is = sim.I; setStyle(sim.Is);
  sim.dirty = true;
}

// The light. Growth follows the averaged slider; leaves and tips follow the raw one almost at once.
function stepLight(dt) {
  const on = lit();
  if (on) { sim.Is += (sim.I - sim.Is) * (1 - Math.exp(-dt / Math.max(T.smooth, 1e-3))); setStyle(sim.Is); }
  const want = on ? 0.3 + 0.7 * sim.I : 0;
  let g = sim.glow + (want - sim.glow) * (1 - Math.exp(-dt / Math.max(T.feel, 1e-3)));
  if (Math.abs(g - want) < 1e-3) g = want;
  if (g !== sim.glow) { sim.glow = g; sim.dirty = true; }
}

function stepGrowth(dt) {
  if (!lit()) return; // released means frozen
  sim.used = Math.min(T.budget, sim.used + dt); // maturity: the same per second at any intensity
  for (const b of sim.branches.slice()) {
    if (!b.dead && !b.done) {
      const pr = b.order ? b.prog : 0; // the trunk has no set length: it grows for as long as there is light
      if (pr >= 1) { b.done = true; crown(b); }
      else growBranch(b, T.speed * G.rate * dt * Math.max(0.15, 1 - pr ** 3));
    }
    for (const nd of b.nodes) {
      const lf = nd.leaf, fl = nd.flower;
      if (lf && lf.g < 1) lf.g = Math.min(1, lf.g + dt * T.leafRate);
      if (fl && fl.g < 1) fl.g = Math.min(1, fl.g + dt * T.bloomRate);
      if (nd.bud === 1 && (b.len - nd.s > T.apical || b.dead || b.done)) sprout(b, nd, false);
      else if (nd.bud === 2) { nd.budT -= dt; if (nd.budT <= 0) sprout(b, nd, true); }
    }
  }
  sim.dirty = true;
}

function plantHeight() {
  let top = POT.soilY;
  for (const b of sim.branches) for (const p of b.pts) if (p.y > top) top = p.y;
  return top - POT.soilY;
}

// Wood thickness follows how much plant hangs off it (pipe model), and never shrinks.
function updateRadii() {
  const B = sim.branches;
  for (const b of B) b.load = b.len;
  for (let i = B.length - 1; i >= 0; i--) if (B[i].parent) B[i].parent.load += B[i].load; // children always come after parents
  for (const b of B) {
    const ch = b.children.length > 1 ? b.children.slice().sort((x, y) => y.attachS - x.attachS) : b.children;
    let down = 0, ci = 0, ni = b.nodes.length - 1;
    for (let i = b.pts.length - 1; i >= 0; i--) {
      const s = b.s[i];
      while (ci < ch.length && ch[ci].attachS >= s) down += ch[ci++].load;
      const r = (T.rTip + T.rK * Math.sqrt(Math.max(0, b.len - s) + down)) * b.q[i].k;
      if (r > b.r[i]) b.r[i] = r;
      while (ni >= 0 && b.nodes[ni].s >= s) b.nodes[ni--].r = b.r[i];
    }
  }
}

// ------------------------------------------------------------------------------------------------
// Pruning. The shears cut EVERY branch under their circle, at any depth, so rotate for a clear shot.
// The circle wobbles (hand tremor), more so right after the mouse moved.
const mouse = { x: -999, y: -999, over: false }, tool = { x: 0, y: 0, shake: 0, snip: 0 };
const debris = [];
let hits = [];
const vp = new THREE.Matrix4();

function findCuts(px, py) {
  const W = innerWidth, H = innerHeight, out = [];
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const pxScale = (H / 2) * camera.projectionMatrix.elements[5];
  for (const b of sim.branches) {
    if (b.len < 0.05) continue;
    let best = null, bestD = 1e9, x0 = 0, y0 = 0, ok0 = false;
    for (let i = 0; i < b.pts.length; i++) {
      const p = b.pts[i]; _v4.set(p.x, p.y, p.z, 1).applyMatrix4(vp);
      const ok = _v4.w > 0.05, x1 = (_v4.x / _v4.w * 0.5 + 0.5) * W, y1 = (-_v4.y / _v4.w * 0.5 + 0.5) * H;
      if (i > 0 && ok && ok0) {
        const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
        const t = l2 > 1e-6 ? clamp(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1) : 0;
        const cx = x0 + dx * t, cy = y0 + dy * t, dist = Math.hypot(px - cx, py - cy) - b.r[i] * pxScale / _v4.w;
        if (dist < T.bite && dist < bestD) { bestD = dist; best = { b, s: b.s[i - 1] + (b.s[i] - b.s[i - 1]) * t, x: cx, y: cy, depth: _v4.w }; }
      }
      x0 = x1; y0 = y1; ok0 = ok;
    }
    if (best) { best.s = clamp(best.s, b.parent ? 0.02 : 0.04, b.len - 0.015); out.push(best); }
  }
  if (!T.cutThrough && out.length > 1) return [out.reduce((a, h) => (h.depth < a.depth ? h : a))];
  // a branch already falling with a cut parent does not need its own cut
  return out.filter((h) => { for (let c = h.b; c.parent; c = c.parent) { const ph = out.find((x) => x.b === c.parent); if (ph && ph.s < c.attachS) return false; } return true; });
}
function flatten(b, out = []) { out.push(b); for (const c of b.children) flatten(c, out); return out; }

function cutBranch(b, s) {
  let i = 0; while (i < b.s.length - 2 && b.s[i + 1] <= s) i++;
  const s0 = b.s[i], s1 = b.s[i + 1], t = s1 > s0 ? (s - s0) / (s1 - s0) : 0;
  const cp = b.pts[i].clone().lerp(b.pts[i + 1], t), cr = Math.max(0.004, b.r[i] + (b.r[i + 1] - b.r[i]) * t);
  const frag = { parent: null, attachS: 0, order: b.order, maxLen: b.maxLen, dir: b.dir.clone(), len: b.len - s, dead: b.dead,
    burn: b.burn, q: [b.q[i + 1], ...b.q.slice(i + 1)],
    pts: [cp.clone(), ...b.pts.slice(i + 1)], s: [0, ...b.s.slice(i + 1).map((x) => x - s)], r: [cr, ...b.r.slice(i + 1)],
    nodes: b.nodes.filter((n) => n.s > s), children: b.children.filter((c) => c.attachS > s) };
  b.nodes = b.nodes.filter((n) => n.s <= s); b.children = b.children.filter((c) => c.attachS <= s);
  frag.nodes.forEach((n) => { n.s -= s; }); frag.children.forEach((c) => { c.attachS -= s; c.parent = frag; });
  b.pts = b.pts.slice(0, i + 1); b.pts.push(cp); b.s = b.s.slice(0, i + 1); b.s.push(s); b.r = b.r.slice(0, i + 1); b.r.push(cr);
  b.q = b.q.slice(0, i + 1); b.q.push(frag.q[0]); b.prog *= s / Math.max(b.len, 1e-6);
  b.len = s; b.dead = true; b.burn = 0;
  const gone = new Set(flatten(frag));
  sim.branches = sim.branches.filter((x) => !gone.has(x));
  // A first cut wakes the buds below it. Cutting that regrowth (or the same stub again) nearly always leaves the spot bare.
  b.pruned++;
  if (b.pruned >= 2 && Math.random() >= T.regrowAgain) { for (const n of b.nodes) if (!n.sprouted) n.bud = 0; b.spent = true; }
  else releaseBuds(b);
  // the cut part falls away
  const list = [...gone], pm = new PlantMesh(list.reduce((a, x) => a + x.pts.length, 0) + 2, list.length + 1, list.reduce((a, x) => a + x.nodes.length, 0) + 1);
  pm.update(list);
  const g = new THREE.Group(); g.position.copy(cp); pm.group.position.copy(cp).negate(); g.add(pm.group); scene.add(g);
  debris.push({ g, pm, t: 0, v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.35, (Math.random() - 0.5) * 0.5),
    axis: new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.3, Math.random() - 0.5).normalize(), spin: 1 + Math.random() * 2 });
  sim.dirty = true;
  return list.length;
}
function snip() {
  const cuts = findCuts(tool.x, tool.y);
  tool.snip = 0.18;
  let n = 0;
  for (const h of cuts) if (sim.branches.includes(h.b)) n += cutBranch(h.b, h.s);
  return n;
}
function stepDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.t += dt; d.v.y -= 5 * dt;
    d.g.position.addScaledVector(d.v, dt); d.g.rotateOnAxis(d.axis, d.spin * dt);
    if (d.g.position.y < 0.05) { d.g.position.y = 0.05; d.v.set(0, 0, 0); d.spin = 0; d.t = Math.max(d.t, 1.2); }
    d.g.scale.setScalar(clamp((1.7 - d.t) / 0.5, 0.001, 1));
    if (d.t > 1.7) { scene.remove(d.g); d.pm.dispose(); debris.splice(i, 1); }
  }
}

// ------------------------------------------------------------------------------------------------
// Input
// The light: a round button on a vertical track. Hold it to switch the light on, slide it up for more intensity.
// Letting go switches the light off and leaves the button where it is.
const btnLight = $('btn-light'), btnPrune = $('btn-prune'), track = $('track'), matFill = $('mat-fill'), matPct = $('mat-pct');
function drawLight() {
  track.style.setProperty('--i', sim.I.toFixed(3));
  btnLight.classList.toggle('on', lit());
  btnLight.classList.toggle('spent', sim.used >= T.budget);
}
function drawHud() {
  const pct = Math.floor(maturity() * 100 + 1e-6);
  matFill.style.width = pct + '%'; matPct.textContent = pct + '%';
  drawLight();
}
function lightDown() { sim.held = true; drawLight(); }
function lightUp() { sim.held = false; drawLight(); }
function setIntensity(x) { sim.I = clamp(x, 0, 1); drawLight(); }
{
  let id = null, y0 = 0, i0 = 0;
  btnLight.addEventListener('pointerdown', (e) => {
    e.preventDefault(); id = e.pointerId; y0 = e.clientY; i0 = sim.I;
    try { btnLight.setPointerCapture(id); } catch {}
    lightDown();
  });
  btnLight.addEventListener('pointermove', (e) => { if (e.pointerId === id) setIntensity(i0 + (y0 - e.clientY) / Math.max(1, track.clientHeight - btnLight.offsetHeight)); });
  const end = (e) => { if (e.pointerId === id) { id = null; lightUp(); } };
  btnLight.addEventListener('pointerup', end); btnLight.addEventListener('pointercancel', end); btnLight.addEventListener('lostpointercapture', end);
  btnLight.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('blur', () => { id = null; lightUp(); });
}
function setPrune(on) {
  sim.prune = on; btnPrune.classList.toggle('on', on);
  // while pruning, the left button (or one finger) belongs to the shears; orbit with the right button (or two fingers)
  controls.mouseButtons = { LEFT: on ? null : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: on ? null : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
  renderer.domElement.style.cursor = on ? 'none' : 'grab';
}
function restart() { newPlant(1 + Math.floor(Math.random() * 99999)); setPrune(false); hudT = 0; }
btnPrune.onclick = () => setPrune(!sim.prune);
$('btn-reset').onclick = restart;
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return; // the settings sliders use the same keys
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) lightDown(); }
  else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') { e.preventDefault(); setIntensity(sim.I + (e.code === 'ArrowUp' ? 0.05 : -0.05)); }
  else if (e.repeat) return;
  else if (e.key === 'p' || e.key === 'P') setPrune(!sim.prune);
  else if (e.key === 'r' || e.key === 'R') restart();
});
addEventListener('keyup', (e) => { if (e.code === 'Space') lightUp(); });
addEventListener('pointermove', (e) => {
  if (mouse.x > -900) tool.shake = Math.min(T.shakeMax, tool.shake + Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y) * T.shakeGain);
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.over = e.target === renderer.domElement;
});
renderer.domElement.addEventListener('pointerdown', (e) => { if (sim.prune && e.button === 0) { mouse.x = e.clientX; mouse.y = e.clientY; placeTool(); snip(); } });
renderer.domElement.addEventListener('pointerleave', () => { mouse.over = false; });

// ------------------------------------------------------------------------------------------------
// Settings menu: the core tuning values, changeable while the demo runs. Changes apply to new growth only and are kept
// in this browser (localStorage) until "Reset to defaults". A row without numbers is a heading; a value that is a
// [low, middle, high] list gets one slider for each.
const SETTINGS = [
  ['Light and pace'],
  ['budget', 'Light per plant (s)', 20, 180, 1],
  ['speed', 'Growth speed', 0.01, 0.2, 0.005],
  ['smooth', 'Slider averaging (s)', 0, 1, 0.05],
  ['What intensity does'],
  ['segLen', 'Stem segment length ×', 0.2, 3, 0.05],
  ['rate', 'Growth speed ×', 0.2, 3, 0.05],
  ['branch', 'Branching chance per node', 0, 1, 0.01],
  ['leafSize', 'Leaf size ×', 0.2, 2.5, 0.05],
  ['leafP', 'Leaf chance per node', 0, 1, 0.05],
  ['thick', 'Stem thickness ×', 0.3, 2.5, 0.05],
  ['flop', 'Stem wobble ×', 0, 3, 0.05],
  ['bloom', 'Blooming ×', 0, 2, 0.05],
  ['Plant'],
  ['internode', 'Segment length (base)', 0.04, 0.3, 0.01],
  ['apical', 'Side shoot delay (length)', 0, 0.5, 0.01],
  ['branchFall', 'Branching falloff per order', 0, 1, 0.05],
  ['leafRate', 'Leaf opening speed', 0.1, 2, 0.05],
  ['Feedback'],
  ['feel', 'Response time (s)', 0.01, 0.5, 0.01],
  ['tilt', 'Leaf tilt toward light', 0, 1.5, 0.05],
  ['tipGlow', 'Tip brightening', 0, 3, 0.1],
  ['lampBright', 'Lamp brightness', 0.2, 3, 0.1],
];
const DEFAULTS = JSON.parse(JSON.stringify(T)), STORE = 'loopdemo3.tuning';
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
  for (const [k] of SETTINGS) if (k in T && k in saved && Array.isArray(saved[k]) === Array.isArray(T[k])) T[k] = saved[k];
} catch {}
{
  const panel = $('settings'), rows = $('set-rows'), refresh = [];
  const save = () => { const out = {}; for (const [k] of SETTINGS) if (k in T) out[k] = T[k]; try { localStorage.setItem(STORE, JSON.stringify(out)); } catch {} };
  const el = (tag, text) => { const e = document.createElement(tag); if (text) e.textContent = text; return e; };
  const addRow = (label, get, set, min, max, stepV) => {
    const row = el('label'), inp = el('input'), val = el('b');
    inp.type = 'range'; inp.min = min; inp.max = max; inp.step = stepV;
    const show = () => { inp.value = get(); val.textContent = +(+get()).toFixed(3); };
    inp.addEventListener('input', () => { set(+inp.value); val.textContent = +(+inp.value).toFixed(3); setStyle(sim.Is); save(); hudT = 0; });
    row.append(el('span', label), inp, val); rows.append(row); refresh.push(show); show();
  };
  for (const [k, label, min, max, stepV] of SETTINGS) {
    if (label === undefined) rows.append(el('h3', k));
    else if (Array.isArray(T[k])) {
      rows.append(el('h4', label));
      ['Low', 'Middle', 'High'].forEach((n, i) => addRow(n, () => T[k][i], (v) => { T[k][i] = v; }, min, max, stepV));
    } else addRow(label, () => T[k], (v) => { T[k] = v; }, min, max, stepV);
  }
  $('btn-settings').onclick = () => { panel.hidden = !panel.hidden; };
  $('set-close').onclick = () => { panel.hidden = true; };
  $('set-new').onclick = restart;
  $('set-defaults').onclick = () => {
    for (const [k] of SETTINGS) if (k in DEFAULTS) T[k] = JSON.parse(JSON.stringify(DEFAULTS[k]));
    try { localStorage.removeItem(STORE); } catch {}
    refresh.forEach((f) => f()); setStyle(sim.Is); hudT = 0;
  };
}
// ------------------------------------------------------------------------------------------------
// Overlay (shears)
const overlay = $('overlay'), octx = overlay.getContext('2d');
function placeTool() {
  const a = T.tremor + tool.shake, t = sim.time;
  tool.x = mouse.x + a * (Math.sin(t * 5.1) * 0.6 + Math.sin(t * 8.3 + 1.3) * 0.4);
  tool.y = mouse.y + a * (Math.cos(t * 4.3 + 0.5) * 0.6 + Math.sin(t * 7.1) * 0.4);
}
function drawOverlay() {
  const dpr = Math.min(devicePixelRatio, MAX_DPR);
  octx.setTransform(dpr, 0, 0, dpr, 0, 0); octx.clearRect(0, 0, innerWidth, innerHeight);
  if (!sim.prune || !mouse.over) return;
  const hot = hits.length > 0, R = T.bite * (tool.snip > 0 ? 0.55 : 1);
  octx.lineWidth = 2; octx.strokeStyle = tool.snip > 0 ? '#fff' : hot ? '#ff6a55' : 'rgba(255,255,255,.85)';
  octx.beginPath(); octx.arc(tool.x, tool.y, R, 0, 6.283); octx.stroke();
  octx.beginPath(); // blades
  octx.moveTo(tool.x - R * 1.6, tool.y - R * 0.9); octx.lineTo(tool.x + R * 0.5, tool.y + R * 0.3);
  octx.moveTo(tool.x - R * 1.6, tool.y + R * 0.9); octx.lineTo(tool.x + R * 0.5, tool.y - R * 0.3); octx.stroke();
  octx.fillStyle = 'rgba(255,255,255,.35)'; octx.beginPath(); octx.arc(mouse.x, mouse.y, 2, 0, 6.283); octx.fill(); // where the mouse really is
  for (const h of hits) { // exactly where the cut would land right now
    octx.fillStyle = '#ff4433'; octx.strokeStyle = '#fff'; octx.lineWidth = 1.5;
    octx.beginPath(); octx.arc(h.x, h.y, 4.5, 0, 6.283); octx.fill(); octx.stroke();
  }
}

// ------------------------------------------------------------------------------------------------
// Frame
function resizeCanvas() {
  const w = Math.max(innerWidth, 320), h = Math.max(innerHeight, 240), pr = Math.min(devicePixelRatio, MAX_DPR);
  renderer.setPixelRatio(pr); renderer.setSize(w, h);
  if (!MOBILE) { composer.setPixelRatio(pr); composer.setSize(w, h); }
  camera.aspect = w / h;
  overlay.width = w * pr; overlay.height = h * pr; overlay.style.width = w + 'px'; overlay.style.height = h + 'px';
}
// Portrait screens are narrow, so widen the view until the pot and a spreading plant fit. The plant is centred in the gap
// between the light control on top and the buttons below, not in the middle of the screen.
let gapFrac = 0.6; // share of the screen height that gap takes
function frameView() {
  const w = Math.max(innerWidth, 320), h = Math.max(innerHeight, 240);
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(15)) * Math.max(1, 0.8 * h / w)));
  const top = $('hud').getBoundingClientRect().bottom, bottom = $('btn-prune').getBoundingClientRect().top, shift = Math.round((top - (h - bottom)) / 2);
  gapFrac = clamp((bottom - top) / h, 0.3, 1);
  if (shift) camera.setViewOffset(w, h, 0, -shift, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
// Camera distance at which the pot and the whole plant fit in that gap. The camera backs away by the same proportion as this
// grows, so the plant stays in view as it gets taller while the player's own zoom is kept.
const fitDistance = () => Math.max(2.3, POT.soilY + sim.height + 0.6) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * gapFrac);
let fit = 0;
function resize() { resizeCanvas(); frameView(); }
addEventListener('resize', resize);

const tmp = new THREE.Vector3();
let lastT = performance.now(), hudT = 0;
function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  step(dt);
  render();
}
function step(dt) {
  sim.time += dt;
  controls.update();
  camera.updateMatrixWorld();
  stepLight(dt); stepGrowth(dt);
  stepDebris(dt);
  if (sim.dirty) { sim.dirty = false; updateRadii(); plantMesh.update(sim.branches); }
  hudT -= dt;
  if (hudT <= 0) { hudT = 0.1; sim.height = plantHeight(); drawHud(); }
  // keep the plant framed as it gets taller: aim at its middle, and back away as it outgrows the view
  const ease = 1 - Math.exp(-dt / 1.5), dy = (Math.max(1.1, (POT.soilY + sim.height + 0.15) / 2) - controls.target.y) * ease;
  controls.target.y += dy; camera.position.y += dy;
  const need = fitDistance(), next = fit ? fit + (need - fit) * ease : need;
  camera.position.sub(controls.target).multiplyScalar(fit ? next / fit : need / camera.position.length()).add(controls.target);
  fit = next;
  // the lamp hangs overhead and moves up out of the way of a tall plant; its brightness follows the slider at once
  LAMP.y += (Math.max(T.lampMin, POT.soilY + sim.height + T.lampGap) - LAMP.y) * (1 - Math.exp(-dt / 1.5));
  lampRig.position.copy(LAMP);
  const reach = LAMP.y - POT.soilY - sim.height * 0.5;
  lamp.intensity = T.lampBright * reach * reach * sim.glow;
  bulbMat.color.setScalar(0.02 + 3 * sim.glow);
  tool.shake *= Math.exp(-dt / T.shakeDecay); tool.snip -= dt;
  if (sim.prune) { placeTool(); hits = mouse.over ? findCuts(tool.x, tool.y) : []; } else hits = [];
}
function render() {
  shared.uTime.value = sim.time; shared.uWindAmt.value = 1;
  shared.uSunV.value.copy(tmp.copy(key.position).sub(LIGHT_AIM).normalize().transformDirection(camera.matrixWorldInverse));
  shared.uRimV.value.copy(tmp.copy(rim.position).sub(LIGHT_AIM).normalize().transformDirection(camera.matrixWorldInverse));
  shared.uSunCol.value.copy(key.color).multiplyScalar(key.intensity / Math.PI);
  shared.uRimCol.value.copy(rim.color).multiplyScalar(rim.intensity / Math.PI);
  finalPass.uniforms.uT.value = (performance.now() * 0.001) % 10;
  if (MOBILE) renderer.render(scene, camera); else composer.render(); // mobile tier: straight to the screen, no passes
  drawOverlay();
}

resize();
restart();
frame();
// Handles for tuning from the console: __demo.T.speed = 0.1, and
// __demo.auto([[40, 0], [35, 1]]) grows a plant on a light schedule ([seconds held, slider position 0..1]).
window.__demo = { T, sim, camera, controls, LAMP, newPlant, restart, plantHeight, setIntensity, lightDown, lightUp, setPrune, snip, findCuts, cutBranch, tool, mouse, step, render, debris, maturity,
  auto(plan, seed = 1) {
    newPlant(seed); sim.held = true;
    for (const [secs, x] of plan) {
      sim.I = x;
      for (let i = 0; i < secs * 30; i++) { sim.time += 1 / 30; stepLight(1 / 30); stepGrowth(1 / 30); }
    }
    sim.held = false; sim.dirty = true; sim.height = plantHeight(); hudT = 0;
    let leaves = 0, blooms = 0;
    for (const b of sim.branches) for (const nd of b.nodes) { if (nd.leaf) leaves++; if (nd.flower) blooms++; }
    return { cm: Math.round(sim.height * 40), leaves, blooms, branches: sim.branches.length, maturity: Math.round(maturity() * 100) };
  } };
