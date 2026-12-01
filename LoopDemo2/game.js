// Loop Demo 2: the apprentice's bench. One seedling, three coloured lights, water, shears, and a commission to fill.
// Built on Loop Demo 1 (same stage, water, pruning and live growth), but the plant is no longer one species:
// every shoot, leaf and bloom takes its form from the light mix that was shining when it was made.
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
const T = {
  // light essence (the budget for one plant) and heat
  manaRate: 1 / 75,   // essence burnt per second at 100% total power (three lights at full = 300%)
  safePower: 1.05,    // total power above this is overcharge
  overGain: 0.4,      // growth gained per 100% of power past 100% (so 300% power grows x1.8, for x3 the essence)
  heatUp: 0.16,       // heat per second per 100% of overcharge
  heatDry: 0.15,      // heat per second while the lights are on over a dry pot
  heatCool: 0.14,     // heat lost per second otherwise
  scorchRate: 0.5,    // leaf scorch per second while heat is at its maximum
  // blooms
  bloomP: 0.12,       // chance of a bloom at a new node under pure sunlight; falls with the square of the sun share
  crownFrom: 0.3,     // a branch that finishes with at least this share of sunlight may end in a large bloom
  bloomRate: 0.14,    // how fast a bloom opens (leaves use leafRate)
  // water
  tapTime: 0.35,      // a tap pours for this long (s)
  holdStart: 0.4,     // flow right after pressing (0..1)
  holdRamp: 4.0,      // seconds of holding to reach full flow
  fallTime: 0.45,     // spout to soil (s)
  fillRate: 0.6,      // pot filled per second at full flow (1 = a full pot)
  drain: 0.015,       // pot lost per second just standing
  useRate: 0.04,      // pot used per unit of shoot length grown
  lowWater: 0.2,      // below this pot level growth slows toward zero
  soakDelay: 2.0,     // a dry pot takes this long after water lands before growth starts (s)
  driveSmooth: 0.25,  // how softly growth follows the water at the roots (s)
  // light beam (the lamp sits at the camera)
  idealDist: 3.6,     // full strength up to here
  falloff: 6.0,       // larger = light reaches further
  lightMemory: 2.5,   // seconds over which a shoot averages its light (drives leaf size, branching, reach)
  coneIn: 0.2, coneOut: 0.42, // lamp beam (radians from the view centre)
  shade: 0.05,        // light left on the side of the plant facing away from the lamp
  reach: [0.7, 1.25], // how far a branch extends (x its nominal length) in the dark / fully lit
  litDone: 0.45,      // a branch that runs out of reach in less light than this waits for more; above it, it is finished
  burnDist: 1.9,      // closer than this scorches
  burnRate: 1.1,      // scorch per second at point-blank
  dryBurn: 3,         // scorch multiplier while the pot is empty
  photo: 0.06,        // how hard shoots bend toward the lamp
  // growth
  speed: 0.09,        // shoot length per second at full water and light, before the age multiplier
  ageBoost: 2.2, ageMature: 0.9, midAge: 24, // rate starts at ageBoost, falls to ageMature once midAge of shoot has grown
  seg: 0.045, apical: 0.3, leafRate: 0.5,
  trunkLen: 1.9,      // nominal trunk length; each family stretches or shrinks it (habit.lenMul)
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
const phone = matchMedia('(max-width: 720px)'); // the phone layout in index.html uses the same query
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

// the lamp: rides on the camera
const lamp = new THREE.SpotLight('#ffdcae', 0, 0, T.coneOut, 0.6, 2);
lamp.position.set(0, 0, 0); lamp.target.position.set(0, 0, -1);
camera.add(lamp, lamp.target);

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
const SOIL_DRY = new THREE.Color('#3a2c22'), SOIL_WET = new THREE.Color('#150f0c');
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
// The three lights. Each has a plant family: what grows when that light shines alone.
// Anything in between is a weighted blend of the three, taken at the moment each piece of the plant is made,
// so changing the mix mid-growth changes what the NEXT shoots, leaves and blooms look like. What has grown stays.
//   habit   how shoots grow: lenMul = branch length by order (trunk, limb, twig, twiglet), up = pull upward by order,
//           angle = how far side shoots lean out, branchP = chance of a side shoot per node by order
//   shape   leaf outline (Lab blade parameters), leaf = leaf colours and pattern (Lab organ material parameters)
const FAM = [
  { id: 'moon', icon: '🌙', light: 'Moonlight', plant: 'Moonreed', css: '#5aa8ff', wood: '#3a4e66', shoot: '#86d6dc', petal: '#bfe6ff',
    habit: { internode: 0.19, wander: 0.055, up: [0.1, 0.06, 0.0, -0.03], angle: [0.35, 0.2], budFrom: 0.2, lenMul: [2.2, 0.75, 0.7, 0.6], branchP: [0.45, 0.25, 0.1, 0], leafSize: 0.5 },
    shape: { L: 1, W: 0.1, a: 0.75, b: 1.0, fold: 0.55, ruffle: 0, ruffleFreq: 3, lift: 0.4, droop: 1.0, cordate: 0, teeth: 0, teethN: 9, petiole: 0.04 },
    leaf: { base: '#103a5e', tip: '#4fb4d8', gradPow: 0.9, back: '#2b3f80', backAmt: 0.4, edge: '#0c2a4a', edgeAmt: 0.4, edgeW: 0.1,
      veinCol: '#c4f4ff', vein: 0.75, veinN: 5, veinAng: 0.12, veinNet: 0, netScale: [20, 4], centre: 0, centreCol: '#bfefff',
      trans: 0.9, transCol: '#7fd0ff', glow: '#3fd0ff', glowVein: 0.9, wind: 0.04, roughness: 0.4, clearcoat: 0.3 } },
  { id: 'ember', icon: '🔥', light: 'Emberlight', plant: 'Emberthorn', css: '#ff5a48', wood: '#2c1718', shoot: '#a8342c', petal: '#ff5a6e',
    habit: { internode: 0.085, wander: 0.14, up: [0.035, -0.004, 0.004, 0.0], angle: [1.15, 0.3], budFrom: 0, lenMul: [0.5, 1.15, 1.0, 0.9], branchP: [0.95, 0.75, 0.45, 0], leafSize: 0.33 },
    shape: { L: 1, W: 0.42, a: 0.5, b: 0.65, fold: 0.2, ruffle: 0.03, ruffleFreq: 3.5, lift: 0.2, droop: 0.5, cordate: 0.5, teeth: 0.22, teethN: 9, petiole: 0.18 },
    leaf: { base: '#3a0c14', tip: '#b02a20', gradPow: 0.8, back: '#5c1622', backAmt: 0.4, edge: '#ff7a2a', edgeAmt: 0.75, edgeW: 0.12,
      veinCol: '#ffa050', vein: 0.45, veinN: 9, veinAng: 0.7, veinNet: 0.2, netScale: [20, 8], centre: 0, centreCol: '#ff8040',
      trans: 0.8, transCol: '#ff6a3a', glow: '#ff5218', glowVein: 0.6, wind: 0.025, roughness: 0.5, clearcoat: 0.15 } },
  { id: 'sun', icon: '☀️', light: 'Sunlight', plant: 'Sunbloom', css: '#ffd24a', wood: '#6b5330', shoot: '#b4c658', petal: '#ffd24a',
    habit: { internode: 0.13, wander: 0.09, up: [0.06, 0.02, 0.02, 0.01], angle: [0.8, 0.4], budFrom: 0, lenMul: [0.75, 0.9, 0.9, 0.9], branchP: [0.7, 0.45, 0.25, 0], leafSize: 0.25 },
    shape: { L: 1, W: 0.44, a: 0.95, b: 0.45, fold: 0.15, ruffle: 0.01, ruffleFreq: 3, lift: 0.3, droop: 0.3, cordate: 0, teeth: 0, teethN: 9, petiole: 0.22 },
    leaf: { base: '#3f6a1a', tip: '#b9d048', gradPow: 0.8, back: '#a09a48', backAmt: 0.35, edge: '#2c4a14', edgeAmt: 0.4, edgeW: 0.1,
      veinCol: '#fff4b0', vein: 0.5, veinN: 8, veinAng: 0.6, veinNet: 0.25, netScale: [20, 9], centre: 0.22, centreCol: '#e8e070',
      trans: 0.9, transCol: '#e0f078', glow: '#ffe14a', glowVein: 0.25, wind: 0.03, roughness: 0.5, clearcoat: 0.1 } },
];
const _ca = new THREE.Color();
// Weighted blend of three look-alike objects: numbers, arrays of numbers and colours (hex strings) are all mixed.
function blend(objs, w) {
  const out = {};
  for (const k in objs[0]) {
    const v = objs[0][k];
    if (typeof v === 'number') out[k] = objs.reduce((a, o, i) => a + o[k] * w[i], 0);
    else if (Array.isArray(v)) out[k] = v.map((_, j) => objs.reduce((a, o, i) => a + o[k][j] * w[i], 0));
    else out[k] = blendColor(objs.map((o) => o[k]), w);
  }
  return out;
}
function blendColor(cols, w, out = new THREE.Color()) {
  out.setRGB(0, 0, 0);
  cols.forEach((c, i) => { _ca.set(c); out.r += _ca.r * w[i]; out.g += _ca.g * w[i]; out.b += _ca.b * w[i]; });
  return out;
}

// Leaves: shape and colouring cannot vary per leaf inside one mesh, so the mix is rounded to sixths and each
// rounded mix that actually turns up gets its own leaf geometry + material (at most 28 of them).
const STEPS = 6, BUCKETS = new Map();
function bucketOf(m) {
  const q = m.map((x) => Math.floor(x * STEPS + 1e-6)), rem = m.map((x, i) => x * STEPS - q[i]);
  for (let left = STEPS - q[0] - q[1] - q[2]; left > 0; left--) { const i = rem.indexOf(Math.max(...rem)); q[i]++; rem[i] = -9; }
  const key = q.join('.');
  let bk = BUCKETS.get(key);
  if (!bk) {
    const w = q.map((x) => x / STEPS);
    const mat = organMaterial(blend(FAM.map((f) => f.leaf), w)); mat.envMapIntensity = ENV;
    bk = { key, mat, geo: bladeGeometry({ ...blend(FAM.map((f) => f.shape), w), nu: 36, nv: 6 }) };
    BUCKETS.set(key, bk);
  }
  return bk;
}
// Stems: one white material, the colour comes per vertex from the mix that grew that stretch of stem.
const barkMat = organMaterial({ base: '#ffffff', tip: '#ffffff', gradPow: 1, mirror: 1, veinN: 0, roughness: 0.75, bump: 2 });
barkMat.vertexColors = true; barkMat.envMapIntensity = ENV;
// Blooms: white petals tinted per bloom, and a small glowing heart that the bloom pass picks up.
const petalGeo = bladeGeometry({ L: 1, W: 0.3, a: 0.85, b: 0.7, fold: 0.35, lift: 0.15, droop: 0.6, ruffle: 0.02, ruffleFreq: 3, nu: 14, nv: 4 });
const petalMat = organMaterial({ base: '#b8b8b8', tip: '#ffffff', gradPow: 0.6, back: '#ffffff', veinCol: '#ffffff', vein: 0.3, veinN: 6, veinAng: 0.25,
  trans: 1, transCol: '#ffffff', wind: 0.02, roughness: 0.4 });
petalMat.envMapIntensity = ENV;
const coreGeo = new THREE.SphereGeometry(1, 10, 8), coreMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const PETAL_COL = FAM.map((f) => new THREE.Color(f.petal));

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
        const r = i === n - 1 && !b.dead ? 0.0035 : b.r[i], p = b.pts[i], q = b.q[i];
        const cu = 1 - sstep(r, 0.007, 0.026); // thin = fresh shoot, thick = wood
        const cr = q.w.r + (q.s.r - q.w.r) * cu, cg = q.w.g + (q.s.g - q.w.g) * cu, cb = q.w.b + (q.s.b - q.w.b) * cu;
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
            _d.copy(nd.side).multiplyScalar(0.85).addScaledVector(nd.dir, 0.5); _d.y += 0.1 - 0.6 * lf.burn;
            _u.copy(UP).addScaledVector(_c.crossVectors(_d, UP), lf.roll);
            _col.copy(YOUNG).lerp(WHITE, e).multiplyScalar(lf.tint).lerp(BURNT, lf.burn * 0.92);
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
const plantMesh = new PlantMesh(9000, T.maxBranches + 40, 2600);
scene.add(plantMesh.group);

// ------------------------------------------------------------------------------------------------
// Plant simulation. A branch is a polyline that only ever gets longer at its tip. Nodes along it carry
// a leaf, maybe a bloom, and a dormant bud. Buds wake once the tip has moved on (or the tip is cut or burnt off).
const sim = { seed: 1, rnd: Math.random, branches: [], root: null, time: 0, drive: 0, health: 1, dirty: true, lamp: true, prune: false,
  lights: [0, 0, 0], // the three sliders, 0..1 each
  P: 0,              // total power actually shining (0 when the lights are switched off)
  mix: [1 / 3, 1 / 3, 1 / 3], // share of each light; keeps its last value while the lights are off
  gain: 0,           // growth multiplier from the power
  mana: 1, heat: 0,
  avgLight: 0, nearest: 99, burning: false, height: 0, cx: 0, cz: 0, growing: 0, waiting: 0, grownTotal: 0 };
let H = null; // growth habit for the current mix
let Q = null; // what a stretch of stem grown right now remembers: { m: mix, w: wood colour, s: shoot colour }
const ageRate = () => T.ageBoost + (T.ageMature - T.ageBoost) * clamp(sim.grownTotal / T.midAge, 0, 1);
const mixColor = new THREE.Color();

function setMix() {
  const L = sim.lights, P = L[0] + L[1] + L[2], on = sim.lamp && game.state === 'grow';
  sim.P = on ? P : 0;
  if (P > 0.001) sim.mix = L.map((x) => x / P);
  sim.gain = sim.P <= 1 ? sim.P : 1 + T.overGain * (sim.P - 1);
  H = blend(FAM.map((f) => f.habit), sim.mix);
  Q = { m: sim.mix.slice(), w: blendColor(FAM.map((f) => f.wood), sim.mix), s: blendColor(FAM.map((f) => f.shoot), sim.mix) };
  blendColor(FAM.map((f) => f.css), sim.mix, mixColor);
  drawMix(P);
}

function makeBranch(parent, attachS, origin, dir, order, maxLen) {
  const b = { parent, attachS, order, maxLen, pts: [origin.clone(), origin.clone()], s: [0, 0], r: [0, 0], q: [Q, Q], dir: dir.clone().normalize(), len: 0,
    prog: 0, // 0..1+: how much of its allotted length is used up. Length per unit of progress depends on the light mix.
    nodes: [], children: [], nextNode: 0.05 + 0.05 * sim.rnd(), az: sim.rnd() * 6.283, dead: false, done: false, stalled: false, burn: 0, bare: 0,
    pruned: parent ? parent.pruned : 0, // how many times this spot has been cut; regrowth inherits it
    light: parent ? parent.light : 0.5, lraw: 0, lightNow: 0, toLamp: new THREE.Vector3(0, 1, 0), load: 0 };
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
  const m = sim.mix, rnd = sim.rnd, w = [m[0], m[1], m[2] * 0.4], t = w[0] + w[1] + w[2]; // the other lights colour a bloom more than their share
  const col = blendColor(PETAL_COL, w.map((x) => x / t));
  return { g: 0, terminal, size: (terminal ? 0.19 : 0.115) * (0.85 + 0.3 * rnd()), n: 5 + (rnd() < 0.4 ? 1 : 0), seed: rnd(), open: 0.95 + 0.3 * rnd(),
    col, core: col.clone().lerp(WHITE, 0.4).multiplyScalar(2.6) };
}
function addNode(b) {
  const rnd = sim.rnd, L = clamp(b.light, 0, 1), tip = b.pts[b.pts.length - 1], sun = sim.mix[2];
  b.az += 2.4 + (rnd() - 0.5) * 0.5;
  const nd = { s: b.len, p: b.prog, pos: tip.clone(), dir: b.dir.clone(), side: sideOf(b.dir, b.az, new THREE.Vector3()), r: T.rTip, bud: 0, budT: 0, sprouted: false, leader: false,
    // grown in poor light: smaller leaves, further apart, fewer side shoots (leggy)
    leaf: { g: 0, bk: bucketOf(sim.mix), size: H.leafSize * (0.55 + 0.45 * L) * (0.8 + 0.4 * rnd()) * (b.order === 3 ? 0.85 : 1), burn: 0, seed: rnd(), roll: (rnd() - 0.5) * 0.6, tint: 0.88 + 0.2 * rnd() },
    flower: b.len > 0.2 && rnd() < T.bloomP * sun * sun ? makeFlower(false) : null };
  if (b.order < 3 && b.len > 0.12 && (b.order > 0 || b.prog >= H.budFrom)) {
    // an unlucky seed must not leave a bare trunk: the trunk never goes more than two nodes without a bud
    const lucky = rnd() < H.branchP[b.order] * (0.35 + 0.85 * L);
    if (lucky || (b.order === 0 && b.bare >= 2)) { nd.bud = 1; b.bare = 0; } else b.bare++;
  }
  b.nodes.push(nd);
  b.nextNode = b.len + H.internode * (1.55 - 0.55 * L) * (0.85 + 0.3 * rnd());
}
function steer(b) {
  const rnd = sim.rnd, w = H.wander * (b.order ? 1 : 0.6) * 2, tip = b.pts[b.pts.length - 1];
  b.dir.x += (rnd() - 0.5) * w; b.dir.y += (rnd() - 0.5) * w + H.up[b.order]; b.dir.z += (rnd() - 0.5) * w;
  if (sim.P > 0) b.dir.addScaledVector(b.toLamp, T.photo * b.lraw * (b.order ? 1 : 0.35)); // the trunk leans less than the limbs
  // keep out of the soil; drooping shoots may hang over the rim, but not into the table
  if (tip.y < (Math.hypot(tip.x, tip.z) < POT.soilR + 0.12 ? POT.soilY + 0.12 : 0.12)) b.dir.y += 0.3;
  b.dir.normalize();
}
function growBranch(b, d) {
  const perLen = 1 / (b.maxLen * H.lenMul[b.order]);
  while (d > 1e-7) {
    const n = b.pts.length, room = T.seg - (b.len - b.s[n - 2]), step = Math.min(d, room);
    b.pts[n - 1].addScaledVector(b.dir, step); b.len += step; b.s[n - 1] = b.len; b.q[n - 1] = Q; b.prog += step * perLen; d -= step;
    if (b.len >= b.nextNode) addNode(b);
    if (step >= room - 1e-9) { b.pts.push(b.pts[n - 1].clone()); b.s.push(b.len); b.r.push(0); b.q.push(Q); steer(b); }
  }
}
function sprout(b, nd, forced) {
  nd.bud = 0;
  if (sim.branches.length >= T.maxBranches) return;
  const rnd = sim.rnd, ang = forced && nd.leader ? 0.3 + 0.2 * rnd() : H.angle[0] + H.angle[1] * rnd();
  _d.copy(nd.dir).multiplyScalar(Math.cos(ang)).addScaledVector(nd.side, Math.sin(ang));
  let order, maxLen;
  if (forced) { order = nd.leader ? b.order : Math.min(3, b.order + 1); maxLen = Math.max(0.35, b.maxLen * (1 - nd.p) * (nd.leader ? 0.95 : 0.7)); }
  else { order = b.order + 1; maxLen = b.maxLen * ((b.order ? 0.55 : 0.75) + 0.3 * rnd()) * (1 - 0.3 * Math.min(1, nd.p)); } // main limbs nearly as long as the trunk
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
// A branch that finishes its length in sunlight ends in a large bloom.
function crown(b) {
  const sun = sim.mix[2];
  if (b.len < 0.2 || sun < T.crownFrom || sim.rnd() > sun * 0.6) return;
  const nd = bareNode(b, b.pts[b.pts.length - 1].clone(), b.dir.clone(), b.len);
  nd.sprouted = true; nd.flower = makeFlower(true);
  b.nodes.push(nd);
}

function newPlant(seed) {
  sim.seed = seed; sim.rnd = mulberry32(seed);
  sim.branches = []; sim.drive = 0; sim.health = 1; sim.grownTotal = 0; sim.mana = 1; sim.heat = 0; sim.height = 0;
  water.queue.length = 0; water.flow = 0; water.held = false; water.burst = 0;
  water.level = 0; water.landing = 0; water.soak = 0; // every new plant starts in a dry pot
  for (const d of debris) { scene.remove(d.g); d.pm.dispose(); }
  debris.length = 0;
  sim.lights = [0, 0, 0]; sim.mix = [1 / 3, 1 / 3, 1 / 3]; sim.lamp = true; // the seedling itself is an even blend of all three
  setMix();
  const rnd = sim.rnd;
  sim.root = makeBranch(null, 0, new THREE.Vector3((rnd() - 0.5) * 0.06, POT.soilY - 0.02, (rnd() - 0.5) * 0.06),
    new THREE.Vector3((rnd() - 0.5) * 0.3, 1, (rnd() - 0.5) * 0.3), 0, T.trunkLen * (0.9 + 0.2 * rnd()));
  growBranch(sim.root, 0.17); // a seedling, so the pot is not empty
  for (const n of sim.root.nodes) { n.leaf.g = 0.55; n.flower = null; }
  sim.dirty = true;
}

const camFwd = new THREE.Vector3();
function lightAt(p, toLamp) {
  const d = _p.subVectors(camera.position, p).length();
  toLamp.copy(_p).multiplyScalar(1 / Math.max(d, 1e-4));
  if (sim.P <= 0) return { d, L: 0 };
  const base = d <= T.idealDist ? 1 : 1 / (1 + ((d - T.idealDist) / T.falloff) ** 2);
  // the beam: a spot around the centre of the view. Close = a small hot spot, far = wide but weak.
  const cone = sstep(-toLamp.dot(camFwd), Math.cos(T.coneOut), Math.cos(T.coneIn));
  // which side of the plant this tip is on. Tips near the middle count as lit from anywhere,
  // tips out on a side are lit only if that side faces the lamp (or the lamp is overhead).
  const ox = p.x - sim.cx, oz = p.z - sim.cz;
  const h = Math.hypot(ox, oz), dotH = h > 1e-4 ? (ox * toLamp.x + oz * toLamp.z) / h : 0;
  const side = T.shade + (1 - T.shade) * sstep(dotH + toLamp.y, -0.2, 0.7);
  const facing = 1 + (side - 1) * sstep(h, 0.1, 0.65);
  const elev = 0.75 + 0.25 * clamp(toLamp.y * 2 + 0.5, 0, 1); // light from below counts for less
  return { d, L: base * cone * facing * elev };
}
const burnRate = (d) => ((T.burnDist - d) / T.burnDist) * T.burnRate * (water.level <= 0 ? T.dryBurn : 1);

function stepLight(dt) {
  let sum = 0, cnt = 0, nearest = 99, burning = false, leaves = 0, burnSum = 0, waiting = 0, mx = 0, mz = 0;
  for (const b of sim.branches) { const t = b.pts[b.pts.length - 1]; mx += t.x + b.pts[0].x; mz += t.z + b.pts[0].z; }
  sim.cx = mx / (sim.branches.length * 2); sim.cz = mz / (sim.branches.length * 2);
  const k = 1 - Math.exp(-dt / T.lightMemory), lit = sim.P > 0, hot = lit && sim.heat >= 1;
  camera.getWorldDirection(camFwd);
  for (const b of sim.branches) {
    const { d, L } = lightAt(b.pts[b.pts.length - 1], b.toLamp);
    b.lraw = L; b.lightNow = L * sim.gain;
    if (lit) b.light += (Math.min(1, b.lightNow) - b.light) * k; // a shoot does not forget its light while the lamps are off
    nearest = Math.min(nearest, d);
    if (!b.dead && !b.done) { if (b.stalled) waiting++; else { sum += Math.min(1, b.lightNow); cnt++; } }
    if (!b.dead) {
      const rate = (lit && d < T.burnDist ? burnRate(d) : 0) + (hot && L > 0.15 ? T.scorchRate * 0.4 : 0);
      if (rate > 0) {
        b.burn = Math.min(1, b.burn + rate * dt); burning = true;
        if (b.burn >= 1) { b.dead = true; releaseBuds(b); sim.dirty = true; } // tip burnt off
      } else if (b.burn > 0) b.burn = Math.max(0, b.burn - 0.04 * dt);
    }
    for (const nd of b.nodes) {
      const lf = nd.leaf; if (!lf) continue;
      leaves++; burnSum += lf.burn;
      const dl = camera.position.distanceTo(nd.pos);
      nearest = Math.min(nearest, dl);
      // too close scorches what is near; overheating scorches everything in the beam, some leaves sooner than others
      const rate = (lit && dl < T.burnDist ? burnRate(dl) : 0) + (hot && L > 0.15 ? T.scorchRate * (0.15 + 1.7 * lf.seed) : 0);
      if (rate > 0 && lf.burn < 1) { lf.burn = Math.min(1, lf.burn + rate * dt); burning = true; sim.dirty = true; }
    }
  }
  sim.avgLight = cnt ? sum / cnt : 0; sim.growing = cnt; sim.waiting = waiting; sim.nearest = nearest; sim.burning = burning;
  sim.health = 1 - 0.6 * (leaves ? burnSum / leaves : 0); // scorched foliage slows the whole plant
}

function stepGrowth(dt) {
  if (sim.drive < 0.003 || sim.P <= 0) return;
  let grown = 0;
  const age = ageRate();
  for (const b of sim.branches.slice()) {
    const g = sim.drive * b.lightNow * sim.health * age * dt; // local growth "energy" this frame: water x light x age
    if (!b.dead && !b.done) {
      // a well lit branch reaches further; a shaded one stalls short and waits for light
      const pr = b.prog / (T.reach[0] + (T.reach[1] - T.reach[0]) * clamp(b.light, 0, 1));
      b.stalled = pr >= 1 && b.light < T.litDone;
      if (pr >= 1 && !b.stalled) { b.done = true; crown(b); } // went as far as it could in decent light: finished
      else if (!b.stalled) {
        const d = T.speed * g * (1 - b.burn) * Math.max(0.15, 1 - pr ** 3);
        growBranch(b, d); grown += d;
      }
    }
    for (const nd of b.nodes) {
      const lf = nd.leaf, fl = nd.flower;
      if (lf && lf.burn < 1 && lf.g < 1) lf.g = Math.min(1, lf.g + g * T.leafRate);
      if (fl && fl.g < 1) fl.g = Math.min(1, fl.g + g * T.bloomRate);
      if (nd.bud === 1 && (b.len - nd.s > T.apical || b.dead || b.done)) sprout(b, nd, false);
      else if (nd.bud === 2) { nd.budT -= g; if (nd.budT <= 0) sprout(b, nd, true); }
    }
  }
  water.level = Math.max(0, water.level - T.useRate * grown); // growing drinks from the pot
  sim.grownTotal += grown; // the plant's age; pruning does not make it younger
  sim.dirty = true;
}

// Light essence is the budget for one plant: it burns whenever the lights are on, growing or not.
// Heat builds from overcharge (total power past 100%) and from lighting a dry pot. At full heat the leaves scorch.
function stepEssence(dt) {
  const P = sim.P, dry = water.level <= 0;
  if (P > 0) {
    sim.mana = Math.max(0, sim.mana - P * T.manaRate * dt);
    if (sim.mana <= 0) { finish('spent'); return; }
  }
  const up = Math.max(0, P - T.safePower) * T.heatUp + (P > 0 && dry ? T.heatDry : 0);
  sim.heat = clamp(sim.heat + (up > 0 ? up : -T.heatCool) * dt, 0, 1);
}

// What the master will judge. Lengths are in scene units; the HUD shows them x40 as centimetres.
function measure() {
  let top = POT.soilY, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, blooms = 0, leaves = 0, scorched = 0, len = 0;
  const ess = [0, 0, 0];
  for (const b of sim.branches) {
    for (let i = 1; i < b.pts.length; i++) {
      const p = b.pts[i], d = b.s[i] - b.s[i - 1], m = b.q[i].m;
      ess[0] += d * m[0]; ess[1] += d * m[1]; ess[2] += d * m[2]; len += d;
      if (p.y > top) top = p.y;
      if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z;
    }
    for (const nd of b.nodes) {
      const lf = nd.leaf, fl = nd.flower;
      if (lf) { if (lf.burn > 0.5) scorched++; else if (lf.g > 0.3 && nd.r < 0.04) leaves++; }
      if (fl && fl.g >= 0.6 && (lf ? lf.burn : b.burn) < 0.5) blooms++;
    }
  }
  return { height: top - POT.soilY, spread: Math.max(0, x1 - x0, z1 - z0), blooms, leaves, scorched, ess: len > 0 ? ess.map((e) => e / len) : [1 / 3, 1 / 3, 1 / 3], mana: sim.mana };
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
      const r = T.rTip + T.rK * Math.sqrt(Math.max(0, b.len - s) + down);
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
  if (cuts.some((h) => h.b === sim.root && h.s < sim.root.len * 0.5 && n > 6)) toast('Oops.');
  else if (cuts.some((h) => h.b.spent)) toast('Cut twice: nothing will regrow here');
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
// Water: button -> stream of drops -> pot level (drains, and is drunk by growth) -> growth drive
const water = { held: false, heldT: 0, burst: 0, flow: 0, queue: [], emit: 0, level: 0, landing: 0, soak: 0 };
const MAXD = 300, G = 9;
const dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.013, 6, 5), new THREE.MeshStandardMaterial({ color: '#cfeaff', roughness: 0.1, emissive: '#4a8fc0', emissiveIntensity: 0.9 }), MAXD);
dropMesh.frustumCulled = false; dropMesh.count = 0; scene.add(dropMesh);
const drops = [], spoutPos = new THREE.Vector3(), landPos = new THREE.Vector3(), camRight = new THREE.Vector3(), toCam = new THREE.Vector3();
const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.03, 0.26, 10).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#b87a4a', roughness: 0.35, metalness: 0.8, envMapIntensity: 1 }));
spout.castShadow = true; scene.add(spout);
const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), ZAX = new THREE.Vector3(0, 0, 1);

