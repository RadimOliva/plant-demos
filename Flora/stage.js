// The stage: bowl, camera, three light rigs, glow pass, controls, and a contact sheet of 24 seeds.
// URL options: ?seed=12&form=dahlia&inflo=spike&scheme=jewel&scene=Noir&age=0.6&view=plant&sheet=1
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { shared } from './ribbon.js';
import { build, mulberry32, FORMS, INFLOS, SCHEMES } from './flora.js';

const SOIL_Y = 0.3, SOIL_R = 0.59;
const SCENES = {
  Noir: { bg: ['#0c0e11', '#000000'], spot: 'rgba(70,80,95,0.28)', key: ['#fff3e4', 2.7, [3.2, 5.5, 4.5]], rim: ['#cfe0ff', 2.0, [-4, 3, -4.5]], hemi: ['#8fa0b8', '#1a1612', 0.4], env: 0.3, shadow: 0.5, pot: '#2b2a2c' },
  Studio: { bg: ['#ece7df', '#bdb5a8'], spot: 'rgba(255,255,255,0.55)', key: ['#fff1e0', 3.4, [3.5, 6, 4]], rim: ['#d5e4ff', 2.2, [-4, 3.5, -4.5]], hemi: ['#ffffff', '#9a9184', 0.7], env: 0.45, shadow: 0.28, pot: '#e9e2d6' },
  Dusk: { bg: ['#22333b', '#0b1216'], spot: 'rgba(110,165,175,0.4)', key: ['#c6dbff', 3.4, [3, 6, 3.5]], rim: ['#ffa46e', 2.6, [-4, 2.5, -3.5]], hemi: ['#4f7f90', '#141a1f', 1.2], env: 0.3, shadow: 0.45, pot: '#59646e' },
};
const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.5 }, uGrain: { value: 0.018 }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uGrain, uT; varying vec2 vUv;
    float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    void main(){ vec4 c=texture2D(tDiffuse,vUv); vec2 d=vUv-.5; c.rgb*=1.-uVig*dot(d,d)*1.5;
      c.rgb+=(h(vUv*913.+uT)-.5)*uGrain; gl_FragColor=c; }`,
};

export function start() {
  const q = new URLSearchParams(location.search);
  const opt = (k, list) => (list.includes(q.get(k)) ? q.get(k) : 'any');
  const state = {
    seed: +(q.get('seed') || 1), scene: SCENES[q.get('scene')] ? q.get('scene') : 'Noir', view: q.get('view') === 'plant' ? 'plant' : 'flower',
    form: opt('form', FORMS), inflo: opt('inflo', INFLOS), scheme: opt('scheme', SCHEMES),
    age: q.get('age') !== null ? +q.get('age') : 1, playing: false, exposure: 1, bloom: 0.25, wind: 1, turntable: false,
  };
  const locks = () => ({ form: state.form, inflo: state.inflo, scheme: state.scheme });

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.3, 60);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.minDistance = 0.6; controls.maxDistance = 25;
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), state.bloom, 0.7, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finalPass = new ShaderPass(FinalShader);
  composer.addPass(finalPass);

  // ---------- lights and bowl ----------
  const TARGET = new THREE.Vector3(0, 1.4, 0);
  const key = new THREE.DirectionalLight(), rim = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight();
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3.4, bottom: -2.2, near: 0.5, far: 25 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.02; key.shadow.radius = 5; key.shadow.blurSamples = 16;
  key.target.position.copy(TARGET); rim.target.position.copy(TARGET);
  scene.add(key, key.target, rim, rim.target, hemi);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.3 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  const potMat = new THREE.MeshPhysicalMaterial({ color: '#2b2a2c', roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.4 });
  {
    const pr = [[0, 0], [0.42, 0], [0.47, 0.03], [0.62, 0.3], [0.645, 0.33], [0.65, 0.37], [0.63, 0.385], [0.605, 0.37], [0.6, 0.3], [0.585, 0.28]];
    const pot = new THREE.Mesh(new THREE.LatheGeometry(pr.map((p) => new THREE.Vector2(p[0], p[1])), 72), potMat);
    pot.castShadow = pot.receiveShadow = true; scene.add(pot);
    const sg = new THREE.CircleGeometry(SOIL_R + 0.01, 48); sg.rotateX(-Math.PI / 2);
    const soil = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#1d1714', roughness: 1 }));
    soil.position.y = SOIL_Y; soil.receiveShadow = true; scene.add(soil);
    const rnd = mulberry32(77), n = 420;
    const grit = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.95 }), n);
    const mx = new THREE.Matrix4(), qd = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(rnd()) * SOIL_R, a = rnd() * 6.283, s = 0.012 + rnd() * 0.024;
      e.set(rnd() * 6, rnd() * 6, rnd() * 6); qd.setFromEuler(e);
      mx.compose(new THREE.Vector3(Math.cos(a) * r, SOIL_Y + s * 0.3, Math.sin(a) * r), qd, new THREE.Vector3(s, s * 0.6, s));
      grit.setMatrixAt(i, mx); grit.setColorAt(i, c.setHSL(0.07 + rnd() * 0.04, 0.1 + rnd() * 0.15, 0.08 + rnd() * 0.22));
    }
    grit.castShadow = grit.receiveShadow = true; scene.add(grit);
  }

  function gradientTexture(top, bot, spot) {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d');
    const lg = x.createLinearGradient(0, 0, 0, 512); lg.addColorStop(0, top); lg.addColorStop(1, bot);
    x.fillStyle = lg; x.fillRect(0, 0, 512, 512);
    const rg = x.createRadialGradient(256, 215, 0, 256, 215, 330); rg.addColorStop(0, spot); rg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = rg; x.fillRect(0, 0, 512, 512);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  let envIntensity = 0.4;
  const applyEnv = () => scene.traverse((o) => { if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = envIntensity; });
  function applyScene() {
    const s = SCENES[state.scene];
    scene.background?.dispose?.(); scene.background = gradientTexture(s.bg[0], s.bg[1], s.spot);
    key.color.set(s.key[0]); key.intensity = s.key[1]; key.position.set(...s.key[2]).add(TARGET);
    rim.color.set(s.rim[0]); rim.intensity = s.rim[1]; rim.position.set(...s.rim[2]).add(TARGET);
    hemi.color.set(s.hemi[0]); hemi.groundColor.set(s.hemi[1]); hemi.intensity = s.hemi[2];
    envIntensity = s.env; ground.material.opacity = s.shadow; potMat.color.set(s.pot); applyEnv();
  }

  // ---------- plant ----------
  let plant = null;
  function setPlant(seed) {
    if (plant) {
      scene.remove(plant);
      plant.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); o.customDepthMaterial?.dispose(); o.dispose?.(); });
    }
    plant = build(seed, locks());
    plant.position.y = SOIL_Y; plant.userData.setAge(state.age);
    scene.add(plant); applyEnv();
  }
  const VIEW_DIR = new THREE.Vector3(0.3, 0.2, 1).normalize();
  function frameCamera(view = state.view, aspect = camera.aspect) {
    const f = plant.userData.focus, c = new THREE.Vector3(), top = f.top + SOIL_Y + 0.1;
    let rad;
    if (view === 'flower') { c.copy(f.center); c.y += SOIL_Y; rad = Math.max(0.4, f.radius); } else { c.set(0, top / 2, 0); rad = Math.max(top / 2, 1.1) * 1.02; }
    const half = THREE.MathUtils.degToRad(camera.fov / 2), dist = rad / Math.sin(Math.min(half, Math.atan(Math.tan(half) * aspect)));
    camera.position.copy(c).addScaledVector(VIEW_DIR, dist); controls.target.copy(c); camera.lookAt(c);
  }
  function loadSeed(seed, reframe = true) {
    state.seed = Math.max(1, Math.round(seed));
    setPlant(state.seed);
    if (reframe) frameCamera();
    gui.controllersRecursive().forEach((c) => c.updateDisplay());
    const u = new URL(location.href); u.searchParams.set('seed', state.seed); history.replaceState(null, '', u);
  }

  // ---------- frame ----------
  const tmp = new THREE.Vector3(), clock = new THREE.Clock();
  function renderFrame() {
    camera.updateMatrixWorld();
    shared.uTime.value = clock.getElapsedTime(); shared.uWindAmt.value = state.wind;
    shared.uSunV.value.copy(tmp.copy(key.position).sub(TARGET).normalize().transformDirection(camera.matrixWorldInverse));
    shared.uRimV.value.copy(tmp.copy(rim.position).sub(TARGET).normalize().transformDirection(camera.matrixWorldInverse));
    shared.uSunCol.value.copy(key.color).multiplyScalar(key.intensity / Math.PI);
    shared.uRimCol.value.copy(rim.color).multiplyScalar(rim.intensity / Math.PI);
    renderer.toneMappingExposure = state.exposure;
    bloom.enabled = state.bloom > 0.001; bloom.strength = state.bloom;
    finalPass.uniforms.uT.value = (performance.now() * 0.001) % 10;
    composer.render();
  }
  function resize() {
    const w = Math.max(innerWidth, 320), h = Math.max(innerHeight, 240), pr = Math.min(devicePixelRatio, 2);
    renderer.setPixelRatio(pr); renderer.setSize(w, h); composer.setPixelRatio(pr); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', () => { if (!sheetBusy) resize(); });

  const info = document.getElementById('info');
  let sheetBusy = false, frames = 0, last = performance.now(), lastT = last;
  function loop() {
    requestAnimationFrame(loop);
    if (sheetBusy) return;
    const now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    if (state.playing) { // bulb to bloom in about 12 seconds; nothing is rebuilt, only the clock moves
      state.age = Math.min(1, state.age + dt / 12);
      if (state.age >= 1) state.playing = false;
      ageCtl.updateDisplay(); plant.userData.setAge(state.age);
    }
    controls.autoRotate = state.turntable; controls.autoRotateSpeed = 1.5; controls.update();
    renderFrame();
    frames++;
    if (now - last > 1000) {
      const i = plant.userData.info;
      info.textContent = `${i.form} · ${i.inflo}${i.flowers > 1 ? ' of ' + i.flowers : ''} · ${i.scheme}${i.features.length ? ' · ' + i.features.join(', ') : ''} · seed ${state.seed} · ${Math.round(frames * 1000 / (now - last))} fps · ${Math.round(i.tris).toLocaleString()} tris`;
      frames = 0; last = now;
    }
  }

  // ---------- controls ----------
  const gui = new GUI({ title: 'Flora' });
  const play = () => { if (state.playing) { state.playing = false; return; } if (state.age >= 0.999) state.age = 0; state.playing = true; if (state.view === 'flower') { state.view = 'plant'; frameCamera(); gui.controllersRecursive().forEach((c) => c.updateDisplay()); } };
  const randomSeed = () => 1 + Math.floor(Math.random() * 1e6);
  gui.add({ go: () => loadSeed(randomSeed()) }, 'go').name('Randomize (R)');
  gui.add({ go: () => makeSheet(sheetStart) }, 'go').name('Sheet of 24 (S)');
  gui.add({ go: () => { sheetSeeds = Array.from({ length: N }, randomSeed); makeSheet(sheetStart); } }, 'go').name('Sheet of 24 random');
  gui.add(state, 'seed').name('Seed').step(1).onFinishChange((v) => loadSeed(v));
  const ageCtl = gui.add(state, 'age', 0, 1, 0.002).name('Age (bulb to bloom)').onChange(() => { state.playing = false; plant.userData.setAge(state.age); });
  gui.add(state, 'view', ['flower', 'plant']).name('Camera').onChange(() => frameCamera());
  const fl = gui.addFolder('Lock a layer');
  fl.add(state, 'inflo', ['any', ...INFLOS]).name('Arrangement').onChange(() => loadSeed(state.seed));
  fl.add(state, 'form', ['any', ...FORMS]).name('Flower form').onChange(() => loadSeed(state.seed));
  fl.add(state, 'scheme', ['any', ...SCHEMES]).name('Colour scheme').onChange(() => loadSeed(state.seed));
  const fs = gui.addFolder('Scene');
  fs.add(state, 'scene', Object.keys(SCENES)).name('Light rig').onChange(applyScene);
  fs.add(state, 'exposure', 0.4, 2, 0.01).name('Exposure');
  fs.add(state, 'bloom', 0, 1.5, 0.01).name('Glow');
  fs.add(state, 'wind', 0, 3, 0.01).name('Wind');
  fs.add(state, 'turntable').name('Turntable');
  fs.close();

  // ---------- contact sheet ----------
  const TW = 300, TH = 375, N = 24;
  const el = document.getElementById('sheet'), grid = document.getElementById('sheet-grid'), stat = document.getElementById('sheet-stat');
  let sheetRun = 0, sheetKeep = null;
  let sheetStart = 1, sheetView = 'flower', sheetSeeds = null; // sheetSeeds: 24 random seeds, or null for a consecutive run
  async function makeSheet(from) {
    const run = ++sheetRun; // a newer request cancels this one
    sheetStart = Math.max(1, from); sheetBusy = true; el.style.display = 'flex'; grid.innerHTML = '';
    if (q.get('cols')) grid.style.gridTemplateColumns = `repeat(${+q.get('cols')}, 1fr)`;
    const L = locks(), lk = Object.entries(L).filter(([, v]) => v !== 'any').map(([k, v]) => `${k}: ${v}`).join(', ');
    stat.textContent = `${sheetSeeds ? '24 random seeds' : `Seeds ${sheetStart}–${sheetStart + N - 1}`}${lk ? ' · locked ' + lk : ''} · click a flower to open it`;
    if (!sheetKeep) sheetKeep = { seed: state.seed, age: state.age };
    state.age = 1;
    camera.aspect = TW / TH; camera.updateProjectionMatrix();
    renderer.setPixelRatio(1); renderer.setSize(TW, TH, false); composer.setPixelRatio(1); composer.setSize(TW, TH);
    for (let k = 0; k < N; k++) {
      const seed = sheetSeeds ? sheetSeeds[k] : sheetStart + k;
      setPlant(seed); frameCamera(sheetView, TW / TH); renderFrame();
      const cell = document.createElement('div'); cell.className = 'cell';
      const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
      cv.getContext('2d').drawImage(renderer.domElement, 0, 0, TW, TH);
      cv.onclick = () => { if (sheetBusy) return; el.style.display = 'none'; loadSeed(seed); };
      const i = plant.userData.info, lab = document.createElement('span'); lab.textContent = `${seed} · ${i.form} · ${i.inflo}`;
      cell.append(cv, lab); grid.append(cell);
      await new Promise((r) => setTimeout(r, 0));
      if (run !== sheetRun) return;
    }
    state.age = sheetKeep.age; resize(); loadSeed(sheetKeep.seed); sheetKeep = null; sheetBusy = false;
  }
  const $ = (id) => document.getElementById(id);
  $('sheet-next').onclick = () => { sheetSeeds = null; makeSheet(sheetStart + N); };
  $('sheet-prev').onclick = () => { sheetSeeds = null; makeSheet(sheetStart - N); };
  $('sheet-random').onclick = () => { sheetSeeds = Array.from({ length: N }, randomSeed); makeSheet(sheetStart); };
  $('sheet-view').onclick = () => { sheetView = sheetView === 'flower' ? 'plant' : 'flower'; makeSheet(sheetStart); };
  $('sheet-close').onclick = () => { el.style.display = 'none'; };
  $('open-sheet').onclick = () => makeSheet(sheetStart);
  $('prev').onclick = () => loadSeed(state.seed - 1);
  $('next').onclick = () => loadSeed(state.seed + 1);
  $('random').onclick = () => loadSeed(randomSeed());
  $('bloom').onclick = play;
  addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || el.style.display === 'flex') return;
    if (e.key === 'ArrowRight') loadSeed(state.seed + 1);
    else if (e.key === 'ArrowLeft') loadSeed(state.seed - 1);
    else if (e.key === 'r' || e.key === 'R') $('random').onclick();
    else if (e.key === 's' || e.key === 'S') makeSheet(sheetStart);
    else if (e.key === ' ') { e.preventDefault(); play(); }
  });

  applyScene(); resize(); loadSeed(state.seed); loop();
  if (q.get('sheet')) makeSheet(+q.get('sheet') || 1);
  window.__flora = { state, scene, camera, renderer, loadSeed, makeSheet, frameCamera, get plant() { return plant; } };
}
