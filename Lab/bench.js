// Test bench: one fixed stage (pot, camera, light rigs, post-processing) for every experiment,
// plus a contact sheet that renders 25 seeds at once with keep/kill rating and a silhouette view.
//
// An experiment is a module exporting:
//   id, title, spec {gene: [min, max, step]}, genome(seed) -> {gene: value}, build(genome, seed) -> THREE.Group
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { shared, mulberry32 } from './organs.js';

export const POT = { soilY: 0.6, soilR: 0.41 };

const SCENES = {
  Studio: { bg: ['#ece7df', '#bdb5a8'], spot: 'rgba(255,255,255,0.55)', key: ['#fff1e0', 3.4, [3.5, 6, 4]], rim: ['#d5e4ff', 2.2, [-4, 3.5, -4.5]],
    hemi: ['#ffffff', '#9a9184', 0.7], env: 0.45, shadow: 0.28, pot: '#e9e2d6' },
  Window: { bg: ['#f1d6b4', '#a87d62'], spot: 'rgba(255,236,200,0.6)', key: ['#ffcf9a', 4.6, [-4.5, 3.2, -3.5]], rim: ['#bcd0ff', 1.3, [3.5, 4.5, 4.5]],
    hemi: ['#ffe9d0', '#6e5a50', 0.75], env: 0.4, shadow: 0.3, pot: '#6f4a3c' },
  Dusk: { bg: ['#22333b', '#0b1216'], spot: 'rgba(110,165,175,0.45)', key: ['#c6dbff', 3.4, [3, 6, 3.5]], rim: ['#ffa46e', 2.6, [-4, 2.5, -3.5]],
    hemi: ['#4f7f90', '#141a1f', 1.4], env: 0.3, shadow: 0.45, pot: '#59646e' },
};