function stepWater(dt) {
  // flow from the button
  if (water.held) { water.heldT += dt; water.flow = T.holdStart + (1 - T.holdStart) * sstep(water.heldT, T.tapTime, T.holdRamp); }
  else if (water.burst > 0) { water.burst -= dt; water.flow = T.holdStart; }
  else water.flow = 0;
  // what is poured now lands in the pot after fallTime; the pot fills to 100% and no further
  water.queue.push({ t: sim.time, f: water.flow });
  while (water.queue.length && water.queue[0].t <= sim.time - T.fallTime) water.landing = water.queue.shift().f;
  water.level = clamp(water.level + (water.landing * T.fillRate - T.drain) * dt, 0, 1);
  // a dry pot needs soakDelay before the roots get anything; topping up a wet pot has no delay
  water.soak = water.level > 0 ? Math.min(T.soakDelay, water.soak + dt) : 0;
  const want = water.soak >= T.soakDelay ? clamp(water.level / T.lowWater, 0, 1) : 0;
  sim.drive += (want - sim.drive) * (1 - Math.exp(-dt / T.driveSmooth));
  if (want === 0 && sim.drive < 0.002) sim.drive = 0;

  // the spout stays on the player's right, whatever the camera angle
  camRight.setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
  toCam.copy(camera.position).setY(0); if (toCam.lengthSq() < 1e-4) toCam.set(0, 0, 1); toCam.normalize();
  spoutPos.copy(camRight).multiplyScalar(0.6).addScaledVector(toCam, 0.25).setY(POT.soilY + 0.62);
  landPos.copy(camRight).multiplyScalar(0.17).addScaledVector(toCam, 0.1).setY(POT.soilY);
  spout.position.copy(spoutPos).addScaledVector(camRight, 0.1).setY(spoutPos.y + 0.04);
  spout.lookAt(_p.copy(spoutPos).addScaledVector(camRight, -0.3).setY(spoutPos.y - 0.14));

  water.emit += (water.flow > 0 ? 40 + 130 * water.flow : 0) * dt;
  while (water.emit >= 1 && drops.length < MAXD) {
    water.emit -= 1;
    const t = T.fallTime * (0.92 + 0.16 * Math.random()), j = 0.03 + 0.05 * water.flow;
    const p = spoutPos.clone().add(_p.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.02));
    const tg = _d.copy(landPos).add(_p.set(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(j * 2));
    drops.push({ p, v: new THREE.Vector3((tg.x - p.x) / t, (tg.y - p.y) / t + 0.5 * G * t, (tg.z - p.z) / t), life: 9, splash: false });
  }
  water.emit = Math.min(water.emit, 1);
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i]; d.v.y -= G * dt; d.p.addScaledVector(d.v, dt); d.life -= dt;
    if (!d.splash && d.p.y <= POT.soilY + 0.012) { // hit the soil
      if (Math.random() < 0.55) { d.splash = true; d.life = 0.22 + Math.random() * 0.15; d.p.y = POT.soilY + 0.015; d.v.set((Math.random() - 0.5) * 0.9, 0.7 + Math.random() * 0.7, (Math.random() - 0.5) * 0.9); }
      else { drops.splice(i, 1); continue; }
    } else if (d.life <= 0 || d.p.y < POT.soilY) { drops.splice(i, 1); continue; }
  }
  drops.forEach((d, i) => {
    const sp = d.v.length();
    _q.setFromUnitVectors(ZAX, _p.copy(d.v).multiplyScalar(1 / Math.max(sp, 1e-4)));
    const k = d.splash ? 0.6 : 1;
    dropMesh.setMatrixAt(i, _m.compose(d.p, _q, _s.set(k, k, k * (1 + sp * 0.5))));
  });
  dropMesh.count = drops.length; dropMesh.instanceMatrix.needsUpdate = true;
  soilMat.color.copy(SOIL_DRY).lerp(SOIL_WET, clamp(water.level * 1.4, 0, 1)); // soil darkens with the pot level
}

