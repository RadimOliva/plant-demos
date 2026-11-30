// Experiment 01: hero plant (ceiling test).
// One hand-designed species pushed on every layer: a ribbed swollen base, arching leafy stems,
// tall flower stalks with ruffled spotted blooms. The question: can it look good enough at all?
import * as THREE from 'three';
import { mulberry32, bladeGeometry, tubeGeometry, organMaterial, organMatrix, Inst } from './organs.js';

export const id = 'hero';
export const title = 'Hero plant';

const PALETTES = [
  { name: 'Ember', leafBase: '#173f2f', leafTip: '#4c8a50', leafBack: '#6d2a44', leafEdge: '#7a2a45', leafVar: '#e6e0b0', vein: '#bfe0a6', leafTrans: '#d8ff7a', young: '#ffc9a8',
    stemBase: '#4a2f3a', stemTip: '#5d8a4e', caudexBase: '#54434a', caudexTip: '#6c8558', caudexVar: '#9aa784',
    petalBase: '#6a0f45', petalTip: '#ffb38c', petalEdge: '#ffe2c2', spot: '#3a0826', petalVein: '#a8285c', glow: '#ffb14a', anther: '#ffd27a' },
  { name: 'Moonwater', leafBase: '#16444a', leafTip: '#5aa397', leafBack: '#3c3f78', leafEdge: '#3b3a7a', leafVar: '#cfeae4', vein: '#d2f2ea', leafTrans: '#a8ffd8', young: '#d6c8ff',
    stemBase: '#33395a', stemTip: '#4f8f86', caudexBase: '#434a63', caudexTip: '#5d8a86', caudexVar: '#9fb9b8',
    petalBase: '#27247f', petalTip: '#dcf3ff', petalEdge: '#ffffff', spot: '#11114a', petalVein: '#5560c8', glow: '#6fe6ff', anther: '#c9f6ff' },
  { name: 'Saffron', leafBase: '#34421a', leafTip: '#88a03c', leafBack: '#8a4a22', leafEdge: '#a2441e', leafVar: '#e2e884', vein: '#eee79a', leafTrans: '#f4ff6a', young: '#ffb08a',
    stemBase: '#5a3a26', stemTip: '#7d8f3e', caudexBase: '#66503a', caudexTip: '#8a8a4c', caudexVar: '#b9b07a',
    petalBase: '#a8300e', petalTip: '#ffd65c', petalEdge: '#fff1b0', spot: '#521204', petalVein: '#d0601a', glow: '#ffa53a', anther: '#fff0a0' },
  { name: 'Ghost', leafBase: '#281a33', leafTip: '#573a63', leafBack: '#7a2d5e', leafEdge: '#ff7ab8', leafVar: '#9a6aa8', vein: '#ff9ad0', leafTrans: '#ff7ab0', young: '#ffb0d8',
    stemBase: '#2c2233', stemTip: '#5a4468', caudexBase: '#38303f', caudexTip: '#5b5068', caudexVar: '#8a7c98',
    petalBase: '#e9c8ee', petalTip: '#ffffff', petalEdge: '#ffffff', spot: '#c2387e', petalVein: '#e7a0d0', glow: '#ff7fd4', anther: '#ffd0f0' },
];

// gene: [min, max, step]
export const spec = {
  palette: [0, 3, 1], hue: [-0.04, 0.04, 0.001],
  stems: [5, 9, 1], stemLen: [1.0, 1.55, 0.01], stemArch: [0.35, 0.95, 0.01], stemSpread: [0.45, 0.95, 0.01],
  leaves: [5, 9, 1], spiral: [0, 1, 1], leafSize: [0.42, 0.62, 0.01], leafWidth: [0.24, 0.46, 0.01], leafA: [0.55, 1.0, 0.01], leafB: [0.65, 1.3, 0.01],
  lobes: [0, 3, 1], lobeDepth: [0.15, 0.5, 0.01], leafFold: [0.1, 0.55, 0.01], leafRuffle: [0, 0.05, 0.001], leafDroop: [0.3, 1.1, 0.01],
  variegation: [0, 0.75, 0.01], varEdge: [-1, 1, 0.01], veinCount: [6, 13, 1], veinGlow: [0, 1, 0.01],
  caudexR: [0.22, 0.33, 0.01], caudexH: [0.42, 0.72, 0.01], ribs: [5, 9, 1],
  scapes: [1, 3, 1], scapeLen: [1.5, 2.1, 0.01], petals: [5, 8, 1], petalLen: [0.34, 0.5, 0.01], petalWidth: [0.3, 0.5, 0.01],
  petalRuffle: [0.02, 0.09, 0.001], petalOpen: [0.35, 0.95, 0.01], spotAmt: [0, 0.7, 0.01], glow: [0.3, 1.6, 0.01],
};

