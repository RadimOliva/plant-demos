// Loop Demo 4: Loop Demo 3's stage and controls (one plain light to hold, shears) on a new plant engine.
// The plant is one parametric generator in three separate layers:
//   plant.js     structure: a tree of units (stem segment + node with leaves and buds) and the active tips
//   skeleton.js  the turtle walk that gives every unit its points and frame
//   view.js      meshes: the Lab's leaf blades and organ material, the Flora generator's flowers, a tube for the stems
// This file only feeds the light into plant.tick() and the shears into plant.prune().
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Plant, PRESETS, mulberry32 } from './plant.js';
import { Skeleton } from './skeleton.js';
import { PlantView } from './view.js';
import { shared as organShared } from '../Lab/organs.js';
import { shared as floraShared } from '../Flora/ribbon.js';
import { FORMS, SCHEMES } from '../Flora/flora.js';

// ------------------------------------------------------------------------------------------------
// TUNING of the demo around the plant: light, feedback, shears. The plant's own numbers are species parameters
// (PRESETS in plant.js). Both can be changed live from the settings menu (top left).
const T = {
  // the light
  budget: 750,        // seconds of held light one plant gets. Maturity is the share of it used, at any intensity.
  smooth: 0.25,       // the slider is averaged over about this long before growth sees it (s), so thumb jitter does not show
  // fast feedback, before any structure has grown
  feel: 0.06,         // how quickly leaves and tips answer the light (s)
  tilt: 0.5,          // how far leaves lift toward the lamp at full intensity
  tipGlow: 1.0,       // how much growing tips brighten at full intensity
  // the lamp: one point above the plant, shining straight down
  lampMin: 4.2,       // lowest the lamp hangs (scene height)
  lampGap: 1.9,       // it rises to stay at least this far above the top of the plant
  lampBright: 1.3,    // how bright the lit plant looks at full intensity
  // flowers and debug
  bloom: 4,           // seconds of light a flower takes to open
  showBuds: false,    // draw a dot on every dormant bud
  // pruning
  bite: 13,           // shears radius (screen px)
  cutThrough: true,   // true: cut every stem under the shears, even hidden ones
  tremor: 3,          // resting hand wobble (px)
  shakeGain: 0.12, shakeMax: 26, shakeDecay: 0.3, // extra wobble from moving the mouse
};