// ------------------------------------------------------------------------------------------------
// The game: commissions from the master. Each one is a list of goals, judged when the light essence runs out
// (or when the player presents the plant early). A goal is [metric, 'min' | 'max', target].
const METRICS = {
  height: { label: 'Height', unit: ' cm', get: (s) => s.height * 40 },
  spread: { label: 'Spread', unit: ' cm', get: (s) => s.spread * 40 },
  blooms: { label: 'Open blooms', unit: '', get: (s) => s.blooms },
  leaves: { label: 'Healthy leaves', unit: '', get: (s) => s.leaves },
  moon: { label: 'Moon essence', unit: '%', get: (s) => s.ess[0] * 100 },
  ember: { label: 'Ember essence', unit: '%', get: (s) => s.ess[1] * 100 },
  sun: { label: 'Sun essence', unit: '%', get: (s) => s.ess[2] * 100 },
};
const ORDERS = [
  { title: 'The Tower Window', text: 'Grow me a reed tall enough to reach the tower window. Moonlight pulls a plant upward.', goals: [['height', 'min', 130]] },
  { title: 'A Posy for the Baker', text: 'She wants blooms, as many as the plant will carry. Only sunlight sets them.', goals: [['blooms', 'min', 22]] },
  { title: 'The Hedge-Witch\'s Border', text: 'Wide and thick with leaves. Emberlight makes a plant sprawl and branch.', goals: [['spread', 'min', 105], ['leaves', 'min', 500]] },
  { title: 'Lantern Tree', text: 'Tall, and lit with blooms. You will have to change the light as it grows.', goals: [['height', 'min', 125], ['blooms', 'min', 8]] },
  { title: 'Hearth Bush', text: 'It must fit under the mantel: low, broad and flowering.', goals: [['height', 'max', 80], ['spread', 'min', 100], ['blooms', 'min', 30]] },
  { title: 'Twilight Graft', text: 'Half moon, half ember, and still in bloom. Do not let any one light take over.', goals: [['moon', 'min', 35], ['ember', 'min', 35], ['blooms', 'min', 8]] },
];
const REMARKS = [
  ['Rejected', 'This will not do. Compost it and start again.'],
  ['Accepted', 'It will pass. Barely. Watch your light next time.'],
  ['Fine work', 'Good. The customer will be pleased.'],
  ['Masterwork', 'Hm. I could not have grown it better myself.'],
];
const game = { state: 'grow', index: 0, renown: 0, order: null, stats: null, rows: [] };

