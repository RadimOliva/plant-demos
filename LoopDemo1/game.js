// Loop Demo 1: one shrub that grows live from water + light, and can be pruned.
// Same look as the Lab (organ materials, pot, light rig, post-processing), but the plant here is a
// running simulation that grows incrementally instead of being rebuilt from an age value.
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
import { genome as labGenome, HABITS, LEAF_TYPES, PATTERNS } from '../Lab/exp-species.js';
import { PALETTES, hueShift } from '../Lab/exp-plans.js';

// ------------------------------------------------------------------------------------------------
// TUNING. Every number worth arguing about lives here. Distances are in scene units (pot is ~0.9 wide).
const T = {
  // water
  tapTime: 0.35,      // a tap pours for this long (s)
  holdStart: 0.4,     // flow right after pressing (0..1)
  holdRamp: 4.0,      // seconds of holding to reach full flow
  fallTime: 0.45,     // spout to soil (s)
  fillRate: 0.6,      // pot filled per second at full flow (1 = a full pot)
  drain: 0.015,       // pot lost per second just standing, from the moment there is water (0.015 = 1.5%)
  useRate: 0.04,     // pot used per unit of shoot length grown
  lowWater: 0.2,      // below this pot level growth slows toward zero
  soakDelay: 2.0,     // a dry pot takes this long after water lands before growth starts (s)
  driveSmooth: 0.25,  // how softly growth follows the water at the roots (s)
  // light (the lamp sits at the camera)
  ambient: 0.03,      // growth multiplier with the lamp off (barely grows)
  idealDist: 3.6,     // full strength up to here
  falloff: 6.0,       // larger = light reaches further
  lightMemory: 2.5,   // seconds over which a shoot averages its light (drives leaf size, branching, reach)
  coneIn: 0.2, coneOut: 0.42, // lamp beam (radians from the view centre): full strength inside coneIn, nothing past coneOut
  shade: 0.05,        // light left on the side of the plant facing away from the lamp
  reach: [0.7, 1.25], // how far a branch extends (x its nominal length) in the dark / fully lit
  litDone: 0.45,      // a branch that runs out of reach in less light than this waits for more; above it, it is finished
  burnDist: 1.9,      // closer than this scorches
  burnRate: 1.1,      // scorch per second at point-blank
  dryBurn: 3,         // scorch multiplier while the pot is empty
  photo: 0.06,     // how hard shoots bend toward the lamp
  // growth
  speed: 0.2,         // shoot length per second at full water and light, before the age multiplier
  // age = total shoot length grown so far. Rate starts at ageBoost (seedling), falls steadily to ageMature at midAge, then stays there.
  ageBoost: 2.2, ageMature: 0.9, midAge: 24,
  seg: 0.045, apical: 0.3, leafRate: 0.5,
  // The next block is the growth habit. These are the values for plant 1; each other plant overrides some of them (see SPECIES).
  internode: 0.13, wander: 0.1,
  up: [0.06, 0.014, 0.014, 0.01], // how hard shoots turn upward, by branch order (low = wide, spreading; negative = weeping)
  angle: [0.8, 0.45], // side shoots leave their parent at angle[0] + up to angle[1] more (radians)
  budFrom: 0,         // no side shoots on the trunk below this fraction of its length (0.5 = bare lower trunk)
  trunkLen: 1.9,      // sets the size of the whole plant: every branch length follows from it
  branchP: [0.75, 0.5, 0.3, 0], // chance of a side shoot per node, by branch order
  leafSize: 0.36,
  rTip: 0.005, rK: 0.0095,
  maxBranches: 260,
  // pruning
  regrowAgain: 0.05,  // chance of new shoots when regrowth from an earlier cut is cut again (a first cut always regrows)
  bite: 13,           // shears radius (screen px)
  cutThrough: true,   // true: cut every branch under the shears, even hidden ones. false: only the nearest
  tremor: 3,          // resting hand wobble (px)
  shakeGain: 0.12, shakeMax: 26, shakeDecay: 0.3, // extra wobble from moving the mouse
};