const FinalShader = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: 0.5 }, uGrain: { value: 0.022 }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uGrain, uT; varying vec2 vUv;
    float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
    void main(){ vec4 c=texture2D(tDiffuse,vUv); vec2 d=vUv-.5; c.rgb*=1.-uVig*dot(d,d)*1.5;
      c.rgb+=(h(vUv*913.+uT)-.5)*uGrain; gl_FragColor=c; }`,
};

export function startBench(experiments) {
  const q = new URLSearchParams(location.search);
  const state = {
    exp: experiments[q.get('exp')] ? q.get('exp') : Object.keys(experiments)[0],
    seed: +(q.get('seed') || 1), scene: SCENES[q.get('scene')] ? q.get('scene') : 'Studio',
    exposure: 1, ao: true, bloom: 0.45, turntable: false, wind: 1, silhouette: false,
    tier: q.get('tier') === 'mobile' || q.get('tier') === 'desktop' ? q.get('tier') : (/Android|iPhone|iPad/.test(navigator.userAgent) ? 'mobile' : 'desktop'),
    post: true, shadows: true, maxDpr: 2, // quality switches, used by the phone benchmark
    age: q.get('age') !== null ? +q.get('age') : 1, playing: false, stages: !!q.get('stages'),
    // life: which individual of the seed's species. A fresh one each visit unless the address names one.
    life: q.get('life') !== null ? +q.get('life') : 1 + Math.floor(Math.random() * 99999), vary: q.get('vary') !== null ? +q.get('vary') : 1, lives: !!q.get('lives'),
  };
  let exp = experiments[state.exp];
  // gene locks: ?g.plan=3 pins that gene for every seed, in the single view and on the sheet
  const locks = {};
  for (const [k, v] of q) if (k.startsWith('g.') && exp.spec[k.slice(2)] && isFinite(+v)) locks[k.slice(2)] = +v;

  // ---------- renderer, camera, post ----------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap; // blurred shadows: hard leaf-on-leaf shadows read as transparency
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const HOME = new THREE.Vector3(2.4, 2.7, 7.6), TARGET = new THREE.Vector3(0, 1.75, 0);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.6, 40); // tight near/far: depth precision matters for overlapping leaves
  camera.position.copy(HOME);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(TARGET); controls.enableDamping = true; controls.minDistance = 1.3; controls.maxDistance = 20;

  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

  // 24-bit depth: the default multisampled target only gets 16 bits, which lets far leaves show through near ones
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) }));
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera, 4, 4);
  gtao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 16 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  // The AO pass draws its own depth with back faces culled. Leaves seen from below then vanish from
  // that depth, and occlusion from whatever is behind gets painted onto them (reads as see-through).
  if (gtao.normalMaterial) gtao.normalMaterial.side = THREE.DoubleSide;
  composer.addPass(gtao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), state.bloom, 0.75, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finalPass = new ShaderPass(FinalShader);
  composer.addPass(finalPass);

  // ---------- stage ----------
  const key = new THREE.DirectionalLight(), rim = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight();
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 5.5, bottom: -3.5, near: 0.5, far: 25 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0003; key.shadow.normalBias = 0.03; key.shadow.radius = 9; key.shadow.blurSamples = 20;
  key.target.position.copy(TARGET); rim.target.position.copy(TARGET);
  scene.add(key, key.target, rim, rim.target, hemi);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.3 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  // three r160 quirk: a texture background is drawn as a 2x2 quad at the origin inside the AO
  // normal pass (it gets the override material), leaving a black rectangle. Drop it for that pass.
  const ov = gtao.overrideVisibility.bind(gtao), rv = gtao.restoreVisibility.bind(gtao);
  let savedBg = null;
  gtao.overrideVisibility = () => { ov(); savedBg = scene.background; scene.background = null; };
  gtao.restoreVisibility = () => { rv(); scene.background = savedBg; };

  const potMat = new THREE.MeshPhysicalMaterial({ color: '#e9e2d6', roughness: 0.55, clearcoat: 0.5, clearcoatRoughness: 0.4 });
  const pot = (() => {
    const pr = [[0, 0], [0.3, 0], [0.335, 0.03], [0.45, 0.6], [0.475, 0.63], [0.48, 0.69], [0.455, 0.71], [0.43, 0.69], [0.425, 0.6], [0.41, 0.58]];
    const m = new THREE.Mesh(new THREE.LatheGeometry(pr.map((p) => new THREE.Vector2(p[0], p[1])), 64), potMat);
    m.castShadow = m.receiveShadow = true;
    const g = new THREE.Group(); g.add(m);
    const sg = new THREE.CircleGeometry(POT.soilR + 0.02, 48, 0, Math.PI * 2);
    sg.rotateX(-Math.PI / 2);
    const soil = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#2a211c', roughness: 1 }));
    soil.position.y = POT.soilY; soil.receiveShadow = true; g.add(soil);
    // top dressing: scattered grit so the soil is not a flat disc
    const rnd = mulberry32(77), n = 260;
    const grit = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.95 }), n);
    const mx = new THREE.Matrix4(), qd = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(rnd()) * POT.soilR, a = rnd() * 6.283, s = 0.012 + rnd() * 0.022;
      e.set(rnd() * 6, rnd() * 6, rnd() * 6); qd.setFromEuler(e);
      mx.compose(new THREE.Vector3(Math.cos(a) * r, POT.soilY + s * 0.3, Math.sin(a) * r), qd, new THREE.Vector3(s, s * 0.6, s));
      grit.setMatrixAt(i, mx);
      grit.setColorAt(i, c.setHSL(0.07 + rnd() * 0.04, 0.12 + rnd() * 0.15, 0.12 + rnd() * 0.3));
    }
    grit.castShadow = grit.receiveShadow = true; g.add(grit);
    return g;
  })();
  scene.add(pot);

  function gradientTexture(top, bot, spot) {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d');
    const lg = x.createLinearGradient(0, 0, 0, 512); lg.addColorStop(0, top); lg.addColorStop(1, bot);
    x.fillStyle = lg; x.fillRect(0, 0, 512, 512);
    const rg = x.createRadialGradient(256, 215, 0, 256, 215, 330); rg.addColorStop(0, spot); rg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = rg; x.fillRect(0, 0, 512, 512);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  function applyScene() {
    const s = SCENES[state.scene];
    scene.background?.dispose?.();
    scene.background = gradientTexture(s.bg[0], s.bg[1], s.spot);
    key.color.set(s.key[0]); key.intensity = s.key[1]; key.position.set(...s.key[2]).add(TARGET);
    rim.color.set(s.rim[0]); rim.intensity = s.rim[1]; rim.position.set(...s.rim[2]).add(TARGET);
    hemi.color.set(s.hemi[0]); hemi.groundColor.set(s.hemi[1]); hemi.intensity = s.hemi[2];
    scene.environmentIntensity = s.env; // (ignored on older three; materials below carry it too)
    envIntensity = s.env;
    ground.material.opacity = s.shadow;
    potMat.color.set(s.pot);
    applyEnv();
  }
  let envIntensity = 0.4;
  function applyEnv() { scene.traverse((o) => { if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = envIntensity; }); }

  // ---------- plant ----------
  let plant = null;
  const gstate = {};
  function disposePlant() {
    if (!plant) return;
    scene.remove(plant);
    plant.traverse((o) => { o.geometry?.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose()); o.dispose?.(); });
    plant = null;
  }
  function setPlant(seed, genome, age = state.age, life = state.life) {
    disposePlant();
    const g = genome || Object.assign(exp.genome(seed), locks);
    plant = exp.build(g, seed, age, life, state.vary);
    plant.position.y = POT.soilY;
    scene.add(plant);
    applyEnv();
    return g;
  }
  function loadSeed(seed) {
    state.seed = seed;
    Object.assign(gstate, setPlant(seed));
    gui.controllersRecursive().forEach((c) => c.updateDisplay());
    updateRateBar();
    const u = new URL(location.href); u.searchParams.set('seed', seed); u.searchParams.set('life', state.life); u.searchParams.set('scene', state.scene); history.replaceState(null, '', u);
  }
  let dirty = false;
  const rebuildFromGenome = () => { dirty = true; };

  // ---------- frame ----------
  const BLACK = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }), WHITEBG = new THREE.Color('#f4f1ea');
  const tmp = new THREE.Vector3();
  const clock = new THREE.Clock();
  function renderFrame() {
    camera.updateMatrixWorld();
    shared.uTime.value = clock.getElapsedTime();
    shared.uWindAmt.value = state.wind;
    shared.uSunV.value.copy(tmp.copy(key.position).sub(TARGET).normalize().transformDirection(camera.matrixWorldInverse));
    shared.uRimV.value.copy(tmp.copy(rim.position).sub(TARGET).normalize().transformDirection(camera.matrixWorldInverse));
    shared.uSunCol.value.copy(key.color).multiplyScalar(key.intensity / Math.PI);
    shared.uRimCol.value.copy(rim.color).multiplyScalar(rim.intensity / Math.PI);
    renderer.toneMappingExposure = state.exposure;
    gtao.enabled = state.ao; bloom.enabled = state.bloom > 0.001; bloom.strength = state.bloom;
    finalPass.uniforms.uT.value = (performance.now() * 0.001) % 10;
    if (state.silhouette) {
      const bg = scene.background, tm = renderer.toneMapping;
      scene.overrideMaterial = BLACK; scene.background = WHITEBG; ground.visible = false; renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(null); renderer.render(scene, camera);
      scene.overrideMaterial = null; scene.background = bg; ground.visible = true; renderer.toneMapping = tm;
    } else if (state.post) composer.render();
    else { renderer.setRenderTarget(null); renderer.render(scene, camera); } // bare: no post-processing at all
  }

  function resize() {
    const w = Math.max(innerWidth, 320), h = Math.max(innerHeight, 240), pr = Math.min(devicePixelRatio, state.maxDpr);
    renderer.setPixelRatio(pr); renderer.setSize(w, h);
    composer.setPixelRatio(pr); composer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', () => { if (!sheetBusy) resize(); });

  // FPS readout (recorded per experiment as a secondary measure)
  const fpsEl = document.getElementById('fps');
  let frames = 0, last = performance.now();

  let sheetBusy = false, lastT = performance.now(), frameCount = 0;
  function loop() {
    requestAnimationFrame(loop);
    if (sheetBusy) return;
    const nowT = performance.now(), dt = Math.min(0.1, (nowT - lastT) / 1000); lastT = nowT;
    if (state.playing) { // growth timelapse: seed to bloom in about 16 seconds
      state.age = Math.min(1, state.age + dt / 16);
      if (state.age >= 1) state.playing = false;
      ageCtl.updateDisplay(); dirty = true;
    }
    if (dirty) { dirty = false; setPlant(state.seed, gstate); }
    controls.autoRotate = state.turntable; controls.autoRotateSpeed = 1.2;
    controls.update();
    renderFrame();
    frames++; frameCount++;
    const now = performance.now();
    if (now - last > 1000) { fpsEl.textContent = `${exp.describe ? exp.describe(gstate) : exp.title} · seed ${state.seed} · life ${state.life} · ${Math.round(frames * 1000 / (now - last))} fps · ${renderer.info.render.triangles.toLocaleString()} tris`; frames = 0; last = now; }
  }

  // ---------- GUI ----------
  const gui = new GUI({ title: 'Plant Lab' });
  const act = {
    random: () => loadSeed(Math.floor(Math.random() * 1e6)),
    sheet: () => makeSheet(sheetStart),
    copy: () => navigator.clipboard.writeText(JSON.stringify({ exp: state.exp, seed: state.seed, scene: state.scene, genome: gstate }, null, 1)),
    paste: () => { const t = prompt('Paste settings JSON'); if (!t) return; try { const j = JSON.parse(t); state.seed = j.seed; if (SCENES[j.scene]) { state.scene = j.scene; applyScene(); } Object.assign(gstate, j.genome); setPlant(state.seed, gstate); gui.controllersRecursive().forEach((c) => c.updateDisplay()); } catch (e) { alert('Not valid settings JSON'); } },
    home: () => { camera.position.copy(HOME); controls.target.copy(TARGET); },
  };
  if (Object.keys(experiments).length > 1) gui.add(state, 'exp', Object.keys(experiments)).name('Experiment').onChange((v) => { const u = new URL(location.href); u.searchParams.set('exp', v); location.href = u; });
  gui.add(state, 'seed').name('Seed').step(1).onFinishChange((v) => loadSeed(Math.round(v)));
  gui.add(act, 'random').name('Random seed');
  const lifeCtl = gui.add(state, 'life').name('Life (individual)').step(1).onFinishChange((v) => { state.life = Math.round(v); loadSeed(state.seed); });
  gui.add({ again: () => { state.life = 1 + Math.floor(Math.random() * 99999); lifeCtl.updateDisplay(); loadSeed(state.seed); } }, 'again').name('New life, same seed');
  gui.add(state, 'vary', 0, 2, 0.05).name('Individual variation').onChange(() => { dirty = true; });
  gui.add(act, 'sheet').name('Contact sheet (25 seeds)');
  const ageCtl = gui.add(state, 'age', 0, 1, 0.005).name('Grow').onChange(() => { state.playing = false; dirty = true; });
  gui.add({ play: () => { if (state.playing) { state.playing = false; return; } if (state.age >= 0.999) state.age = 0; state.playing = true; } }, 'play').name('Play / pause growth');
  const fs = gui.addFolder('Scene');
  fs.add(state, 'scene', Object.keys(SCENES)).name('Light rig').onChange(applyScene);
  fs.add(state, 'exposure', 0.4, 2, 0.01).name('Exposure');
  fs.add(state, 'ao').name('Ambient occlusion');
  fs.add(state, 'bloom', 0, 1.5, 0.01).name('Bloom');
  fs.add(state, 'wind', 0, 3, 0.01).name('Wind');
  fs.add(state, 'turntable').name('Turntable');
  fs.add(state, 'silhouette').name('Silhouette view');
  fs.add(act, 'home').name('Reset camera');
  const applyQuality = () => { key.castShadow = state.shadows; ground.visible = state.shadows; renderer.shadowMap.needsUpdate = true; resize(); };
  // Quality tier. "desktop" is the full look every experiment was judged on. "mobile" swaps in pre-painted
  // leaf materials, plain soft shadows, no screen-wide passes and a 1.5x pixel cap.
  shared.renderer = renderer;
  function applyTier(rebuild = true) {
    const mob = state.tier === 'mobile';
    shared.lite = mob; state.post = !mob; state.maxDpr = mob ? 1.5 : 2; state.shadows = true;
    potMat.clearcoat = mob ? 0 : 0.5;
    renderer.shadowMap.type = mob ? THREE.PCFShadowMap : THREE.VSMShadowMap;
    key.shadow.radius = mob ? 2.5 : 9;
    key.shadow.map?.dispose(); key.shadow.map = null; key.shadow.mapPass?.dispose(); key.shadow.mapPass = null;
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    applyQuality();
    if (rebuild) setPlant(state.seed, gstate);
  }
  const fq = gui.addFolder('Quality');
  fq.add(state, 'tier', ['desktop', 'mobile']).name('Tier').onChange(() => { applyTier(); gui.controllersRecursive().forEach((c) => c.updateDisplay()); });
  fq.add(state, 'post').name('Post-processing');
  fq.add(state, 'shadows').name('Shadows').onChange(applyQuality);
  fq.add(state, 'maxDpr', 0.5, 3, 0.25).name('Max pixel ratio').onChange(applyQuality);
  fq.add({ run: () => runBenchmark() }, 'run').name('Run benchmark (about 1 min)');
  fq.close();

  // ---------- benchmark: steps through quality levels on three plants and shows the frame rates ----------
  async function runBenchmark() {
    const box = document.getElementById('benchmark'), body = document.getElementById('benchmark-body');
    box.style.display = 'block'; el.style.display = 'none';
    const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const head = `${dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'GPU not reported'}\nscreen ${innerWidth}x${innerHeight}, device pixel ratio ${devicePixelRatio}\n${navigator.userAgent.replace(/^.*?\((.*?)\).*$/, '$1')}`;
    const CONFIGS = [
      ['Full quality', { ao: true, bloom: 0.45, post: true, shadows: true, maxDpr: 2 }],
      ['No ambient occlusion', { ao: false, bloom: 0.45, post: true, shadows: true, maxDpr: 2 }],
      ['No occlusion, no bloom', { ao: false, bloom: 0, post: true, shadows: true, maxDpr: 2 }],
      ['Same, at 1x pixels', { ao: false, bloom: 0, post: true, shadows: true, maxDpr: 1 }],
      ['Bare: no post, no shadows, 1x', { ao: false, bloom: 0, post: false, shadows: false, maxDpr: 1 }],
      ['MOBILE TIER at 2x pixels', { tier: 'mobile', maxDpr: 2 }],
      ['MOBILE TIER at 1.5x pixels', { tier: 'mobile', maxDpr: 1.5 }],
      ['MOBILE TIER at 1x pixels', { tier: 'mobile', maxDpr: 1 }],
    ];
    const SEEDS = [2, 3, 6], saved = { ...state }, lines = [];
    const show = (note) => { body.textContent = `${head}\n\n${lines.join('\n')}\n\n${note}`; };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    state.playing = false; camera.position.copy(HOME); controls.target.copy(TARGET);
    for (const [name, cfg] of CONFIGS) {
      state.tier = cfg.tier || 'desktop'; applyTier(false);
      Object.assign(state, cfg); applyQuality();
      let fpsSum = 0, tris = 0;
      for (const seed of SEEDS) {
        show(`Measuring: ${name}, plant ${seed}...`);
        setPlant(seed, null, 1); await wait(700);
        const f0 = frameCount, t0 = performance.now(); await wait(2500);
        fpsSum += (frameCount - f0) * 1000 / (performance.now() - t0);
        plant.traverse((o) => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count / 3 : 0) * (o.count || 1); });
      }
      lines.push(`${String(Math.round(fpsSum / SEEDS.length)).padStart(3)} fps   ${name}`);
      if (lines.length === 1) lines.unshift(`plants average ${Math.round(tris / SEEDS.length / 1000)}k triangles`);
    }
    Object.assign(state, saved); applyTier(false); Object.assign(state, saved); applyQuality(); setPlant(state.seed, gstate);
    gui.controllersRecursive().forEach((c) => c.updateDisplay());
    show('Done. Frame rate cannot exceed the screen refresh rate, so a 60 may hide spare capacity.');
    window.__benchmark = body.textContent;
  }
  document.getElementById('benchmark-close').onclick = () => { document.getElementById('benchmark').style.display = 'none'; };
  document.getElementById('benchmark-copy').onclick = () => navigator.clipboard?.writeText(document.getElementById('benchmark-body').textContent);
  const fg = gui.addFolder('Genome');
  for (const [k, r] of Object.entries(exp.spec)) { gstate[k] = r[0]; fg.add(gstate, k, r[0], r[1], r[2] ?? 0.001).onChange(rebuildFromGenome); }
  fg.close();
  gui.add(act, 'copy').name('Copy settings');
  gui.add(act, 'paste').name('Paste settings');

  // ---------- contact sheet ----------
  const TW = 360, TH = 450, N = 25, STAGES = [0.12, 0.3, 0.5, 0.75, 1];
  let sheetStart = 1, sheetSeed = state.seed;
  // ratings are kept separately per gene lock, since a locked seed is a different plant
  const KEY = 'plantlab:' + exp.id + Object.entries(locks).map(([k, v]) => `:${k}=${v}`).join('');
  const ratings = JSON.parse(localStorage.getItem(KEY) || '{}');
  const el = document.getElementById('sheet'), grid = document.getElementById('sheet-grid'), stat = document.getElementById('sheet-stat');
  function stats() {
    let keep = 0, rated = 0;
    for (let s = sheetStart; s < sheetStart + N; s++) { if (ratings[s]) rated++; if (ratings[s] === 'keep') keep++; }
    const all = Object.values(ratings), ak = all.filter((v) => v === 'keep').length;
    stat.textContent = `${exp.title} · seeds ${sheetStart}–${sheetStart + N - 1} · this sheet: kept ${keep} of ${rated} rated · all time: ${ak} of ${all.length} (${all.length ? Math.round(ak * 100 / all.length) : 0}% hit rate)`;
  }
  function rate(seed, v, cell) {
    if (ratings[seed] === v) delete ratings[seed]; else ratings[seed] = v;
    localStorage.setItem(KEY, JSON.stringify(ratings));
    cell.className = 'cell ' + (ratings[seed] || ''); stats();
  }
  async function makeSheet(start) {
    sheetStart = Math.max(1, start); sheetBusy = true; el.style.display = 'flex'; grid.innerHTML = ''; stats();
    const sc = camera.position.clone(), st = controls.target.clone();
    const st2 = TARGET.clone().setY(1.45); // tighter framing for thumbnails
    camera.position.copy(HOME).sub(TARGET).multiplyScalar(0.74).add(st2); controls.target.copy(st2); camera.lookAt(st2);
    camera.aspect = TW / TH; camera.updateProjectionMatrix();
    renderer.setPixelRatio(1); renderer.setSize(TW, TH, false); composer.setPixelRatio(1); composer.setSize(TW, TH);
    for (let k = 0; k < N; k++) {
      // stages mode: 5 plants, each shown at 5 ages; otherwise 25 mature plants
      // lives mode: one seed grown 25 times as different individuals
      const seed = state.lives ? sheetSeed : state.stages ? sheetStart + Math.floor(k / 5) : sheetStart + k, age = state.stages && !state.lives ? STAGES[k % 5] : 1;
      const life = state.lives ? sheetStart + k : state.life;
      setPlant(seed, null, age, life); renderFrame();
      const cell = document.createElement('div'); cell.className = 'cell ' + (ratings[seed] || '');
      const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
      cv.getContext('2d').drawImage(renderer.domElement, 0, 0, TW, TH);
      cv.title = 'Open seed ' + seed; cv.onclick = () => { el.style.display = 'none'; state.age = age; state.life = life; ageCtl.updateDisplay(); lifeCtl.updateDisplay(); loadSeed(seed); };
      const bar = document.createElement('div'); bar.className = 'bar';
      const lab = document.createElement('span'); lab.textContent = state.lives ? `seed ${seed} · life ${life}` : state.stages ? `${seed} · ${Math.round(age * 100)}%` : seed;
      const k1 = document.createElement('button'); k1.textContent = 'Keep'; k1.className = 'k'; k1.onclick = () => rate(seed, 'keep', cell);
      const k2 = document.createElement('button'); k2.textContent = 'Kill'; k2.className = 'x'; k2.onclick = () => rate(seed, 'kill', cell);
      bar.append(lab, k1, k2); cell.append(cv, bar); grid.append(cell);
      await new Promise((r) => setTimeout(r, 0));
    }
    camera.position.copy(sc); controls.target.copy(st);
    resize(); setPlant(state.seed, gstate); sheetBusy = false;
  }
  // ---------- rating in the single view (same ratings as the sheet) ----------
  const rateEl = document.getElementById('rate'), rateLab = document.getElementById('rate-label'), rateAuto = document.getElementById('rate-auto');
  function updateRateBar() {
    const r = ratings[state.seed], all = Object.values(ratings), ak = all.filter((v) => v === 'keep').length;
    rateEl.className = r || '';
    rateLab.textContent = `Seed ${state.seed}${r ? (r === 'keep' ? ' · kept' : ' · killed') : ''} · ${ak} kept of ${all.length} rated`;
  }
  function rateSingle(v) {
    if (ratings[state.seed] === v) delete ratings[state.seed]; else ratings[state.seed] = v;
    localStorage.setItem(KEY, JSON.stringify(ratings));
    if (ratings[state.seed] && rateAuto.checked) loadSeed(state.seed + 1); else updateRateBar();
  }
  document.getElementById('rate-keep').onclick = () => rateSingle('keep');
  document.getElementById('rate-kill').onclick = () => rateSingle('kill');
  document.getElementById('rate-next').onclick = () => loadSeed(state.seed + 1);
  document.getElementById('rate-prev').onclick = () => loadSeed(Math.max(1, state.seed - 1));
  addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || el.style.display === 'flex') return;
    if (e.key === 'k' || e.key === 'K') rateSingle('keep');
    else if (e.key === 'x' || e.key === 'X') rateSingle('kill');
    else if (e.key === 'ArrowRight') loadSeed(state.seed + 1);
    else if (e.key === 'ArrowLeft') loadSeed(Math.max(1, state.seed - 1));
  });

  // start a rating set over, e.g. after a plan's generator changed and old ratings no longer match
  gui.add({ clear: () => {
    const n = Object.keys(ratings).length;
    if (!n || !confirm(`Clear ${n} ratings for this set (${KEY.replace('plantlab:', '')})?`)) return;
    for (const k of Object.keys(ratings)) delete ratings[k];
    localStorage.removeItem(KEY); updateRateBar();
  } }, 'clear').name('Clear ratings (this set)');

  document.getElementById('sheet-next').onclick = () => makeSheet(sheetStart + (state.stages ? 5 : N));
  document.getElementById('sheet-prev').onclick = () => makeSheet(sheetStart - (state.stages ? 5 : N));
  document.getElementById('sheet-stages').onclick = () => { state.stages = !state.stages; state.lives = false; makeSheet(1); };
  document.getElementById('sheet-lives').onclick = () => { state.lives = !state.lives; state.stages = false; sheetSeed = state.seed; makeSheet(1); };
  document.getElementById('sheet-sil').onclick = () => { state.silhouette = !state.silhouette; gui.controllersRecursive().forEach((c) => c.updateDisplay()); makeSheet(sheetStart); };
  document.getElementById('sheet-copy').onclick = () => navigator.clipboard.writeText(JSON.stringify({ exp: exp.id, ratings }, null, 1));
  document.getElementById('sheet-close').onclick = () => { el.style.display = 'none'; };

  // ---------- go ----------
  applyScene(); applyTier(false); loadSeed(state.seed); loop();
  if (q.get('sheet')) makeSheet(+q.get('sheet') || 1);
  if (q.get('benchmark')) runBenchmark();
  window.__lab = { state, scene, camera, renderer, loadSeed, makeSheet, gstate, gtao, composer, key, applyTier };
}