function orderAt(i) {
  const o = ORDERS[i % ORDERS.length], lap = Math.floor(i / ORDERS.length), hard = 1 + 0.12 * lap; // after the last one they come round again, harder
  return { ...o, goals: o.goals.map(([k, kind, t]) => [k, kind, METRICS[k].unit === '%' || kind === 'max' ? t : Math.round(t * hard)]) };
}
function goalScore([key, kind, target], st) {
  const v = METRICS[key].get(st);
  return kind === 'min' ? clamp(v / target, 0, 1) : v <= target ? 1 : clamp(1 - (v - target) / (target * 0.5), 0, 1);
}
function judge(st) {
  const goals = game.order.goals.map((g) => goalScore(g, st));
  const scorch = Math.min(0.3, 0.6 * st.scorched / Math.max(1, st.leaves + st.scorched)); // scorched foliage costs up to 30 points
  const total = clamp(goals.reduce((a, b) => a + b, 0) / goals.length - scorch, 0, 1);
  return { goals, scorch, total, stars: total >= 0.97 ? 3 : total >= 0.8 ? 2 : total >= 0.6 ? 1 : 0 };
}
function loadOrder(i) {
  game.index = Math.max(0, i); game.order = orderAt(game.index); game.state = 'grow';
  $('o-kicker').textContent = `Commission ${game.index + 1} · renown ${'★'.repeat(Math.min(game.renown, 30)) || '—'}`;
  $('o-title').textContent = game.order.title; $('o-text').textContent = `“${game.order.text}”`;
  const box = $('o-goals'); box.textContent = '';
  game.rows = game.order.goals.map(([k, kind, t]) => {
    const row = document.createElement('div'); row.className = 'goal';
    row.innerHTML = `<div class="row"><span class="lab"></span><span class="val"></span></div><div class="meter"><i></i></div>`;
    row.querySelector('.lab').textContent = `${METRICS[k].label} ${kind === 'min' ? 'at least' : 'at most'} ${t}${METRICS[k].unit}`;
    box.appendChild(row);
    return row;
  });
  $('result').hidden = true; $('help').hidden = false;
  controls.autoRotate = false;
  newPlant(1 + Math.floor(Math.random() * 99999));
  sliders.forEach((el, k) => { el.value = 0; $('v' + k).textContent = '0%'; });
  setLamp(true); setPrune(false);
  hudT = 0;
  frameView();
}
function finish(why) {
  if (game.state !== 'grow') return;
  game.state = 'done';
  waterUp(); water.burst = 0; setPrune(false); setMix();
  const st = game.stats = measure(), res = judge(st), o = game.order;
  if (res.stars) game.renown += res.stars;
  $('r-why').textContent = why === 'spent' ? 'The light essence is spent. The plant sets.' : 'You present the plant.';
  $('r-stars').textContent = '★'.repeat(res.stars) + '☆'.repeat(3 - res.stars);
  $('r-grade').textContent = `${REMARKS[res.stars][0]} · ${Math.round(res.total * 100)} / 100`;
  $('r-remark').textContent = `“${REMARKS[res.stars][1]}”`;
  const list = $('r-goals'); list.textContent = '';
  const line = (a, b, ok) => { const d = document.createElement('div'); d.className = 'row' + (ok ? ' ok' : ' bad'); d.innerHTML = '<span></span><span></span>'; d.children[0].textContent = a; d.children[1].textContent = b; list.appendChild(d); };
  o.goals.forEach(([k, kind, t], i) => {
    const M = METRICS[k];
    line(`${M.label} ${kind === 'min' ? '≥' : '≤'} ${t}${M.unit}`, `${Math.round(M.get(st))}${M.unit} · ${Math.round(res.goals[i] * 100)}%`, res.goals[i] >= 0.999);
  });
  line('Scorched leaves', st.scorched ? `${st.scorched} · −${Math.round(res.scorch * 100)}` : 'none', !st.scorched);
  line('Essence left over', `${Math.round(st.mana * 100)}%`, true);
  $('r-next').hidden = !res.stars;
  $('result').hidden = false; $('help').hidden = true;
  controls.autoRotate = true; controls.autoRotateSpeed = 1.6;
  toast(res.stars ? REMARKS[res.stars][0] : 'Rejected');
  frameView();
}