const POT = { soilY: 0.6, soilR: 0.41 };
const UP = new THREE.Vector3(0, 1, 0);
const sstep = THREE.MathUtils.smoothstep, clamp = THREE.MathUtils.clamp;
const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------------------------------------------
// Stage (trimmed copy of the Lab bench, dusk rig so the lamp reads clearly)
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
document.body.prepend(renderer.domElement);
shared.renderer = renderer;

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
key.shadow.bias = -0.0003; key.shadow.normalBias = 0.03; key.shadow.radius = 9; key.shadow.blurSamples = 20;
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
    new THREE.MeshPhysicalMaterial({ color: '#59646e', roughness: 0.55, clearcoat: 0.5, clearcoatRoughness: 0.4, envMapIntensity: ENV }));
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
// Plant materials and the mesh builder
// A species = leaf shape + leaf and bark materials + growth habit (overrides for the habit block of T).
// Plant 1 is this demo's original shrub. The others are Lab genomes: open the Lab's "Species variety"
// experiment with the same seed to see the plant they come from. Only what this growth model can express
// is carried over (habit, leaf type, pattern, palette, proportions); flowers and fruit are not.
const LAB_SEEDS = [175, 234];
const mix = THREE.MathUtils.lerp;
function labSpecies(seed) {
  const g = labGenome(seed), habit = Math.min(Math.round(g.habit), 3), sr = mulberry32(seed * 7919 + 13);
  const lp = hueShift(PALETTES[Math.round(g.leafPal)], g.hue), fp = hueShift(PALETTES[Math.round(g.flowerPal)], -g.hue);
  let lt = Math.round(g.leafType); if (lt === 5) lt = 1; // compound (palmate) leaves are not supported here: use the lance leaf
  const w = 0.8 + 0.4 * g.leafW, rare = Math.round(g.rare), pattern = Math.round(g.pattern), amt = g.patternAmt, strap = lt === 6;
  const { len = 1, ...blade } = [ // same leaf-type table as Lab/exp-species.js
    { W: 0.32 * w, a: 0.62, b: 0.9 },
    { W: 0.14 * w, a: 0.7, b: 1.0, len: 1.25 },
    { W: 0.46 * w, a: 0.95, b: 0.42, len: 0.8, petiole: 0.22 },
    { W: 0.42 * w, a: 0.42, b: 0.62, cordate: 0.55, petiole: 0.2, len: 0.9 },
    { W: 0.36 * w, a: 0.7, b: 0.7, lobes: 3, lobeDepth: 0.5 },
    null,
    { W: 0.05 * w, a: 0.8, b: 0.5, len: 1.5, fold: 0.6 },
    { W: 0.3 * w, a: 0.6, b: 0.85, teeth: 0.22, teethN: 11, nu: 44 },
  ][lt];
  const accent = sr() < 0.5 ? lp.leafVar : fp.petalTip;
  const pat = [ // same pattern table as the Lab
    {},
    { vari: 0.3 + 0.45 * amt, varCol: accent },
    { edge: accent, edgeAmt: 1, edgeW: 0.22 + 0.2 * amt },
    { stripe: 0.55 + 0.45 * amt, varCol: accent },
    { spot: 0.45 + 0.45 * amt, spotCol: accent, spotScale: 6 + 4 * amt, spotZone: [2, 3] },
    { centre: 0.3 + 0.4 * amt, centreCol: accent },
    { vein: 0.95, veinNet: 0.9, veinCol: accent },
  ][pattern];
  const shape = { L: 1, fold: 0.1 + 0.45 * g.leafFold, ruffle: g.leafRuffle * 0.05, ruffleFreq: 3.5, lift: 0.25, droop: 0.2 + 0.8 * g.leafDroop, petiole: 0.13, nu: 22, nv: 6, ...blade };
  const grow = [
    { angle: [mix(0.7, 1.0, g.spread), 0.4] }, // round
    { angle: [mix(0.85, 1.15, g.spread), 0.35], up: [0.07, 0.03, -0.015 - 0.03 * g.arch, -0.05 - 0.04 * g.arch], branchP: [0.75, 0.6, 0.4, 0], wander: 0.07 }, // weeping
    { angle: [mix(0.25, 0.42, g.spread), 0.15], up: [0.09, 0.07, 0.06, 0.05], wander: 0.07, trunkLen: 1.6, branchP: [0.6, 0.4, 0.18, 0] }, // upright: every shoot is well lit, so it needs fewer buds
    { angle: [mix(1.1, 1.3, g.spread), 0.2], up: [0.08, 0.004, 0.02, 0.02], budFrom: 0.5, trunkLen: 2.1 }, // umbrella
  ][habit];
  grow.trunkLen = (grow.trunkLen || 1.9) * g.size * mix(0.9, 1.1, g.height);
  grow.internode = mix(0.15, 0.11, g.count);
  grow.leafSize = mix(0.3, 0.4, g.leafDroop) * g.size * len;
  return {
    name: `${HABITS[5][habit]} · ${LEAF_TYPES[lt]} leaf`, note: `Lab seed ${seed} · ${PATTERNS[pattern]} · ${lp.name}`, shape, grow, young: lp.young,
    leaf: { base: lp.leafBase, tip: rare === 3 ? fp.petalTip : lp.leafTip, gradPow: rare === 3 ? 1.7 : 0.8, back: lp.leafBack, backAmt: 0.45,
      edge: lp.leafEdge, edgeAmt: 0.55, edgeW: 0.1, veinCol: rare === 1 ? fp.glow : lp.vein, vein: rare === 1 ? 0.8 : strap ? 0.3 : 0.5,
      veinN: strap ? 5 : g.veinCount, veinAng: strap ? 0.05 : 0.7, veinNet: strap ? 0 : 0.3, netScale: [20, 20 * shape.W],
      trans: 0.9, transCol: lp.leafTrans, glow: fp.glow, glowVein: rare === 1 ? 1.6 : 0, wind: 0.03, roughness: 0.48, clearcoat: 0.15, ...pat },
    bark: { base: lp.bodyBase, tip: lp.stemTip, gradPow: 1.2, mirror: 1, veinN: 0, roughness: 0.75, bump: 2 },
  };
}
const SPECIES = [
  { name: 'round · ovate leaf', note: 'the original shrub', young: '#e6f5a0', grow: {},
    shape: { L: 1, W: 0.3, a: 0.62, b: 0.9, fold: 0.3, ruffle: 0.012, ruffleFreq: 3.5, lift: 0.25, droop: 0.55, petiole: 0.13, nu: 20, nv: 6 },
    leaf: { base: '#1d5b3a', tip: '#5aa868', gradPow: 0.8, back: '#8a5a86', backAmt: 0.35,
      edge: '#17402a', edgeAmt: 0.5, edgeW: 0.1, veinCol: '#c4e8b4', vein: 0.5, veinN: 9, veinAng: 0.7, veinNet: 0.3, netScale: [20, 6],
      trans: 0.9, transCol: '#b8e07a', wind: 0.03, roughness: 0.48, clearcoat: 0.15 },
    bark: { base: '#4a3526', tip: '#6f9a4e', gradPow: 1.2, mirror: 1, veinN: 0, roughness: 0.75, bump: 2 } },
  ...LAB_SEEDS.map(labSpecies),
];
const HABIT_KEYS = ['internode', 'wander', 'up', 'angle', 'budFrom', 'trunkLen', 'branchP', 'leafSize'];
const HABIT_DEFAULT = Object.fromEntries(HABIT_KEYS.map((k) => [k, T[k]]));
let leafMat = null, barkMat = null, leafGeo = null, plantMesh = null;