const POT = { soilY: 0.6, soilR: 0.41 };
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
organShared.renderer = renderer; organShared.lite = MOBILE; // must be set before any organ material is made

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
// The AO pass draws the scene's normals with one plain material. Two things must sit that pass out: the texture background
// (three r160 quirk, see Lab/bench.js), and Flora's ribbons, which only get their shape in their own vertex shader and
// would be drawn there as flat unbent grids.
{
  const ov = gtao.overrideVisibility.bind(gtao), rv = gtao.restoreVisibility.bind(gtao), hidden = [];
  let saved = null;
  gtao.overrideVisibility = () => {
    ov(); saved = scene.background; scene.background = null;
    scene.traverse((o) => { if (o.userData.noAO && o.visible) { o.visible = false; hidden.push(o); } });
  };
  gtao.restoreVisibility = () => { rv(); scene.background = saved; for (const o of hidden) o.visible = true; hidden.length = 0; };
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
// The plant. Nothing happens while the light is off: no growth and no decay.
const sim = { time: 0, prune: false,
  held: false,   // the light button is down
  I: 0,          // where the slider sits: 0 at the bottom, 1 at the top
  Is: 0,         // the same, averaged over T.smooth. This is the intensity growth gets.
  glow: 0,       // the fast visual answer to the light: 0 dark, up to 1 lit at full intensity
  used: 0,       // seconds of light used so far
  height: 0,
  seed: 1,       // same seed + same inputs = same plant
  preset: 'default' };
const species = JSON.parse(JSON.stringify(PRESETS[sim.preset])); // the parameter set new plants start from; the settings menu edits it
let plant = null, skel = null;
let view = null;
// The meshes are made for one set of organ settings (leaf shape, stem style, spines); make them again when those change.
function newView() {
  const opened = view && view.bloomAt;
  if (view) { scene.remove(view.group); view.dispose(); }
  view = new PlantView(species, { lite: MOBILE, buds: T.showBuds, bloom: T.bloom }); scene.add(view.group);
  if (opened) view.bloomAt = opened; // flowers that were open stay open
}
newView();
const FLOOR = 0.012; // nothing grows below the table: stems that reach it trail along it
const _v4 = new THREE.Vector4();
const maturity = () => clamp(sim.used / T.budget, 0, 1);
const lit = () => sim.held && sim.used < T.budget;

function newPlant() {
  plant = new Plant(species, sim.seed);
  skel = new Skeleton([0, POT.soilY - 0.02, 0], FLOOR);
  view.fresh = true; view.bloomAt.clear();
  sim.used = 0; sim.glow = 0; sim.Is = sim.I;
  for (const d of debris) { scene.remove(d.g); d.view.dispose(); }
  debris.length = 0;
  syncPlant(true);
}
// The light. Growth follows the averaged slider; the tips follow the raw one almost at once.
function stepLight(dt) {
  const on = lit();
  if (on) sim.Is += (sim.I - sim.Is) * (1 - Math.exp(-dt / Math.max(T.smooth, 1e-3)));
  const want = on ? 0.3 + 0.7 * sim.I : 0;
  sim.glow += (want - sim.glow) * (1 - Math.exp(-dt / Math.max(T.feel, 1e-3)));
  if (Math.abs(sim.glow - want) < 1e-3) sim.glow = want;
}
function stepGrowth(dt) {
  if (!lit()) return; // released means frozen
  sim.used = Math.min(T.budget, sim.used + dt); // maturity: the same per second at any intensity
  plant.tick(dt, sim.Is);
  ticked = true;
}
// Pass the plant's changes down the layers: structure -> skeleton -> meshes. Nothing is touched on a frame where nothing
// grew, nothing was cut and the tips' glow did not move.
let ticked = false, shownGlow = -1;
const perf = { syncs: 0, ms: 0 };
function syncPlant(force) {
  const ch = plant.changes, glow = sim.glow * T.tipGlow;
  view.tilt.value = sim.glow * T.tilt;       // leaves lift toward the lamp: one uniform, no geometry
  floraShared.uAge.value = plant.time;       // flowers open on the plant's own growth clock
  if (!force && !ticked && !view.fresh && !ch.structure && !ch.born.length && !ch.touched.size && glow === shownGlow) return;
  const t0 = performance.now();
  skel.sync(plant);
  view.sync(plant, skel, glow);
  plant.clearChanges();
  perf.syncs++; perf.ms += performance.now() - t0;
  ticked = false; shownGlow = glow;
  sim.height = skel.top - POT.soilY;
}
// Rebuild the plant from its seed and input log and compare structure hashes.
function replayTest() {
  const t0 = performance.now(), copy = Plant.replay(plant.initial, plant.seed, plant.log), a = plant.hash(), b = copy.hash();
  return { ok: a === b, hash: a, replayHash: b, units: plant.units.size, inputs: plant.log.length, ms: Math.round(performance.now() - t0) };
}

// ------------------------------------------------------------------------------------------------
// Pruning. The shears cut EVERY stem under their circle, at any depth, so rotate for a clear shot.
// The circle wobbles (hand tremor), more so right after the mouse moved.
const mouse = { x: -999, y: -999, over: false }, tool = { x: 0, y: 0, shake: 0, snip: 0 };
const debris = [];
let hits = [];
const vp = new THREE.Matrix4();

// The cuts the shears would make at this screen point: [{ id: unit to pass to plant.prune, remove, x, y: where the cut lands }]
function findCuts(px, py) {
  const W = innerWidth, H = innerHeight, found = new Map();
  vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const pxScale = (H / 2) * camera.projectionMatrix.elements[5];
  const proj = (p) => { _v4.set(p[0], p[1], p[2], 1).applyMatrix4(vp); return _v4.w > 0.05 ? [(_v4.x / _v4.w * 0.5 + 0.5) * W, (-_v4.y / _v4.w * 0.5 + 0.5) * H, _v4.w] : null; };
  for (const u of plant.units.values()) {
    const b = skel.bones.get(u.id), a = b && proj(b.p0), c = b && proj(b.p1);
    if (!a || !c) continue;
    const dx = c[0] - a[0], dy = c[1] - a[1], l2 = dx * dx + dy * dy;
    const t = l2 > 1e-6 ? clamp(((px - a[0]) * dx + (py - a[1]) * dy) / l2, 0, 1) : 0;
    const dist = Math.hypot(px - a[0] - dx * t, py - a[1] - dy * t) - u.radius * pxScale / c[2];
    if (dist >= T.bite) continue;
    const cut = plant.cutTarget(u.id), n = cut && proj(skel.bones.get(cut.node).p1); // the cut lands on the node below
    if (!n) continue;
    const key = cut.remove >= 0 ? cut.remove : -1 - cut.node, prev = found.get(key);
    if (!prev || dist < prev.dist) found.set(key, { id: u.id, remove: cut.remove, dist, x: n[0], y: n[1], depth: n[2] });
  }
  const out = [...found.values()];
  if (!T.cutThrough && out.length > 1) return [out.reduce((a, h) => (h.depth < a.depth ? h : a))];
  // a stem already going with a cut further down does not need its own cut
  const going = new Set(out.map((h) => h.remove));
  return out.filter((h) => {
    const top = plant.units.get(h.remove);
    for (let u = top && plant.units.get(top.parent); u; u = plant.units.get(u.parent)) if (going.has(u.id)) return false;
    return true;
  });
}
function snip() {
  tool.snip = 0.18;
  let n = 0;
  for (const h of findCuts(tool.x, tool.y)) n += plant.prune(h.id);
  if (n) dropCut(plant.changes.removed);
  syncPlant(true);
  return n;
}
// The cut part falls away: the removed units, drawn once by a view of their own, tumbling as one piece.
function dropCut(units) {
  const first = skel.bones.get(units[0].id).p0, at = new THREE.Vector3(first[0], first[1], first[2]);
  const cut = { units: new Map(units.map((u) => [u.id, u])), tips: [], params: plant.params, time: plant.time, full: true, changes: { structure: true, born: [], touched: new Set() } };
  const v = new PlantView(species, { lite: MOBILE, bloom: T.bloom });
  v.bloomAt = view.bloomAt; // open flowers stay open as they fall
  v.sync(cut, skel, 0);     // their bones are still in the skeleton at this point
  const g = new THREE.Group(); g.position.copy(at); v.group.position.copy(at).negate(); g.add(v.group); scene.add(g);
  debris.push({ g, view: v, t: 0, v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.35, (Math.random() - 0.5) * 0.5),
    axis: new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.3, Math.random() - 0.5).normalize(), spin: 1 + Math.random() * 2 });
}
function stepDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.t += dt; d.v.y -= 5 * dt;
    d.g.position.addScaledVector(d.v, dt); d.g.rotateOnAxis(d.axis, d.spin * dt);
    if (d.g.position.y < 0.05) { d.g.position.y = 0.05; d.v.set(0, 0, 0); d.spin = 0; d.t = Math.max(d.t, 1.2); }
    d.g.scale.setScalar(clamp((1.7 - d.t) / 0.5, 0.001, 1));
    if (d.t > 1.7) { scene.remove(d.g); d.view.dispose(); debris.splice(i, 1); }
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
function restart() { newPlant(); setPrune(false); hudT = 0; fit = 0; } // fit = 0: frame the new plant from scratch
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
// Parameter panel, changeable while the demo runs. Two kinds of rows: species parameters (a path into the plant's parameter
// set; the change goes through plant.set(), so it is in the input log and applies to new growth only), and the demo's own
// tuning in T (kept in this browser until "Reset to defaults"). A row with only a name is a heading. After the label comes
// min, max, step for a slider, a list for a choice, 'bool' for a switch or 'color'. A value that is a [low, middle, high]
// list gets one slider for each.
const SPECIES = [
  ['Growth'],
  ['unitsPerSecond', 'Units per second (shared by all tips)', 0.1, 20, 0.05],
  ['maxUnits', 'Most units', 100, 3000, 50],
  ['seedUnits', 'Seedling units (next plant)', 1, 6, 1],
  ['segmentLength', 'Segment length', 0.002, 0.4, 0.002],
  ['orderLengthRatio', 'Length ratio per branch order', 0.4, 1.2, 0.02],
  ['tipRadius', 'Stem radius at birth', 0.002, 0.12, 0.001],
  ['radiusExponent', 'Stem radius rule: exponent', 1.5, 12, 0.1],
  ['Leaves'],
  ['leavesPerNode', 'Leaves per node', 1, 8, 1],
  ['divergenceAngle', 'Divergence angle (deg)', 0, 180, 0.5],
  ['leafSize', 'Leaf size', 0, 1, 0.01],
  ['Branching'],
  ['branchAngle', 'Branch angle (deg)', 5, 90, 1],
  ['tropism.x', 'Tropism vector x', -1, 1, 0.05],
  ['tropism.y', 'Tropism vector y (up +, down -)', -1, 1, 0.05],
  ['tropism.z', 'Tropism vector z', -1, 1, 0.05],
  ['tropism.strength', 'Tropism strength', 0, 0.8, 0.01],
  ['budWakeRule.type', 'Buds wake', ['pruneOnly', 'distanceFromTip', 'always']],
  ['budWakeRule.n', '...units behind the tip', 1, 12, 1],
  ['maxBranchOrder', 'Highest branch order', 0, 12, 1],
  ['pruneWakes', 'Buds one cut wakes', 1, 8, 1],
  ['Flowering'],
  ['tipFate', 'Tip fate', ['indeterminate', 'terminalFlower']],
  ['takeoverBuds', 'Side buds that take over', 0, 3, 1],
  ['flowerPosition', 'Flower position', ['terminal', 'axillary']],
  ['inflorescence', 'Inflorescence', ['single', 'spike', 'umbel', 'cluster']],
  ['flower.after', 'Flowers after (units)', 1, 60, 1],
  ['flower.count', 'Flowers', 1, 40, 1],
  ['flower.scapeLength', 'Flower stalk length', 0, 2, 0.02],
  ['flower.spacing', 'Spacing along the axis', 0.005, 0.1, 0.005],
  ['flower.rayLength', 'Ray length', 0, 0.4, 0.01],
  ['flower.rayAngle', 'Ray angle (deg)', 0, 120, 1],
  ['flower.divergence', 'Flower spiral (deg)', 0, 180, 0.5],
  ['flower.size', 'Flower size', 0.02, 0.3, 0.005],
  ['Organs'],
  ['organs.leafShape', 'Leaf shape', ['ovate', 'round', 'lance', 'none']],
  ['organs.leafLift', 'Leaf lift', 0, 3, 0.05],
  ['organs.leafColor', 'Leaf colour', 'color'],
  ['organs.leafTipColor', 'Leaf tip colour', 'color'],
  ['organs.leafGlow', 'Leaf vein glow', 'color'],
  ['organs.stemStyle', 'Stem style', ['thin', 'woody', 'succulent']],
  ['organs.spines', 'Spines', 'bool'],
  ['organs.spineLength', 'Spine length', 0.01, 0.15, 0.005],
  ['organs.flowerSeed', 'Flower seed (Flora)', 1, 200, 1],
  ['organs.flowerForm', 'Flower form', ['auto', ...FORMS]],
  ['organs.flowerScheme', 'Flower colours', ['auto', ...SCHEMES]],
  ['What intensity does'],
  ['light.segLen', 'Segment length ×', 0.2, 3, 0.05],
  ['light.leafSize', 'Leaf and flower size ×', 0.2, 2.5, 0.05],
  ['light.radius', 'Stem thickness ×', 0.3, 2.5, 0.05],
  ['Jitter (cosmetic, from the seed)'],
  ['jitterAngle', 'Angle (deg)', 0, 8, 0.25],
  ['jitterSize', 'Size (share)', 0, 0.2, 0.01],
];
const SETTINGS = [
  ['Demo: light and pace'],
  ['budget', 'Light per plant (s)', 20, 1800, 5],
  ['smooth', 'Slider averaging (s)', 0, 1, 0.05],
  ['Demo: feedback'],
  ['feel', 'Response time (s)', 0.01, 0.5, 0.01],
  ['tilt', 'Leaf tilt toward light', 0, 1.5, 0.05],
  ['tipGlow', 'Tip brightening', 0, 3, 0.1],
  ['lampBright', 'Lamp brightness', 0.2, 3, 0.1],
  ['Demo: flowers and debug'],
  ['bloom', 'Flower opening (s)', 0.5, 20, 0.5],
  ['showBuds', 'Show dormant buds', 'bool'],
  ['Demo: pruning'],
  ['tremor', 'Shears wobble (px)', 0, 10, 0.5],
];
const DEFAULTS = JSON.parse(JSON.stringify(T)), STORE = 'loopdemo4.tuning.v1';
try {
  const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
  for (const [k] of SETTINGS) if (k in T && k in saved && Array.isArray(saved[k]) === Array.isArray(T[k])) T[k] = saved[k];
} catch {}
const getPath = (o, path) => path.split('.').reduce((x, k) => x[k], o);
// a species parameter changes for the living plant (logged) and for the plants made after it
function setSpecies(path, v) {
  const keys = path.split('.'), last = keys.pop();
  keys.reduce((x, k) => x[k], species)[last] = v;
  plant.set(path, v);
  if (path.startsWith('organs.') || ['leavesPerNode', 'inflorescence', 'flowerPosition'].includes(path)) newView(); // the meshes depend on these
}
let refreshPanel = () => {};
// Switch species: the whole parameter set is replaced and a new plant starts.
function loadPreset(name) {
  sim.preset = name;
  for (const k in species) delete species[k];
  Object.assign(species, JSON.parse(JSON.stringify(PRESETS[name])));
  newView(); restart(); refreshPanel();
}
{
  const panel = $('settings'), rows = $('set-rows'), refresh = [];
  const save = () => { const out = {}; for (const [k] of SETTINGS) if (k in T) out[k] = T[k]; try { localStorage.setItem(STORE, JSON.stringify(out)); } catch {} };
  const el = (tag, text) => { const e = document.createElement(tag); if (text) e.textContent = text; return e; };
  const addRow = (label, get, set, a, b, c) => {
    const row = el('label'), val = el('b');
    let inp, show;
    if (Array.isArray(a)) { // a choice
      inp = el('select'); for (const o of a) { const op = el('option', o); op.value = o; inp.append(op); }
      show = () => { inp.value = get(); }; inp.addEventListener('change', () => { set(inp.value); hudT = 0; });
    } else if (a === 'bool') {
      inp = el('input'); inp.type = 'checkbox';
      show = () => { inp.checked = !!get(); }; inp.addEventListener('change', () => { set(inp.checked); hudT = 0; });
    } else if (a === 'color') {
      inp = el('input'); inp.type = 'color';
      show = () => { inp.value = get(); }; inp.addEventListener('input', () => { set(inp.value); });
    } else {
      inp = el('input'); inp.type = 'range'; inp.min = a; inp.max = b; inp.step = c;
      show = () => { inp.value = get(); val.textContent = +(+get()).toFixed(4); };
      inp.addEventListener('input', () => { set(+inp.value); val.textContent = +(+inp.value).toFixed(4); hudT = 0; });
    }
    row.append(el('span', label), inp, val); rows.append(row); refresh.push(show); show();
  };
  const build = (list, get, set) => {
    for (const [k, label, a, b, c] of list) {
      if (label === undefined) rows.append(el('h3', k));
      else if (Array.isArray(get(k))) {
        rows.append(el('h4', label));
        ['Low', 'Middle', 'High'].forEach((n, i) => addRow(n, () => get(k)[i], (v) => set(k + '.' + i, v), a, b, c));
      } else addRow(label, () => get(k), (v) => set(k, v), a, b, c);
    }
  };
  rows.append(el('h3', 'Species'));
  addRow('Preset', () => sim.preset, loadPreset, Object.keys(PRESETS));
  for (const op of rows.querySelectorAll('select option')) op.textContent = PRESETS[op.value].name;
  build(SPECIES, (k) => getPath(species, k), setSpecies);
  build(SETTINGS, (k) => T[k], (k, v) => { T[k] = v; save(); if (k === 'showBuds' || k === 'bloom') newView(); });
  refreshPanel = () => refresh.forEach((f) => f());
  $('btn-settings').onclick = () => { panel.hidden = !panel.hidden; };
  $('set-close').onclick = () => { panel.hidden = true; };
  $('set-new').onclick = restart;
  $('set-defaults').onclick = () => { // the demo's tuning and the current preset's own values; the living plant keeps what it has grown
    for (const [k] of SETTINGS) if (k in DEFAULTS) T[k] = JSON.parse(JSON.stringify(DEFAULTS[k]));
    try { localStorage.removeItem(STORE); } catch {}
    for (const [k, label] of SPECIES) {
      if (label === undefined) continue;
      const d = getPath(PRESETS[sim.preset], k);
      if (Array.isArray(d)) d.forEach((v, i) => setSpecies(k + '.' + i, v)); else if (d !== getPath(species, k)) setSpecies(k, d);
    }
    refreshPanel(); hudT = 0;
  };
  $('set-replay').onclick = () => {
    const r = replayTest();
    $('set-note').textContent = `${r.ok ? 'PASS' : 'FAIL'} · ${r.units} units · ${r.inputs} inputs · ${r.hash}${r.ok ? '' : ' ≠ ' + r.replayHash}`;
  };
  $('set-sheet').onclick = contactSheet;
  $('sheet').onclick = () => { $('sheet').hidden = true; };
}