export function genome(seed) {
  const r = mulberry32(seed * 2654435761 + 97);
  const g = {};
  for (const [k, [a, b, s]] of Object.entries(spec)) g[k] = s >= 1 ? Math.min(b, Math.floor(a + r() * (b - a + 1))) : a + r() * (b - a);
  if (r() < 0.5) g.lobes = 0;
  if (r() < 0.45) g.variegation = 0;
  if (r() < 0.6) g.veinGlow = 0;
  if (r() < 0.3) g.spotAmt = 0;
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);
const hueShift = (pal, h) => Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, k === 'name' ? v : '#' + new THREE.Color(v).offsetHSL(h, 0, 0).getHexString()]));
const lerp = (a, b, t) => a + (b - a) * t;

function stemCurve(origin, az, tilt, len, arch, rnd, nod = 0) {
  const dir = new THREE.Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az));
  const p = origin.clone(), pts = [p.clone()], n = 18, seg = len / n;
  const wob = new THREE.Vector3(rnd() - 0.5, 0, rnd() - 0.5), ph = rnd() * 6;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    dir.y -= arch * seg * (0.3 + 1.4 * t);
    if (nod && t > 0.72) dir.y -= nod * seg * 7;
    dir.addScaledVector(wob, Math.sin(t * 5 + ph) * seg * 0.35).normalize();
    p.addScaledVector(dir, seg); pts.push(p.clone());
  }
  return new THREE.CatmullRomCurve3(pts).getPoints(40);
}
const tangentAt = (pts, i) => new THREE.Vector3().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();