// ------------------------------------------------------------------------------------------------
// Input
const btnWater = $('btn-water'), btnLight = $('btn-light'), btnPrune = $('btn-prune');
const sliders = [0, 1, 2].map((i) => $('s' + i));
function waterDown() { if (water.held || game.state !== 'grow') return; water.held = true; water.heldT = 0; btnWater.classList.add('on'); }
function waterUp() { if (!water.held) return; water.held = false; water.burst = Math.max(0, T.tapTime - water.heldT); btnWater.classList.remove('on'); }
btnWater.addEventListener('pointerdown', (e) => { e.preventDefault(); waterDown(); });
addEventListener('pointerup', waterUp); addEventListener('pointercancel', waterUp); addEventListener('blur', waterUp);
btnWater.addEventListener('contextmenu', (e) => e.preventDefault());

function setLight(i, v) {
  if (game.state !== 'grow') return;
  sim.lights[i] = clamp(Math.round(v * 20) / 20, 0, 1);
  sliders[i].value = Math.round(sim.lights[i] * 100); $('v' + i).textContent = sliders[i].value + '%';
  setMix();
}
sliders.forEach((el, i) => {
  el.addEventListener('input', () => setLight(i, el.value / 100));
  el.addEventListener('pointerup', () => el.blur()); // keep the keyboard for the game, not the slider
  el.addEventListener('wheel', (e) => { e.preventDefault(); setLight(i, sim.lights[i] - Math.sign(e.deltaY) * 0.05); }, { passive: false });
});
function setLamp(on) { sim.lamp = on; btnLight.classList.toggle('on', on); btnLight.querySelector('.tx').textContent = `Lights: ${on ? 'on' : 'off'}`; setMix(); }
function setPrune(on) {
  sim.prune = on && game.state === 'grow'; btnPrune.classList.toggle('on', sim.prune); btnPrune.querySelector('.tx').textContent = `Prune: ${sim.prune ? 'on' : 'off'}`;
  // while pruning, the left button belongs to the shears; orbit with the right button
  controls.mouseButtons = { LEFT: sim.prune ? null : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  controls.touches = { ONE: sim.prune ? null : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }; // on a phone: one finger cuts, two orbit
  renderer.domElement.style.cursor = sim.prune ? 'none' : 'grab';
}
btnLight.onclick = () => setLamp(!sim.lamp);
btnPrune.onclick = () => setPrune(!sim.prune);
$('btn-present').onclick = () => finish('present');
$('btn-reset').onclick = $('r-again').onclick = () => loadOrder(game.index);
$('r-next').onclick = () => loadOrder(game.index + 1);
// Phone only: the how-to-play text is a sheet behind the ? button (shown once on the first visit), and the commission card folds its details away.
const closeHelp = () => { document.body.classList.remove('help-open'); try { localStorage.setItem('ld2-help-seen', '1'); } catch {} };
$('btn-help').onclick = (e) => { e.stopPropagation(); document.body.classList.toggle('help-open'); };
$('help-close').onclick = closeHelp;
try { if (!localStorage.getItem('ld2-help-seen')) document.body.classList.add('help-open'); } catch {}
$('hud').onclick = () => { if (!phone.matches) return; const open = $('hud').classList.toggle('open'); $('o-chev').textContent = open ? 'less ▴' : 'details ▾'; frameView(); };
addEventListener('keydown', (e) => {
  if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
  if (e.code === 'Space') { e.preventDefault(); waterDown(); }
  else if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') { // 1 2 3: light full or off; with Shift: half
    const i = +e.code.slice(5) - 1; setLight(i, e.shiftKey ? 0.5 : sim.lights[i] > 0 ? 0 : 1);
  }
  else if (e.key === 'l' || e.key === 'L') setLamp(!sim.lamp);
  else if (e.key === 'p' || e.key === 'P') setPrune(!sim.prune);
  else if (e.key === 'r' || e.key === 'R') loadOrder(game.index);
  else if (e.key === 'Enter') { if (game.state === 'grow') finish('present'); else loadOrder(game.index + ($('r-next').hidden ? 0 : 1)); }
  else if (e.key === '[') loadOrder(game.index - 1);
  else if (e.key === ']') loadOrder(game.index + 1);
});
addEventListener('keyup', (e) => { if (e.code === 'Space') waterUp(); });
addEventListener('pointermove', (e) => {
  if (mouse.x > -900) tool.shake = Math.min(T.shakeMax, tool.shake + Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y) * T.shakeGain);
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.over = e.target === renderer.domElement;
});
renderer.domElement.addEventListener('pointerdown', (e) => { if (sim.prune && e.button === 0) { mouse.x = e.clientX; mouse.y = e.clientY; placeTool(); snip(); } });
renderer.domElement.addEventListener('pointerleave', () => { mouse.over = false; });