const RAD = 7, RING = RAD + 1, COS = [], SIN = [];
for (let j = 0; j <= RAD; j++) { COS.push(Math.cos((j / RAD) * Math.PI * 2)); SIN.push(Math.sin((j / RAD) * Math.PI * 2)); }
const YOUNG = new THREE.Color('#e6f5a0'), BURNT = new THREE.Color('#2e1a0c'), WHITE = new THREE.Color(1, 1, 1);

// One tube mesh for all wood + one instanced mesh for all leaves, written into fixed buffers.
class PlantMesh {
  constructor(maxPts, maxBranches, maxLeaves) {
    this.maxV = maxPts * RING + maxBranches; this.maxLeaves = maxLeaves;
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(this.maxV * 3); this.nor = new Float32Array(this.maxV * 3); this.uv = new Float32Array(this.maxV * 2);
    this.idx = new Uint32Array(maxPts * RAD * 6 + maxBranches * RAD * 3);
    for (const [name, arr, n] of [['position', this.pos, 3], ['normal', this.nor, 3], ['aUV', this.uv, 2]]) {
      const a = new THREE.BufferAttribute(arr, n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a);
    }
    g.setIndex(new THREE.BufferAttribute(this.idx, 1)); g.index.setUsage(THREE.DynamicDrawUsage);
    this.tube = new THREE.Mesh(g, barkMat);
    this.lgeo = leafGeo.clone();
    this.seeds = new THREE.InstancedBufferAttribute(new Float32Array(maxLeaves), 1);
    this.lgeo.setAttribute('aSeed', this.seeds);
    this.leaves = new THREE.InstancedMesh(this.lgeo, leafMat, maxLeaves);
    this.leaves.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxLeaves * 3).fill(1), 3);
    this.leaves.count = 0;
    for (const m of [this.tube, this.leaves]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; }
    this.group = new THREE.Group(); this.group.add(this.tube, this.leaves);
  }
  update(list) {
    const P = this.pos, N = this.nor, U = this.uv, I = this.idx;
    let v = 0, ii = 0, li = 0;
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
        const cu = 1 - sstep(r, 0.007, 0.026); // thin = green shoot, thick = brown wood
        for (let j = 0; j <= RAD; j++) {
          const dx = tN.x * COS[j] + tB.x * SIN[j], dy = tN.y * COS[j] + tB.y * SIN[j], dz = tN.z * COS[j] + tB.z * SIN[j];
          P[v * 3] = p.x + dx * r; P[v * 3 + 1] = p.y + dy * r; P[v * 3 + 2] = p.z + dz * r;
          N[v * 3] = dx; N[v * 3 + 1] = dy; N[v * 3 + 2] = dz;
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
      U[v * 2] = U[(v - 1) * 2]; U[v * 2 + 1] = 0;
      for (let j = 0; j < RAD; j++) { I[ii++] = v; I[ii++] = ringStart + j; I[ii++] = ringStart + j + 1; }
      v++;
      // leaves
      for (const nd of b.nodes) {
        const lf = nd.leaf; if (!lf || li >= this.maxLeaves) continue;
        const e = lf.g * lf.g * (3 - 2 * lf.g);
        const sc = lf.size * e * (1 - sstep(nd.r, 0.028, 0.045)) * (1 - 0.4 * lf.burn); // old thick wood sheds its leaves
        if (sc < 0.004) continue;
        _p.copy(nd.pos).addScaledVector(nd.side, nd.r * 0.7);
        _d.copy(nd.side).multiplyScalar(0.85).addScaledVector(nd.dir, 0.5); _d.y += 0.1 - 0.6 * lf.burn;
        _u.copy(UP).addScaledVector(_c.crossVectors(_d, UP), lf.roll);
        this.leaves.setMatrixAt(li, organMatrix(_p, _d, _u, sc, _m));
        _col.copy(YOUNG).lerp(WHITE, e).multiplyScalar(lf.tint).lerp(BURNT, lf.burn * 0.92);
        this.leaves.setColorAt(li, _col);
        this.seeds.array[li] = lf.seed; li++;
      }
    }
    this.geo.setDrawRange(0, ii);
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = this.geo.attributes.aUV.needsUpdate = this.geo.index.needsUpdate = true;
    this.leaves.count = li; this.leafCount = li;
    this.leaves.instanceMatrix.needsUpdate = this.leaves.instanceColor.needsUpdate = this.seeds.needsUpdate = true;
  }
  dispose() { this.geo.dispose(); this.lgeo.dispose(); this.leaves.dispose(); }
}
const tT = new THREE.Vector3(), tN = new THREE.Vector3(), tB = new THREE.Vector3(), pT = new THREE.Vector3(), ax = new THREE.Vector3();
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _c = new THREE.Vector3(), _w = new THREE.Vector3();
const _m = new THREE.Matrix4(), _col = new THREE.Color(), _v4 = new THREE.Vector4();