export function build(g, seed) {
  const rnd = mulberry32(seed * 7919 + 13);
  const group = new THREE.Group();
  const pal = hueShift(PALETTES[Math.round(g.palette)], g.hue);
  const addMesh = (geom, mat) => { const m = new THREE.Mesh(geom, mat); m.castShadow = m.receiveShadow = true; group.add(m); return m; };

  // ---- materials (surface layer) ----
  const leafMat = organMaterial({
    base: pal.leafBase, tip: pal.leafTip, gradPow: 0.8, back: pal.leafBack, backAmt: 0.45,
    edge: pal.leafEdge, edgeAmt: 0.55, edgeW: 0.1,
    veinCol: pal.vein, vein: 0.5, veinN: g.veinCount, veinAng: 0.7, veinNet: 0.3, netScale: [20, 20 * g.leafWidth],
    vari: g.variegation, varCol: pal.leafVar, varEdge: g.varEdge,
    trans: 0.9, transCol: pal.leafTrans, glow: pal.glow, glowVein: g.veinGlow * 1.6,
    wind: 0.03, roughness: 0.48, clearcoat: 0.15,
  });
  const petalMat = organMaterial({
    base: pal.petalBase, tip: pal.petalTip, gradPow: 0.75, back: pal.petalTip, backAmt: 0.35,
    edge: pal.petalEdge, edgeAmt: 0.4, edgeW: 0.18,
    veinCol: pal.petalVein, vein: 0.3, veinN: 13, veinAng: 1.7,
    spotCol: pal.spot, spot: g.spotAmt, spotScale: 9, spotZone: [0.3, 0.75],
    trans: 0.45, transCol: pal.petalTip, glow: pal.glow, glowBase: g.glow, glowSpot: 0,
    wind: 0.02, roughness: 0.6, sheen: 0.5, sheenColor: pal.petalEdge, sheenRoughness: 0.4, bump: 0.12,
  });
  const stemMat = organMaterial({ base: pal.stemBase, tip: pal.stemTip, gradPow: 0.6, mirror: 1, spotCol: pal.caudexVar, spot: 0.25, spotScale: 30, roughness: 0.5, clearcoat: 0.2, veinN: 0 });
  const caudexMat = organMaterial({
    base: pal.caudexBase, tip: pal.caudexTip, gradPow: 1.6, mirror: 1, veinN: 0,
    vari: 0.55, varCol: pal.caudexVar, varScale: 2.2, spotCol: pal.caudexVar, spot: 0.4, spotScale: 16, roughness: 0.82, bump: 2.5,
  });
  const filamentMat = new THREE.MeshStandardMaterial({ color: pal.petalEdge, roughness: 0.6 });
  const antherMat = new THREE.MeshStandardMaterial({ color: pal.anther, emissive: pal.glow, emissiveIntensity: 0.5 + g.glow * 0.6, roughness: 0.5 });

  // ---- organ shapes (organ layer) ----
  const leaves = new Inst(bladeGeometry({
    W: g.leafWidth, a: g.leafA, b: g.leafB, lobes: g.lobes, lobeDepth: g.lobeDepth, fold: g.leafFold,
    ruffle: g.leafRuffle, ruffleFreq: 3.5, lift: 0.25, droop: g.leafDroop, petiole: 0.13, nu: 40, nv: 12,
  }), leafMat);
  const petalShape = { W: g.petalWidth, a: 1.45, b: 0.75, fold: 0.35, ruffle: g.petalRuffle, ruffleFreq: 4.5, ruffleTip: 0.9, nu: 30, nv: 12 };
  const petals = new Inst(bladeGeometry({ ...petalShape, lift: 0.35, droop: 0.95 }), petalMat);
  const budPetals = new Inst(bladeGeometry({ ...petalShape, ruffle: 0, lift: 0.1, droop: -0.55, nu: 16, nv: 8 }), petalMat);
  const sepals = new Inst(bladeGeometry({ W: 0.2, a: 0.7, b: 1.1, fold: 0.5, lift: 0.1, droop: 0.4, nu: 12, nv: 6 }), leafMat);
  const filaments = new Inst(tubeGeometry(Array.from({ length: 8 }, (_, i) => new THREE.Vector3(0, i / 7, 0.3 * (i / 7) ** 2)), Array.from({ length: 8 }, (_, i) => 0.014 - 0.006 * i / 7), { radial: 5 }), filamentMat);
  const anthers = new Inst(new THREE.SphereGeometry(1, 10, 8), antherMat);

  // ---- body plan ----
  // caudex: swollen ribbed base
  const H = g.caudexH, R = g.caudexR, cn = 22, cpts = [], crad = [];
  const lean = new THREE.Vector3(rnd() - 0.5, 0, rnd() - 0.5).multiplyScalar(0.12);
  for (let i = 0; i < cn; i++) {
    const t = i / (cn - 1);
    cpts.push(new THREE.Vector3(lean.x * t * t, -0.06 + (H + 0.06) * t, lean.z * t * t));
    const bulb = Math.pow(Math.sin(Math.PI * (0.16 + 0.72 * t)), 0.8);
    crad.push(R * (0.45 + 0.55 * bulb) * (1 - 0.4 * THREE.MathUtils.smoothstep(t, 0.72, 1)));
  }
  addMesh(tubeGeometry(cpts, crad, { radial: 80, ribs: g.ribs, ribAmp: 0.055 }), caudexMat);
  const crown = cpts[cn - 1].clone(), crownR = crad[cn - 1];

  const M = new THREE.Matrix4(), tint = new THREE.Color(), young = new THREE.Color(pal.young), white = new THREE.Color(1, 1, 1);

  // crown bracts hide where the stems emerge
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + rnd();
    const d = new THREE.Vector3(Math.cos(a) * 0.75, 0.66, Math.sin(a) * 0.75);
    sepals.add(organMatrix(crown.clone().addScaledVector(d, crownR * 0.5).setY(crown.y - 0.03), d, UP, 0.2 + rnd() * 0.08, M), rnd());
  }

  // leafy stems, golden-angle around the crown
  const nS = Math.round(g.stems), az0 = rnd() * 6.283;
  for (let s = 0; s < nS; s++) {
    const az = az0 + s * 2.39996, f = s / Math.max(1, nS - 1);
    const tilt = g.stemSpread * (0.55 + 0.55 * f) + (rnd() - 0.5) * 0.15;
    const len = g.stemLen * (0.75 + 0.35 * f) * (0.9 + rnd() * 0.2);
    const o = crown.clone().add(new THREE.Vector3(Math.cos(az), 0, Math.sin(az)).multiplyScalar(crownR * 0.45)).setY(crown.y - 0.04);
    const pts = stemCurve(o, az, tilt, len, g.stemArch * (0.8 + rnd() * 0.4), rnd);
    addMesh(tubeGeometry(pts, pts.map((_, i) => lerp(0.034, 0.011, i / 40)), { radial: 8 }), stemMat);
    const nL = Math.round(g.leaves);
    for (let j = 0; j < nL; j++) {
      const last = j === nL - 1, t = last ? 1 : 0.16 + 0.8 * Math.pow(j / (nL - 1), 0.9);
      const idx = Math.round(t * 40), P = pts[idx], T = tangentAt(pts, idx);
      const S = new THREE.Vector3().crossVectors(T, UP).normalize();
      let dir;
      if (last) dir = T.clone();
      else if (g.spiral >= 0.5) { const psi = j * 2.39996 + s; dir = S.clone().multiplyScalar(Math.cos(psi)).addScaledVector(new THREE.Vector3().crossVectors(S, T), Math.sin(psi)).multiplyScalar(0.85).addScaledVector(T, 0.55); }
      else dir = S.clone().multiplyScalar((j % 2 ? 1 : -1) * 0.82).addScaledVector(T, 0.55);
      dir.y += 0.18; dir.normalize();
      const sz = g.leafSize * (0.5 + 0.5 * Math.sin(Math.PI * (0.12 + 0.76 * t))) * (0.9 + rnd() * 0.2);
      tint.copy(white).lerp(young, 0.75 * Math.pow(t, 3)).multiplyScalar(0.88 + rnd() * 0.24);
      leaves.add(organMatrix(P, dir, UP, [sz * (0.92 + rnd() * 0.16), sz, sz], M), rnd(), tint);
    }
  }

  // flowers
  const Y = new THREE.Vector3(0, 1, 0), qf = new THREE.Quaternion(), qs = new THREE.Quaternion(), Mf = new THREE.Matrix4(), Ml = new THREE.Matrix4(), v = new THREE.Vector3();
  function addFlower(P, axis, s, open) {
    qf.setFromUnitVectors(Y, axis).multiply(qs.setFromAxisAngle(Y, rnd() * 6.283));
    Mf.compose(P, qf, new THREE.Vector3(s, s, s));
    const n = Math.round(g.petals), bud = open < 0.2, target = bud ? budPetals : petals;
    const e0 = lerp(1.38, 0.22, open);
    for (let w = 0; w < 2; w++) for (let i = 0; i < n; i++) {
      const a = (i + w * 0.5) / n * 6.283 + (rnd() - 0.5) * 0.08;
      const elev = Math.min(1.5, e0 + w * 0.34 + (rnd() - 0.5) * 0.08), len = g.petalLen * (w ? 0.8 : 1) * (0.95 + rnd() * 0.1);
      Ml.makeRotationY(a).multiply(M.makeTranslation(0, w * 0.012, 0.03)).multiply(M.makeRotationX(-elev)).multiply(M.makeScale(len, len, len));
      tint.setScalar(bud ? 0.8 : (w ? 1.08 : 0.97) * (0.95 + rnd() * 0.1));
      target.add(M.multiplyMatrices(Mf, Ml), rnd(), tint);
    }
    for (let i = 0; i < 5; i++) { // calyx
      const a = (i + 0.25) / 5 * 6.283, elev = bud ? 1.15 : -0.15, len = g.petalLen * (bud ? 0.75 : 0.5);
      Ml.makeRotationY(a).multiply(M.makeTranslation(0, -0.01, 0.02)).multiply(M.makeRotationX(-elev)).multiply(M.makeScale(len, len, len));
      sepals.add(M.multiplyMatrices(Mf, Ml), rnd());
    }
    if (!bud) {
      const ns = 8 + Math.floor(rnd() * 6), len = g.petalLen * 0.6;
      for (let i = 0; i < ns; i++) {
        const a = i / ns * 6.283 + rnd() * 0.3, l = len * (0.85 + rnd() * 0.3);
        Ml.makeRotationY(a).multiply(M.makeScale(l, l, l));
        M.multiplyMatrices(Mf, Ml);
        filaments.add(M, rnd());
        v.set(0, 1, 0.3).applyMatrix4(M);
        anthers.add(Ml.makeTranslation(v.x, v.y, v.z).multiply(Mf.clone().setPosition(0, 0, 0)).multiply(new THREE.Matrix4().makeScale(0.017, 0.03, 0.017)), rnd());
      }
    }
  }
  const nF = Math.round(g.scapes), fz = rnd() * 6.283;
  for (let k = 0; k < nF; k++) {
    const az = fz + k * 6.283 / nF + (rnd() - 0.5) * 0.6;
    const pts = stemCurve(crown.clone().setY(crown.y - 0.02), az, 0.12 + rnd() * 0.2 + 0.1 * k, g.scapeLen * (1 - 0.16 * k), 0.12, rnd, 0.55);
    addMesh(tubeGeometry(pts, pts.map((_, i) => lerp(0.028, 0.013, i / 40)), { radial: 8 }), stemMat);
    addFlower(pts[40], tangentAt(pts, 40), 1, g.petalOpen);
    [[0.7, 0.62], [0.84, 0.45]].forEach(([t, sc], bi) => { // side buds on short pedicels
      const idx = Math.round(t * 40), P = pts[idx], T = tangentAt(pts, idx);
      const out = new THREE.Vector3().crossVectors(T, UP).normalize().applyAxisAngle(T, bi * 2.6 + rnd() * 2).multiplyScalar(0.8).addScaledVector(T, 0.7).normalize();
      const pp = stemCurve(P, Math.atan2(out.z, out.x), Math.acos(THREE.MathUtils.clamp(out.y, -1, 1)), 0.16 + rnd() * 0.08, -0.6, rnd);
      addMesh(tubeGeometry(pp, pp.map((_, i) => lerp(0.011, 0.008, i / 40)), { radial: 5 }), stemMat);
      addFlower(pp[40], tangentAt(pp, 40), sc, 0.03);
    });
  }

  for (const inst of [leaves, petals, budPetals, sepals, filaments, anthers]) { const m = inst.build(); if (m) group.add(m); }
  return group;
}