// ------------------------------------------------------------------------------------------------
// Contact sheet: every preset at three growth stages, all from the same code path. Each preset is grown once at middle
// light, with a scripted cut or two for the species that only branch where cut; a stage is that plant's input log
// replayed up to that moment. Stages are counted in units made, because the species grow at very different rates.
const SHEET = { w: 230, h: 310,
  stages: { default: [14, 45, 110], vine: [14, 45, 120], rosette: [8, 20, 45], tree: [40, 150, 450], cactus: [10, 25, 60], bulb: [8, 11, 99] }, // 99: until it has finished flowering
  cuts: { default: [[8, 0, 5], [40, 1, 5]], cactus: [[30, 0, 14]] } }; // [after this many units, branch order, unit index along the axis]
function contactSheet() {
  const names = Object.keys(PRESETS), { w, h } = SHEET, c = $('sheet-canvas'), x2 = c.getContext('2d');
  c.width = names.length * w; c.height = 3 * h;
  const keep = { pos: camera.position.clone(), target: controls.target.clone() };
  view.group.visible = false; lampRig.visible = false;
  renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  camera.clearViewOffset(); camera.fov = 30; camera.aspect = w / h; camera.updateProjectionMatrix();
  const bones = (p) => { const sk = new Skeleton([0, POT.soilY - 0.02, 0], FLOOR); for (const u of p.units.values()) sk.add(u, p); return sk; };
  names.forEach((name, col) => {
    const params = PRESETS[name], p = new Plant(params, sim.seed), marks = [], cuts = (SHEET.cuts[name] || []).slice(), stages = SHEET.stages[name] || [15, 45, 120];
    for (let i = 0; marks.length < stages.length; i++) {
      while (cuts.length && p.nextUnit >= cuts[0][0]) { // a scripted cut: every unit at that place on its axis
        const [, order, index] = cuts.shift();
        for (const u of [...p.units.values()]) if (u.kind === 'stem' && u.order === order && u.index === index) p.prune(u.id);
      }
      if (p.nextUnit >= stages[marks.length] || !p.tips.length || i > 30 * 3600) marks.push({ n: p.log.length, secs: Math.round(p.time) });
      else p.tick(1 / 30, 0.5);
    }
    // one framing for all three stages, from the full-grown plant and its pot, so the stages can be compared
    const lo = [-0.5, 0, -0.5], hi = [0.5, 1.6, 0.5];
    for (const b of bones(p).bones.values()) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.p1[k]); hi[k] = Math.max(hi[k], b.p1[k]); }
    const tall = hi[1] - lo[1], wide = Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2;
    const dist = Math.max(tall / 2 + 0.3, (wide + 0.2) / camera.aspect) / Math.tan(THREE.MathUtils.degToRad(15));
    controls.target.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2); camera.position.set(0.3, 0.22, 1).normalize().multiplyScalar(dist).add(controls.target);
    camera.lookAt(controls.target); camera.updateMatrixWorld();
    const v = new PlantView(params, { lite: MOBILE }); scene.add(v.group);
    marks.forEach((m, row) => {
      const stage = Plant.replay(p.initial, p.seed, p.log.slice(0, m.n));
      v.fresh = true; v.sync(stage, bones(stage), 0);
      floraShared.uAge.value = 1e9; // every flower open
      setShared(); renderer.render(scene, camera);
      x2.drawImage(renderer.domElement, col * w, row * h, w, h);
      x2.font = '600 13px system-ui, sans-serif'; x2.fillStyle = '#e6ecee'; x2.fillText(params.name, col * w + 10, row * h + 20);
      x2.font = '12px system-ui, sans-serif'; x2.fillStyle = 'rgba(230,236,238,.7)'; x2.fillText(`${stage.units.size} units · ${m.secs} s of light`, col * w + 10, row * h + 37);
    });
    scene.remove(v.group); v.dispose();
  });
  view.group.visible = true; lampRig.visible = true;
  floraShared.uAge.value = plant.time;
  camera.position.copy(keep.pos); controls.target.copy(keep.target);
  resize();
  $('sheet').hidden = false;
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
  syncPlant();
  hudT -= dt;
  if (hudT <= 0) { hudT = 0.1; drawHud(); }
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
// the organ and ribbon materials light themselves from the stage's two lamps, in view space
function setShared() {
  for (const sh of [organShared, floraShared]) {
    sh.uTime.value = sim.time; sh.uWindAmt.value = 1;
    sh.uSunV.value.copy(tmp.copy(key.position).sub(LIGHT_AIM).normalize().transformDirection(camera.matrixWorldInverse));
    sh.uRimV.value.copy(tmp.copy(rim.position).sub(LIGHT_AIM).normalize().transformDirection(camera.matrixWorldInverse));
    sh.uSunCol.value.copy(key.color).multiplyScalar(key.intensity / Math.PI);
    sh.uRimCol.value.copy(rim.color).multiplyScalar(rim.intensity / Math.PI);
  }
}
function render() {
  setShared();
  finalPass.uniforms.uT.value = (performance.now() * 0.001) % 10;
  if (MOBILE) renderer.render(scene, camera); else composer.render(); // mobile tier: straight to the screen, no passes
  drawOverlay();
}

resize();
restart();
frame();
// Handles for the console. __demo.plant is the living plant (a getter: it is replaced by every new plant).
// __demo.auto([[40, 0], [35, 1]]) grows an uncut plant on a light schedule ([seconds held, slider position 0..1]).
window.__demo = { T, sim, species, get view() { return view; }, PRESETS, Plant, loadPreset, contactSheet, perf, renderer, debris, get plant() { return plant; }, get skel() { return skel; },
  camera, controls, LAMP, newPlant, restart, replayTest, setSpecies, setIntensity, lightDown, lightUp, setPrune, snip, findCuts, tool, mouse, step, render, maturity, syncPlant,
  auto(plan) {
    newPlant(); sim.held = true;
    for (const [secs, x] of plan) {
      sim.I = x;
      for (let i = 0; i < secs * 30; i++) { sim.time += 1 / 30; stepLight(1 / 30); stepGrowth(1 / 30); }
    }
    sim.held = false; syncPlant(true); hudT = 0;
    return { cm: Math.round(sim.height * 40), units: plant.units.size, tips: plant.tips.length, maturity: Math.round(maturity() * 100), hash: plant.hash() };
  } };