// Switch plant: swap leaf shape, materials and growth habit, then start a fresh plant of that kind.
function setSpecies(i, seed = 1 + Math.floor(Math.random() * 99999)) {
  const sp = SPECIES[i]; if (!sp) return;
  sim.species = i;
  Object.assign(T, HABIT_DEFAULT, sp.grow);
  if (plantMesh) { scene.remove(plantMesh.group); plantMesh.dispose(); leafGeo.dispose(); leafMat.dispose(); barkMat.dispose(); }
  leafGeo = bladeGeometry(sp.shape); leafMat = organMaterial(sp.leaf); barkMat = organMaterial(sp.bark);
  leafMat.envMapIntensity = barkMat.envMapIntensity = ENV;
  YOUNG.set(sp.young);
  plantMesh = new PlantMesh(9000, T.maxBranches + 40, 2600);
  scene.add(plantMesh.group);
  newPlant(seed);
  document.querySelectorAll('#plants button').forEach((el, k) => el.classList.toggle('on', k === i));
  $('t-plant').textContent = sp.name; $('t-plant').title = sp.note;
}

// ------------------------------------------------------------------------------------------------
// Plant simulation. A branch is a polyline that only ever gets longer at its tip. Nodes along it carry
// a leaf and a dormant bud. Buds wake once the tip has moved on (or the tip is cut or burnt off).
const sim = { species: 0, seed: 1, rnd: Math.random, branches: [], root: null, time: 0, drive: 0, health: 1, dirty: true, lamp: false, prune: false,
  avgLight: 0, nearest: 99, burning: false, height: 0, scorched: 0, leafTotal: 0, cx: 0, cz: 0, growing: 0, waiting: 0, grownTotal: 0 };
const ageRate = () => T.ageBoost + (T.ageMature - T.ageBoost) * clamp(sim.grownTotal / T.midAge, 0, 1);