let toastT = 0;
function toast(msg) { const el = $('toast'); el.textContent = msg; el.style.opacity = 1; toastT = 1.8; }

// ------------------------------------------------------------------------------------------------
// Overlay (shears) and HUD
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
// The readout next to the sliders: what the current mix is, and how hard the lights are being pushed.
function drawMix(P) {
  const pct = Math.round(P * 100), over = P > T.safePower, css = '#' + mixColor.getHexString();
  $('swatch').style.background = P > 0 ? css : '#2a3136';
  $('swatch').style.boxShadow = P > 0 && sim.P > 0 ? `0 0 ${8 + 10 * Math.min(P, 2)}px ${css}` : 'none';
  const parts = FAM.map((f, i) => [sim.lights[i] / (P || 1), f.plant]).filter((x) => x[0] > 0.02).sort((a, b) => b[0] - a[0]);
  $('t-mix').textContent = P <= 0 ? 'All lights at zero' : parts.map(([w, n]) => `${Math.round(w * 100)}% ${n}`).join(' · ');
  const tp = $('t-power');
  tp.textContent = P <= 0 ? 'nothing grows without light' : !sim.lamp ? `power ${pct}% · switched off` : over ? `power ${pct}% · OVERCHARGE: faster, hotter, wasteful` : `power ${pct}%`;
  tp.className = over && sim.lamp ? 'warn' : '';
  document.documentElement.style.setProperty('--glow', css);
}
let hudT = 0;
const pctW = (el, v) => { el.firstChild.style.width = clamp(v, 0, 1) * 100 + '%'; };
function drawHud(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  if (game.state === 'grow') game.stats = measure();
  const st = game.stats, dry = water.level <= 0, lit = sim.P > 0;
  sim.height = st.height;
  game.order.goals.forEach((g, i) => {
    const [k, kind, t] = g, M = METRICS[k], v = M.get(st), row = game.rows[i], sc = goalScore(g, st), met = sc >= 0.999;
    row.querySelector('.val').textContent = `${Math.round(v)}${M.unit}${met ? ' ✓' : ''}`;
    row.classList.toggle('met', met); row.classList.toggle('over', kind === 'max' && !met);
    pctW(row.querySelector('.meter'), kind === 'min' ? v / t : v / (t * 1.5));
  });
  $('t-mana').textContent = Math.round(sim.mana * 100) + '%';
  pctW($('m-mana'), sim.mana); $('m-mana').classList.toggle('low', sim.mana < 0.2);
  const hot = sim.heat >= 1;
  $('t-heat').textContent = hot ? 'SCORCHING' : sim.heat > 0.02 ? (lit && dry ? 'dry pot under light' : sim.P > T.safePower ? 'overcharge' : 'cooling') : 'cool';
  $('t-heat').className = sim.heat > 0.6 ? 'warn' : '';
  pctW($('m-heat'), sim.heat); $('m-heat').classList.toggle('hot', sim.heat > 0.6);
  const growth = sim.drive * sim.avgLight * sim.health;
  $('t-growth').textContent = Math.round(growth * 100) + '%' + (game.state !== 'grow' ? '' : dry ? ' · needs water' : !lit ? ' · needs light' : sim.growing ? '' : sim.waiting ? ' · light another side' : ' · fully grown');
  pctW($('m-growth'), growth);
  $('t-water').textContent = Math.round(water.level * 100) + '%' + (water.level >= 0.99 ? ' · full' : water.flow > 0 ? ' · pouring' : dry ? ' · dry' : water.soak < T.soakDelay ? ' · soaking in' : '');
  $('t-water').className = dry && lit ? 'warn' : '';
  pctW($('m-water'), water.level);
  [...$('essence').children].forEach((el, i) => { el.style.width = st.ess[i] * 100 + '%'; });
  $('t-size').textContent = `${Math.round(st.height * 40)} × ${Math.round(st.spread * 40)} cm`;
  $('t-count').textContent = `${st.leaves} leaves · ${st.blooms} blooms${st.scorched ? ` · ${st.scorched} scorched` : ''}`;
  $('t-count').className = st.scorched ? 'warn' : '';
  const close = lit && sim.nearest < T.burnDist;
  const glow = $('glow'); glow.classList.toggle('on', lit); glow.classList.toggle('hot', lit && (close || hot));
  if (close && toastT <= 0) toast('Too close: the lamp is burning it');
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
// Portrait screens are narrow, so widen the view until the pot and a spreading plant fit; and on a phone, centre the plant
// in the gap between the readouts on top and the bench below instead of in the middle of the screen.
function frameView() {
  const w = Math.max(innerWidth, 320), h = Math.max(innerHeight, 240);
  camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(15)) * Math.max(1, 0.8 * h / w)));
  let shift = 0;
  if (phone.matches) {
    const low = $('result').hidden ? $('bar') : $('result');
    shift = Math.round(($('topstack').getBoundingClientRect().bottom - (h - low.getBoundingClientRect().top)) / 2);
  }
  if (shift) camera.setViewOffset(w, h, 0, -shift, w, h); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