function makeBranch(parent, attachS, origin, dir, order, maxLen) {
  const b = { parent, attachS, order, maxLen, pts: [origin.clone(), origin.clone()], s: [0, 0], r: [0, 0], dir: dir.clone().normalize(), len: 0,
    nodes: [], children: [], nextNode: 0.05 + 0.05 * sim.rnd(), az: sim.rnd() * 6.283, dead: false, done: false, stalled: false, burn: 0, bare: 0,
    pruned: parent ? parent.pruned : 0, // how many times this spot has been cut; regrowth inherits it
    light: parent ? parent.light : 0.5, lraw: 0, lightNow: T.ambient, toLamp: new THREE.Vector3(0, 1, 0), load: 0 };
  if (parent) parent.children.push(b);
  sim.branches.push(b);
  return b;
}
function sideOf(dir, az, out) {
  _c.set(Math.abs(dir.y) < 0.9 ? 0 : 1, Math.abs(dir.y) < 0.9 ? 1 : 0, 0);
  _u.crossVectors(dir, _c).normalize(); _w.crossVectors(dir, _u);
  return out.copy(_u).multiplyScalar(Math.cos(az)).addScaledVector(_w, Math.sin(az));
}
function addNode(b) {
  const rnd = sim.rnd, L = clamp(b.light, 0, 1), tip = b.pts[b.pts.length - 1];
  b.az += 2.4 + (rnd() - 0.5) * 0.5;
  const nd = { s: b.len, pos: tip.clone(), dir: b.dir.clone(), side: sideOf(b.dir, b.az, new THREE.Vector3()), r: T.rTip, bud: 0, budT: 0, sprouted: false, leader: false,
    // grown in poor light: smaller leaves, further apart, fewer side shoots (leggy)
    leaf: { g: 0, size: T.leafSize * (0.55 + 0.45 * L) * (0.8 + 0.4 * rnd()) * (b.order === 3 ? 0.85 : 1), burn: 0, seed: rnd(), roll: (rnd() - 0.5) * 0.6, tint: 0.88 + 0.2 * rnd() } };
  if (b.order < 3 && b.len > 0.12 && (b.order > 0 || b.len >= b.maxLen * T.budFrom)) {
    // an unlucky seed must not leave a bare trunk: the trunk never goes more than two nodes without a bud
    const lucky = rnd() < T.branchP[b.order] * (0.35 + 0.85 * L);
    if (lucky || (b.order === 0 && b.bare >= 2)) { nd.bud = 1; b.bare = 0; } else b.bare++;
  }
  b.nodes.push(nd);
  b.nextNode = b.len + T.internode * (1.55 - 0.55 * L) * (0.85 + 0.3 * rnd());
}
function steer(b) {
  const rnd = sim.rnd, w = T.wander * (b.order ? 1 : 0.6) * 2, tip = b.pts[b.pts.length - 1];
  b.dir.x += (rnd() - 0.5) * w; b.dir.y += (rnd() - 0.5) * w + T.up[b.order]; b.dir.z += (rnd() - 0.5) * w;
  if (sim.lamp) b.dir.addScaledVector(b.toLamp, T.photo * b.lraw * (b.order ? 1 : 0.35)); // the trunk leans less than the limbs
  // keep out of the soil; weeping shoots may hang over the rim, but not into the table
  if (tip.y < (Math.hypot(tip.x, tip.z) < POT.soilR + 0.12 ? POT.soilY + 0.12 : 0.12)) b.dir.y += 0.3;
  b.dir.normalize();
}
function growBranch(b, d) {
  while (d > 1e-7) {
    const n = b.pts.length, room = T.seg - (b.len - b.s[n - 2]), step = Math.min(d, room);
    b.pts[n - 1].addScaledVector(b.dir, step); b.len += step; b.s[n - 1] = b.len; d -= step;
    if (b.len >= b.nextNode) addNode(b);
    if (step >= room - 1e-9) { b.pts.push(b.pts[n - 1].clone()); b.s.push(b.len); b.r.push(0); steer(b); }
  }
}
function sprout(b, nd, forced) {
  nd.bud = 0;
  if (sim.branches.length >= T.maxBranches) return;
  const rnd = sim.rnd, ang = forced && nd.leader ? 0.3 + 0.2 * rnd() : T.angle[0] + T.angle[1] * rnd();
  _d.copy(nd.dir).multiplyScalar(Math.cos(ang)).addScaledVector(nd.side, Math.sin(ang));
  let order, maxLen;
  if (forced) { order = nd.leader ? b.order : Math.min(3, b.order + 1); maxLen = Math.max(0.35, (b.maxLen - nd.s) * (nd.leader ? 0.95 : 0.7)); }
  else { order = b.order + 1; maxLen = b.maxLen * ((b.order ? 0.55 : 0.75) + 0.3 * rnd()) * (1 - 0.3 * nd.s / b.maxLen); } // main limbs nearly as long as the trunk
  makeBranch(b, nd.s, nd.pos, _d, order, maxLen);
  nd.sprouted = true;
}
// The tip is gone (cut or burnt): wake the top buds. The highest one takes over as the new leader.
function releaseBuds(b) {
  const free = b.nodes.filter((n) => !n.sprouted && n.s > b.len - 0.6);
  if (!free.length && !b.children.length) { // bare stump: push a fresh shoot from the cut
    const n = b.pts.length, dir = new THREE.Vector3().subVectors(b.pts[n - 1], b.pts[Math.max(0, n - 3)]);
    if (dir.lengthSq() < 1e-8) dir.copy(UP);
    dir.normalize();
    const nd = { s: Math.max(0, b.len - 0.012), pos: b.pts[n - 1].clone().addScaledVector(dir, -0.012), dir, side: sideOf(dir, sim.rnd() * 6.283, new THREE.Vector3()), r: T.rTip, bud: 0, budT: 0, sprouted: false, leader: false, leaf: null };
    b.nodes.push(nd); free.push(nd);
  }
  free.slice(-2).reverse().forEach((n, k) => { n.bud = 2; n.budT = 0.25 + 0.25 * k; n.leader = k === 0; });
}

function newPlant(seed) {
  sim.seed = seed; sim.rnd = mulberry32(seed);
  sim.branches = []; sim.drive = 0; sim.health = 1; sim.grownTotal = 0; water.queue.length = 0; water.flow = 0; water.held = false; water.burst = 0;
  water.level = 0; water.landing = 0; water.soak = 0; // every new plant starts in a dry pot
  for (const d of debris) { scene.remove(d.g); d.pm.dispose(); }
  debris.length = 0;
  const rnd = sim.rnd;
  sim.root = makeBranch(null, 0, new THREE.Vector3((rnd() - 0.5) * 0.06, POT.soilY - 0.02, (rnd() - 0.5) * 0.06),
    new THREE.Vector3((rnd() - 0.5) * 0.3, 1, (rnd() - 0.5) * 0.3), 0, T.trunkLen * (0.9 + 0.2 * rnd()));
  growBranch(sim.root, 0.17); // a seedling, so the pot is not empty
  for (const n of sim.root.nodes) n.leaf.g = 0.55;
  sim.dirty = true;
  $('t-seed').textContent = seed;
}

const camFwd = new THREE.Vector3();
function lightAt(p, toLamp) {
  const d = _p.subVectors(camera.position, p).length();
  toLamp.copy(_p).multiplyScalar(1 / Math.max(d, 1e-4));
  if (!sim.lamp) return { d, L: 0 };
  const base = d <= T.idealDist ? 1 : 1 / (1 + ((d - T.idealDist) / T.falloff) ** 2);
  // the beam: a spot around the centre of the view. Close = a small hot spot, far = wide but weak.
  const cone = sstep(-toLamp.dot(camFwd), Math.cos(T.coneOut), Math.cos(T.coneIn));
  // which side of the plant this tip is on. Tips near the middle count as lit from anywhere,
  // tips out on a side are lit only if that side faces the lamp (or the lamp is overhead).
  const ox = p.x - sim.cx, oz = p.z - sim.cz; // measured from the middle of the plant, which may lean away from the pot
  const h = Math.hypot(ox, oz), dotH = h > 1e-4 ? (ox * toLamp.x + oz * toLamp.z) / h : 0;
  const side = T.shade + (1 - T.shade) * sstep(dotH + toLamp.y, -0.2, 0.7);
  const facing = 1 + (side - 1) * sstep(h, 0.1, 0.65);
  const elev = 0.75 + 0.25 * clamp(toLamp.y * 2 + 0.5, 0, 1); // light from below counts for less
  return { d, L: base * cone * facing * elev };
}
const burnRate = (d) => ((T.burnDist - d) / T.burnDist) * T.burnRate * (water.level <= 0 ? T.dryBurn : 1);

function stepLight(dt) {
  let sum = 0, cnt = 0, nearest = 99, burning = false, top = POT.soilY, scorch = 0, leaves = 0, burnSum = 0;
  let mx = 0, mz = 0;
  for (const b of sim.branches) { const t = b.pts[b.pts.length - 1]; top = Math.max(top, t.y); mx += t.x + b.pts[0].x; mz += t.z + b.pts[0].z; }
  sim.cx = mx / (sim.branches.length * 2); sim.cz = mz / (sim.branches.length * 2);
  const k = 1 - Math.exp(-dt / T.lightMemory);
  let waiting = 0; // tips that have gone as far as their light allows
  camera.getWorldDirection(camFwd);
  for (const b of sim.branches) {
    const { d, L } = lightAt(b.pts[b.pts.length - 1], b.toLamp);
    b.lraw = L; b.lightNow = T.ambient + (1 - T.ambient) * L;
    b.light += (b.lightNow - b.light) * k;
    nearest = Math.min(nearest, d);
    if (!b.dead && !b.done) { if (b.stalled) waiting++; else { sum += b.lightNow; cnt++; } }
    if (!b.dead) {
      if (sim.lamp && d < T.burnDist) {
        b.burn = Math.min(1, b.burn + burnRate(d) * dt); burning = true;
        if (b.burn >= 1) { b.dead = true; releaseBuds(b); sim.dirty = true; } // tip burnt off
      } else if (b.burn > 0) b.burn = Math.max(0, b.burn - 0.04 * dt);
    }
    for (const nd of b.nodes) {
      const lf = nd.leaf; if (!lf) continue;
      leaves++; burnSum += lf.burn; if (lf.burn > 0.5) scorch++;
      const dl = camera.position.distanceTo(nd.pos);
      nearest = Math.min(nearest, dl);
      if (sim.lamp && dl < T.burnDist && lf.burn < 1) { lf.burn = Math.min(1, lf.burn + burnRate(dl) * dt); burning = true; sim.dirty = true; }
    }
  }
  sim.avgLight = cnt ? sum / cnt : 0; sim.growing = cnt; sim.waiting = waiting; sim.nearest = nearest; sim.burning = burning;
  sim.height = top - POT.soilY; sim.scorched = scorch; sim.leafTotal = leaves;
  sim.health = 1 - 0.6 * (leaves ? burnSum / leaves : 0); // scorched foliage slows the whole plant
}