function resize() { resizeCanvas(); frameView(); }
addEventListener('resize', resize);

const tmp = new THREE.Vector3(), lampCol = new THREE.Color();
let lastT = performance.now();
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
  stepWater(dt);
  if (game.state === 'grow') { stepEssence(dt); stepLight(dt); stepGrowth(dt); }
  stepDebris(dt);
  if (sim.dirty) { sim.dirty = false; updateRadii(); plantMesh.update(sim.branches); }
  // keep the plant framed as it gets taller
  const ty = POT.soilY + Math.max(0.45, sim.height * 0.42), dy = (ty - controls.target.y) * (1 - Math.exp(-dt / 1.5));
  controls.target.y += dy; camera.position.y += dy;
  // the lamp takes the colour of the mix (softened, so the plant's own colours stay readable); plain white for the judging
  const judging = game.state !== 'grow', k = 1 - Math.exp(-dt / 0.15);
  lamp.intensity += ((judging ? 34 : sim.P > 0 ? 30 + 25 * Math.min(1.6, sim.gain) : 0) - lamp.intensity) * k;
  lamp.color.lerp(judging ? lampCol.set('#fff1dc') : lampCol.copy(mixColor).lerp(WHITE, 0.45), k);
  tool.shake *= Math.exp(-dt / T.shakeDecay); tool.snip -= dt;
  if (sim.prune) { placeTool(); hits = mouse.over ? findCuts(tool.x, tool.y) : []; } else hits = [];
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0; }
  drawHud(dt);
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
loadOrder(clamp((+new URLSearchParams(location.search).get('order') || 1) - 1, 0, 99)); // ?order=4 opens the fourth commission
frame();
// Handles for tuning from the console: __demo.T.manaRate = 1 / 90, and
// __demo.auto([[20, [1, 0, 0]], [30, [0, 0.5, 0.5]]]) grows a plant on a light schedule ([seconds, [moon, ember, sun]]) with the pot kept full.
window.__demo = { T, FAM, ORDERS, sim, game, water, camera, controls, newPlant, loadOrder, finish, measure, judge, setLight, setLamp, setPrune, snip, findCuts, cutBranch, tool, mouse, step, render, waterDown, waterUp, debris,
  auto(plan, seed = 1) {
    loadOrder(game.index); newPlant(seed);
    for (const [secs, L] of plan) {
      L.forEach((v, i) => setLight(i, v));
      for (let i = 0; i < secs * 30 && game.state === 'grow'; i++) {
        if (i % 10 === 0) { // follow the plant with the camera, as the live game does
          const dy = POT.soilY + Math.max(0.45, measure().height * 0.42) - controls.target.y;
          controls.target.y += dy; camera.position.y += dy; camera.updateMatrixWorld();
        }
        sim.time += 1 / 30; water.level = 1; water.soak = T.soakDelay; sim.drive = 1; stepEssence(1 / 30); stepLight(1 / 30); stepGrowth(1 / 30);
      }
    }
    sim.dirty = true;
    const st = measure();
    return { cm: [Math.round(st.height * 40), Math.round(st.spread * 40)], blooms: st.blooms, leaves: st.leaves, scorched: st.scorched, ess: st.ess.map((e) => Math.round(e * 100)), mana: Math.round(sim.mana * 100), branches: sim.branches.length };
  } };