function stepGrowth(dt) {
  if (sim.drive < 0.003) return;
  let grown = 0;
  const age = ageRate();
  for (const b of sim.branches.slice()) {
    const g = sim.drive * b.lightNow * sim.health * age * dt; // local growth "energy" this frame: water x light x age
    if (!b.dead && !b.done) {
      // a well lit branch reaches further; a shaded one stalls short and waits for light
      const reach = b.maxLen * (T.reach[0] + (T.reach[1] - T.reach[0]) * clamp(b.light, 0, 1));
      b.stalled = b.len >= reach && b.light < T.litDone;
      if (b.len >= reach && !b.stalled) b.done = true; // went as far as it could in decent light: finished
      else if (!b.stalled) {
        const d = T.speed * g * (1 - b.burn) * Math.max(0.15, 1 - (b.len / reach) ** 3);
        growBranch(b, d); grown += d;
      }
    }
    for (const nd of b.nodes) {
      const lf = nd.leaf;
      if (lf && lf.burn < 1 && lf.g < 1) lf.g = Math.min(1, lf.g + g * T.leafRate);
      if (nd.bud === 1 && (b.len - nd.s > T.apical || b.dead || b.done)) sprout(b, nd, false);
      else if (nd.bud === 2) { nd.budT -= g; if (nd.budT <= 0) sprout(b, nd, true); }
    }
  }
  water.level = Math.max(0, water.level - T.useRate * grown); // growing drinks from the pot
  sim.grownTotal += grown; // the plant's age; pruning does not make it younger
  sim.dirty = true;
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
    pts: [cp.clone(), ...b.pts.slice(i + 1)], s: [0, ...b.s.slice(i + 1).map((x) => x - s)], r: [cr, ...b.r.slice(i + 1)],
    nodes: b.nodes.filter((n) => n.s > s), children: b.children.filter((c) => c.attachS > s) };
  b.nodes = b.nodes.filter((n) => n.s <= s); b.children = b.children.filter((c) => c.attachS <= s);
  frag.nodes.forEach((n) => { n.s -= s; }); frag.children.forEach((c) => { c.attachS -= s; c.parent = frag; });
  b.pts = b.pts.slice(0, i + 1); b.pts.push(cp); b.s = b.s.slice(0, i + 1); b.s.push(s); b.r = b.r.slice(0, i + 1); b.r.push(cr);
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
// Input
const btnWater = $('btn-water'), btnLight = $('btn-light'), btnPrune = $('btn-prune');
function waterDown() { if (water.held) return; water.held = true; water.heldT = 0; btnWater.classList.add('on'); }
function waterUp() { if (!water.held) return; water.held = false; water.burst = Math.max(0, T.tapTime - water.heldT); btnWater.classList.remove('on'); }
btnWater.addEventListener('pointerdown', (e) => { e.preventDefault(); waterDown(); });
addEventListener('pointerup', waterUp); addEventListener('pointercancel', waterUp); addEventListener('blur', waterUp);
btnWater.addEventListener('contextmenu', (e) => e.preventDefault());

function setLamp(on) { sim.lamp = on; btnLight.classList.toggle('on', on); btnLight.firstChild.textContent = `💡 Light: ${on ? 'on' : 'off'}`; }
function setPrune(on) {
  sim.prune = on; btnPrune.classList.toggle('on', on); btnPrune.firstChild.textContent = `✂️ Prune: ${on ? 'on' : 'off'}`;
  // while pruning, the left button belongs to the shears; orbit with the right button
  controls.mouseButtons = { LEFT: on ? null : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  renderer.domElement.style.cursor = on ? 'none' : 'grab';
}
btnLight.onclick = () => setLamp(!sim.lamp);
btnPrune.onclick = () => setPrune(!sim.prune);
$('btn-reset').onclick = () => newPlant(1 + Math.floor(Math.random() * 99999));
addEventListener('keydown', (e) => {
  if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
  if (e.code === 'Space') { e.preventDefault(); waterDown(); }
  else if (e.key === 'l' || e.key === 'L') setLamp(!sim.lamp);
  else if (e.key === 'p' || e.key === 'P') setPrune(!sim.prune);
  else if (e.key === 'r' || e.key === 'R') newPlant(1 + Math.floor(Math.random() * 99999));
  else if (e.key >= '1' && e.key <= String(SPECIES.length)) setSpecies(+e.key - 1);
});
// plant picker in the menu
SPECIES.forEach((sp, i) => {
  const el = document.createElement('button');
  el.innerHTML = `🌿 ${i + 1} · ${sp.name}<small>${sp.note}</small>`;
  el.onclick = () => setSpecies(i);
  $('plants').appendChild(el);
});
addEventListener('keyup', (e) => { if (e.code === 'Space') waterUp(); });
addEventListener('pointermove', (e) => {
  if (mouse.x > -900) tool.shake = Math.min(T.shakeMax, tool.shake + Math.hypot(e.clientX - mouse.x, e.clientY - mouse.y) * T.shakeGain);
  mouse.x = e.clientX; mouse.y = e.clientY; mouse.over = e.target === renderer.domElement;
});
renderer.domElement.addEventListener('pointerdown', (e) => { if (sim.prune && e.button === 0) { mouse.x = e.clientX; mouse.y = e.clientY; placeTool(); snip(); } });
renderer.domElement.addEventListener('pointerleave', () => { mouse.over = false; });

let toastT = 0;
function toast(msg) { const el = $('toast'); el.textContent = msg; el.style.opacity = 1; toastT = 1.6; }

// ------------------------------------------------------------------------------------------------
// Overlay (shears) and HUD
const overlay = $('overlay'), octx = overlay.getContext('2d');
function placeTool() {
  const a = T.tremor + tool.shake, t = sim.time;
  tool.x = mouse.x + a * (Math.sin(t * 5.1) * 0.6 + Math.sin(t * 8.3 + 1.3) * 0.4);
  tool.y = mouse.y + a * (Math.cos(t * 4.3 + 0.5) * 0.6 + Math.sin(t * 7.1) * 0.4);
}
function drawOverlay() {
  const dpr = Math.min(devicePixelRatio, 2);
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
let hudT = 0;
function drawHud(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  const growth = sim.drive * sim.avgLight * sim.health, dry = water.level <= 0;
  $('t-growth').textContent = Math.round(growth * 100) + '%' + (dry ? ' · needs water' : !sim.lamp ? ' · needs light' : sim.growing ? '' : sim.waiting ? ' · light another side' : ' · fully grown');
  $('m-growth').firstChild.style.width = Math.min(100, growth * 100) + '%';
  $('t-water').textContent = Math.round(water.level * 100) + '%' + (water.level >= 0.99 ? ' · full' : water.flow > 0 ? ' · pouring' : dry ? ' · dry' : water.soak < T.soakDelay ? ' · soaking in' : '');
  $('t-water').className = dry ? 'warn' : '';
  $('m-water').firstChild.style.width = water.level * 100 + '%';
  const ar = ageRate(), a = sim.grownTotal / T.midAge;
  $('t-age').textContent = `${a < 0.25 ? 'seedling' : a < 1 ? 'young' : 'mature'} · growth ×${ar.toFixed(1)}`;
  const lt = $('light-text'), d = sim.nearest;
  lt.className = sim.lamp && d < T.burnDist ? 'warn' : '';
  lt.textContent = !sim.lamp ? 'off (barely grows)' : d < T.burnDist ? (dry ? `TOO CLOSE, DRY: burning ×${T.dryBurn}` : 'TOO CLOSE: burning')
    : d < T.idealDist + 0.5 * T.falloff ? 'strong, narrow' : d < T.idealDist + T.falloff ? 'medium' : 'weak, wide';
  $('light-mark').style.left = clamp(d / 14, 0, 1) * 100 + '%';
  $('light-mark').style.opacity = sim.lamp ? 1 : 0.3;
  $('t-height').textContent = sim.height.toFixed(2);
  $('t-count').textContent = `${sim.branches.length} / ${plantMesh.leafCount || 0}`;
  $('t-burn').textContent = sim.scorched;
  const glow = $('glow'); glow.classList.toggle('on', sim.lamp); glow.classList.toggle('hot', sim.lamp && sim.burning);
}

// ------------------------------------------------------------------------------------------------
// Frame
function resize() {
  const w = Math.max(innerWidth, 320), h = Math.max(innerHeight, 240), pr = Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(pr); renderer.setSize(w, h); composer.setPixelRatio(pr); composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  overlay.width = w * pr; overlay.height = h * pr; overlay.style.width = w + 'px'; overlay.style.height = h + 'px';
}
addEventListener('resize', resize);

const tmp = new THREE.Vector3();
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
  stepLight(dt);
  stepGrowth(dt);
  stepDebris(dt);
  if (sim.dirty) { sim.dirty = false; updateRadii(); plantMesh.update(sim.branches); }
  // keep the plant framed as it gets taller
  const ty = POT.soilY + Math.max(0.45, sim.height * 0.42), dy = (ty - controls.target.y) * (1 - Math.exp(-dt / 1.5));
  controls.target.y += dy; camera.position.y += dy;
  lamp.intensity += ((sim.lamp ? 55 : 0) - lamp.intensity) * (1 - Math.exp(-dt / 0.15));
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
  composer.render();
  drawOverlay();
}

resize(); setLamp(false); setPrune(false);
{ // ?plant=2&seed=7 opens plant 2 with seed 7
  const q = new URLSearchParams(location.search);
  setSpecies(clamp((+q.get('plant') || 1) - 1, 0, SPECIES.length - 1), +q.get('seed') || undefined);
}
frame();
// handles for tuning from the console: __demo.T.speed = 0.3, __demo.fast(20) to run 20 s with the pot kept full, etc.
window.__demo = { T, sim, water, camera, controls, newPlant, setSpecies, SPECIES, setLamp, setPrune, snip, findCuts, cutBranch, tool, mouse, step, render, waterDown, waterUp, debris,
  fast(seconds) { for (let i = 0; i < seconds * 30; i++) { sim.time += 1 / 30; water.level = 1; water.soak = T.soakDelay; sim.drive = 1; stepLight(1 / 30); stepGrowth(1 / 30); } sim.dirty = true; } };
