// Experiment 02: body plans.
// Six different plant architectures built from the same organ library, picked by one gene.
// The question: can the system produce clearly different silhouettes that all still read as plants?
// Structure genes are normalised 0..1 (count, spread, arch, height) and each plan interprets them.
import * as THREE from 'three';
import { mulberry32, bladeGeometry, tubeGeometry, organMaterial, organMatrix, Inst } from './organs.js';

export const id = 'plans';
export const title = 'Body plans';
export const PLANS = ['Rosette', 'Trailing', 'Frond', 'Columnar', 'Umbel', 'Shrub'];

const PALETTES = [
  { name: 'Ember', leafBase: '#173f2f', leafTip: '#4c8a50', leafBack: '#6d2a44', leafEdge: '#7a2a45', leafVar: '#e6e0b0', vein: '#bfe0a6', leafTrans: '#d8ff7a', young: '#ffc9a8',
    stemBase: '#4a2f3a', stemTip: '#5d8a4e', bodyBase: '#54434a', bodyTip: '#6c8558', bodyVar: '#9aa784',
    petalBase: '#6a0f45', petalTip: '#ffb38c', petalEdge: '#ffe2c2', spot: '#3a0826', petalVein: '#a8285c', glow: '#ffb14a', anther: '#ffd27a' },
  { name: 'Moonwater', leafBase: '#16444a', leafTip: '#5aa397', leafBack: '#3c3f78', leafEdge: '#3b3a7a', leafVar: '#cfeae4', vein: '#d2f2ea', leafTrans: '#a8ffd8', young: '#d6c8ff',
    stemBase: '#33395a', stemTip: '#4f8f86', bodyBase: '#434a63', bodyTip: '#5d8a86', bodyVar: '#9fb9b8',
    petalBase: '#27247f', petalTip: '#dcf3ff', petalEdge: '#ffffff', spot: '#11114a', petalVein: '#5560c8', glow: '#6fe6ff', anther: '#c9f6ff' },
  { name: 'Saffron', leafBase: '#34421a', leafTip: '#88a03c', leafBack: '#8a4a22', leafEdge: '#a2441e', leafVar: '#e2e884', vein: '#eee79a', leafTrans: '#f4ff6a', young: '#ffb08a',
    stemBase: '#5a3a26', stemTip: '#7d8f3e', bodyBase: '#66503a', bodyTip: '#8a8a4c', bodyVar: '#b9b07a',
    petalBase: '#a8300e', petalTip: '#ffd65c', petalEdge: '#fff1b0', spot: '#521204', petalVein: '#d0601a', glow: '#ffa53a', anther: '#fff0a0' },
  { name: 'Ghost', leafBase: '#281a33', leafTip: '#573a63', leafBack: '#7a2d5e', leafEdge: '#ff7ab8', leafVar: '#9a6aa8', vein: '#ff9ad0', leafTrans: '#ff7ab0', young: '#ffb0d8',
    stemBase: '#2c2233', stemTip: '#5a4468', bodyBase: '#38303f', bodyTip: '#5b5068', bodyVar: '#8a7c98',
    petalBase: '#e9c8ee', petalTip: '#ffffff', petalEdge: '#ffffff', spot: '#c2387e', petalVein: '#e7a0d0', glow: '#ff7fd4', anther: '#ffd0f0' },
  { name: 'Orchid', leafBase: '#1d4a2a', leafTip: '#5c9a4a', leafBack: '#4a6a3a', leafEdge: '#2f5a2a', leafVar: '#dfeec0', vein: '#c8eab0', leafTrans: '#c8ff80', young: '#e8ffb0',
    stemBase: '#3a4a2a', stemTip: '#6a9a4a', bodyBase: '#4a4a3a', bodyTip: '#6a8a50', bodyVar: '#a0b088',
    petalBase: '#5a1a8a', petalTip: '#f09aff', petalEdge: '#ffe0ff', spot: '#2a0a4a', petalVein: '#8a3ac0', glow: '#d08aff', anther: '#ffe890' },
  { name: 'Coral', leafBase: '#2a4a44', leafTip: '#7aa890', leafBack: '#8a6a70', leafEdge: '#c06a70', leafVar: '#f0e0d8', vein: '#e0f0e0', leafTrans: '#d0ffc0', young: '#ffc8c0',
    stemBase: '#5a4048', stemTip: '#7a9a80', bodyBase: '#5a5058', bodyTip: '#80a090', bodyVar: '#b0c0b8',
    petalBase: '#e03a5a', petalTip: '#ffd0c8', petalEdge: '#fff0e8', spot: '#8a1030', petalVein: '#f07080', glow: '#ff8a90', anther: '#fff0b0' },
];

export const spec = {
  plan: [0, 5, 1], palette: [0, 5, 1], hue: [-0.04, 0.04, 0.001],
  size: [0.85, 1.15, 0.01], count: [0, 1, 0.01], spread: [0, 1, 0.01], arch: [0, 1, 0.01], height: [0, 1, 0.01],
  leafWidth: [0.22, 0.42, 0.01], leafA: [0.5, 0.78, 0.01], leafB: [0.65, 1.3, 0.01], lobes: [0, 3, 1], lobeDepth: [0.15, 0.5, 0.01],
  leafFold: [0.1, 0.55, 0.01], leafRuffle: [0, 0.05, 0.001], leafDroop: [0.2, 1.0, 0.01],
  variegation: [0, 0.75, 0.01], varEdge: [-1, 1, 0.01], veinCount: [6, 13, 1], veinGlow: [0, 1, 0.01], ribs: [5, 11, 1],
  flowers: [0, 1, 0.01], flowerForm: [0, 2, 1], petals: [5, 8, 1], petalLen: [0.3, 0.46, 0.01], petalWidth: [0.28, 0.46, 0.01],
  petalRuffle: [0.02, 0.09, 0.001], petalOpen: [0.4, 0.95, 0.01], spotAmt: [0, 0.7, 0.01], glow: [0.5, 1.6, 0.01],
};

export function genome(seed) {
  const r = mulberry32(seed * 2654435761 + 4211);
  const g = {};
  for (const [k, [a, b, s]] of Object.entries(spec)) g[k] = s >= 1 ? Math.min(b, Math.floor(a + r() * (b - a + 1))) : a + r() * (b - a);
  if (r() < 0.5) g.lobes = 0;
  if (r() < 0.45) g.variegation = 0;
  if (r() < 0.6) g.veinGlow = 0;
  if (r() < 0.3) g.spotAmt = 0;
  return g;
}

const UP = new THREE.Vector3(0, 1, 0), XA = new THREE.Vector3(1, 0, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lerp = (a, b, t) => a + (b - a) * t;
const hueShift = (pal, h) => Object.fromEntries(Object.entries(pal).map(([k, v]) => [k, k === 'name' ? v : '#' + new THREE.Color(v).offsetHSL(h, 0, 0).getHexString()]));
const tangentAt = (pts, i) => new THREE.Vector3().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
const azDir = (az, tilt) => V(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az));
const taper = (pts, r0, r1) => pts.map((_, i) => lerp(r0, r1, i / (pts.length - 1)));

// A growing axis: starts along dir0, bends by gravity (down) and phototropism (up), with a slow wobble.
// collide keeps it outside the pot wall and on the table, for stems that spill over the rim.
function path(o, dir0, len, rnd, { grav = 0, up = 0, wob = 0.35, n = 16, collide = false, res = 40, aim = null } = {}) {
  const dir = dir0.clone().normalize(), p = o.clone(), pts = [p.clone()], seg = len / n;
  const w = V(rnd() - 0.5, (rnd() - 0.5) * 0.3, rnd() - 0.5), ph = rnd() * 6;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    dir.y += (up - grav * (0.3 + 1.4 * t)) * seg;
    if (aim) dir.addScaledVector(aim, (seg / len) * 8 * Math.max(0, 1 - t * 1.6)); // ease from the start direction toward aim
    dir.addScaledVector(w, Math.sin(t * 5 + ph) * seg * wob).normalize();
    p.addScaledVector(dir, seg);
    if (collide) {
      // Inside the pot a stem must climb over the rim (top at 0.11) before it can leave; once outside
      // it stays outside the wall. Without the first rule a drooping stem was pushed straight through the wall.
      const r = Math.hypot(p.x, p.z);
      if (r < 0.52) {
        const minY = 0.18 * THREE.MathUtils.smoothstep(r, 0.18, 0.44);
        if (p.y < minY) { p.y = minY; dir.y = Math.max(dir.y, 0.15); dir.normalize(); }
      } else if (p.y < 0.14 && r < 0.56) { const k = 0.56 / r; p.x *= k; p.z *= k; }
      if (p.y < -0.57) { p.y = -0.57; dir.y = Math.max(dir.y, 0.02); }
    }
    pts.push(p.clone());
  }
  return new THREE.CatmullRomCurve3(pts).getPoints(res);
}
function sideOf(T) {
  const s = new THREE.Vector3().crossVectors(T, UP);
  if (s.lengthSq() < 0.03) s.crossVectors(T, XA);
  return s.normalize();
}

// ---------------------------------------------------------------------------------------------
export function build(g, seed) {
  const rnd = mulberry32(seed * 7919 + 13);
  const group = new THREE.Group();
  const pal = hueShift(PALETTES[Math.round(g.palette)], g.hue);
  const plan = Math.round(g.plan), S = g.size;
  const M = new THREE.Matrix4(), tint = new THREE.Color(), young = new THREE.Color(pal.young), white = new THREE.Color(1, 1, 1);
  const mesh = (geom, mat) => { const m = new THREE.Mesh(geom, mat); m.castShadow = m.receiveShadow = true; group.add(m); return m; };
  const tube = (pts, r0, r1, mat, radial = 8) => mesh(tubeGeometry(pts, taper(pts, r0, r1), { radial }), mat);

  // ---- leaf shape per plan ----
  const leafShape = [
    { W: lerp(0.2, 0.36, (g.leafWidth - 0.22) / 0.2), a: g.leafA, b: g.leafB, fold: 0.25 + g.leafFold * 0.5, ruffle: g.leafRuffle, ruffleFreq: 3, lift: 0.3, droop: lerp(-0.25, 0.75, g.arch), nu: 30, nv: 10 }, // rosette
    { W: g.leafWidth + 0.08, a: 0.8, b: 0.6, fold: g.leafFold * 0.6, lift: 0.2, droop: 0.4, petiole: 0.2, lobes: g.lobes, lobeDepth: g.lobeDepth * 0.7, nu: 20, nv: 8 }, // trailing: small round
    { W: 0.14 + g.leafWidth * 0.3, a: 0.55, b: 1.1, fold: 0.3, lobes: g.lobes, lobeDepth: g.lobeDepth * 0.6, lift: 0.1, droop: g.leafDroop * 0.6, nu: 16, nv: 6 }, // frond pinna
    null, // columnar: leafless
    { W: 0.045 + 0.2 * (g.leafWidth - 0.22), a: 0.75, b: 0.5, fold: 0.5, lift: lerp(1.25, 0.8, g.spread), droop: lerp(1.2, 2.3, g.arch), ruffle: g.leafRuffle * 0.4, ruffleFreq: 5, nu: 44, nv: 6 }, // umbel strap
    { W: g.leafWidth, a: g.leafA, b: g.leafB, lobes: g.lobes, lobeDepth: g.lobeDepth, fold: g.leafFold, ruffle: g.leafRuffle, ruffleFreq: 3.5, lift: 0.25, droop: g.leafDroop, petiole: 0.13, nu: 24, nv: 8 }, // shrub
  ][plan];
  const strap = plan === 4;
  const leafMat = organMaterial({
    base: pal.leafBase, tip: pal.leafTip, gradPow: 0.8, back: pal.leafBack, backAmt: 0.45,
    edge: pal.leafEdge, edgeAmt: plan === 0 ? 0.85 : 0.55, edgeW: plan === 0 ? 0.16 : 0.1,
    veinCol: pal.vein, vein: strap ? 0.3 : 0.5, veinN: strap ? 5 : g.veinCount, veinAng: strap ? 0.05 : 0.7, veinNet: strap || plan === 2 ? 0 : 0.3, netScale: [20, 20 * g.leafWidth],
    vari: g.variegation, varCol: pal.leafVar, varEdge: g.varEdge, varScale: strap ? 0.5 : 1,
    trans: plan === 0 ? 0.45 : 0.9, transCol: pal.leafTrans, glow: pal.glow, glowVein: g.veinGlow * 1.6,
    wind: plan === 0 ? 0.008 : 0.03, roughness: 0.48, clearcoat: plan === 0 ? 0.35 : 0.15,
  });
  const petalMat = organMaterial({
    base: pal.petalBase, tip: pal.petalTip, gradPow: 0.75, back: pal.petalTip, backAmt: 0.35,
    edge: pal.petalEdge, edgeAmt: 0.4, edgeW: 0.18, veinCol: pal.petalVein, vein: 0.3, veinN: 13, veinAng: 1.7,
    spotCol: pal.spot, spot: g.spotAmt, spotScale: 9, spotZone: [0.3, 0.75],
    trans: 0.45, transCol: pal.petalTip, glow: pal.glow, glowBase: g.glow,
    wind: 0.02, roughness: 0.6, sheen: 0.5, sheenColor: pal.petalEdge, sheenRoughness: 0.4, bump: 0.12,
  });
  const stemMat = organMaterial({ base: pal.stemBase, tip: pal.stemTip, gradPow: 0.6, mirror: 1, spotCol: pal.bodyVar, spot: 0.25, spotScale: 30, roughness: 0.5, clearcoat: 0.2, veinN: 0 });
  const bodyMat = organMaterial({ base: pal.bodyBase, tip: pal.bodyTip, gradPow: plan === 5 ? 0.6 : 1.3, mirror: 1, veinN: 0,
    vari: 0.5, varCol: pal.bodyVar, varScale: 2.2, spotCol: pal.bodyVar, spot: 0.35, spotScale: 16, roughness: 0.8, bump: 2.5 });
  const antherMat = new THREE.MeshStandardMaterial({ color: pal.anther, emissive: pal.glow, emissiveIntensity: 0.5 + g.glow * 0.6, roughness: 0.5 });

  // ---- organs ----
  const leaves = leafShape ? new Inst(bladeGeometry(leafShape), leafMat) : null;
  const form = Math.round(g.flowerForm);
  const petalShape = [
    { W: g.petalWidth, a: 1.45, b: 0.75, fold: 0.35, ruffle: g.petalRuffle, ruffleFreq: 4.5, ruffleTip: 0.9, lift: 0.35, droop: 0.95, nu: 30, nv: 12 }, // star
    { W: g.petalWidth * 1.3, a: 1.2, b: 0.6, fold: 0.55, ruffle: g.petalRuffle * 0.6, ruffleFreq: 4, ruffleTip: 1, lift: 0.1, droop: 1.55, nu: 30, nv: 10 }, // bell
    { W: 0.13, a: 1.2, b: 0.6, fold: 0.4, lift: 0.05, droop: 0.35, nu: 14, nv: 4 }, // daisy
  ][form];
  const petals = new Inst(bladeGeometry(petalShape), petalMat);
  const budPetals = new Inst(bladeGeometry({ ...petalShape, ruffle: 0, lift: 0.1, droop: -0.55, nu: 14, nv: 6 }), petalMat);
  const sepals = new Inst(bladeGeometry({ W: 0.2, a: 0.7, b: 1.1, fold: 0.5, lift: 0.1, droop: 0.4, nu: 12, nv: 6 }), leafMat);
  const filaments = new Inst(tubeGeometry(Array.from({ length: 8 }, (_, i) => V(0, i / 7, 0.3 * (i / 7) ** 2)), Array.from({ length: 8 }, (_, i) => 0.014 - 0.006 * i / 7), { radial: 5 }),
    new THREE.MeshStandardMaterial({ color: pal.petalEdge, roughness: 0.6 }));
  const beads = new Inst(new THREE.SphereGeometry(1, 10, 8), antherMat);
  const cone = new THREE.ConeGeometry(0.06, 1, 4); cone.translate(0, 0.5, 0); cone.rotateX(Math.PI / 2);
  const spines = new Inst(cone, new THREE.MeshStandardMaterial({ color: new THREE.Color(pal.bodyVar).lerp(white, 0.5), roughness: 0.6 }));

  function leafAt(P, dir, sz, age = 0, up = UP) {
    tint.copy(white).lerp(young, 0.75 * Math.pow(age, 3)).multiplyScalar(0.88 + rnd() * 0.24);
    leaves.add(organMatrix(P, dir, up, [sz * (0.92 + rnd() * 0.16), sz, sz], M), rnd(), tint);
  }
  // leaves along an axis; mode: 'alt' two-ranked, 'spiral', 'opp' opposite pairs
  function leavesAlong(pts, { count, t0 = 0.16, t1 = 0.96, size, mode = 'alt', terminal = true, out = 0.82, profile = (t) => 0.5 + 0.5 * Math.sin(Math.PI * (0.12 + 0.76 * t)) }) {
    const last = pts.length - 1;
    for (let j = 0; j < count; j++) {
      const t = lerp(t0, t1, count > 1 ? Math.pow(j / (count - 1), 0.9) : 0.5), idx = Math.round(t * last), P = pts[idx], T = tangentAt(pts, idx), Sv = sideOf(T);
      const sz = size * profile(t);
      const sides = mode === 'opp' ? [1, -1] : [j % 2 ? 1 : -1];
      for (const sg of sides) {
        let d;
        if (mode === 'spiral') { const psi = j * 2.39996; d = Sv.clone().multiplyScalar(Math.cos(psi)).addScaledVector(new THREE.Vector3().crossVectors(Sv, T), Math.sin(psi)).multiplyScalar(out).addScaledVector(T, 0.55); }
        else d = Sv.clone().multiplyScalar(sg * out).addScaledVector(T, 0.55);
        d.y += 0.16; leafAt(P, d.normalize(), sz, t);
      }
    }
    if (terminal) leafAt(pts[last], tangentAt(pts, last), size * profile(1), 1);
  }

  const Y = V(0, 1, 0), qf = new THREE.Quaternion(), qs = new THREE.Quaternion(), Mf = new THREE.Matrix4(), Ml = new THREE.Matrix4(), v = new THREE.Vector3();
  function flower(P, axis, s, open) {
    qf.setFromUnitVectors(Y, axis.clone().normalize()).multiply(qs.setFromAxisAngle(Y, rnd() * 6.283));
    Mf.compose(P, qf, V(s, s, s));
    const bud = open < 0.2, target = bud ? budPetals : petals;
    const n = form === 2 ? Math.round(g.petals) * 2 + 5 : form === 1 ? Math.min(6, Math.round(g.petals)) : Math.round(g.petals);
    const whorls = form === 0 ? 2 : 1;
    const e0 = form === 1 ? lerp(1.42, 1.08, open) : lerp(1.38, form === 2 ? 0.12 : 0.22, open);
    for (let w = 0; w < whorls; w++) for (let i = 0; i < n; i++) {
      const a = (i + w * 0.5) / n * 6.283 + (rnd() - 0.5) * 0.08;
      const elev = Math.min(1.5, e0 + w * 0.34 + (rnd() - 0.5) * 0.08), len = g.petalLen * (w ? 0.8 : 1) * (0.95 + rnd() * 0.1);
      Ml.makeRotationY(a).multiply(M.makeTranslation(0, w * 0.012, form === 2 ? 0.05 : 0.03)).multiply(M.makeRotationX(-elev)).multiply(M.makeScale(len, len, len));
      tint.setScalar(bud ? 0.8 : (w ? 1.08 : 0.97) * (0.95 + rnd() * 0.1));
      target.add(M.multiplyMatrices(Mf, Ml), rnd(), tint);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i + 0.25) / 5 * 6.283, elev = bud || form === 1 ? 1.15 : -0.15, len = g.petalLen * (bud ? 0.75 : 0.5);
      Ml.makeRotationY(a).multiply(M.makeTranslation(0, -0.01, 0.02)).multiply(M.makeRotationX(-elev)).multiply(M.makeScale(len, len, len));
      sepals.add(M.multiplyMatrices(Mf, Ml), rnd());
    }
    if (bud) return;
    const rot = Mf.clone().setPosition(0, 0, 0);
    if (form === 2) { // daisy disc
      v.set(0, 0.012, 0).applyMatrix4(Mf);
      beads.add(Ml.makeTranslation(v.x, v.y, v.z).multiply(rot).multiply(M.makeScale(0.075, 0.04, 0.075)), rnd());
      return;
    }
    const ns = 8 + Math.floor(rnd() * 6), len = g.petalLen * (form === 1 ? 0.75 : 0.6);
    for (let i = 0; i < ns; i++) {
      const a = i / ns * 6.283 + rnd() * 0.3, l = len * (0.85 + rnd() * 0.3);
      Ml.makeRotationY(a).multiply(M.makeScale(form === 1 ? l * 0.5 : l, l, form === 1 ? l * 0.5 : l));
      M.multiplyMatrices(Mf, Ml);
      filaments.add(M, rnd());
      v.set(0, 1, 0.3).applyMatrix4(M);
      beads.add(Ml.makeTranslation(v.x, v.y, v.z).multiply(rot).multiply(new THREE.Matrix4().makeScale(0.017, 0.03, 0.017)), rnd());
    }
  }
  // a tip flower on its own short stalk, so it sits clear of the leaves around the tip
  function tipFlower(P, T, scale, open, stalk) {
    const pp = path(P, T.clone().add(V(0, 0.7, 0)), stalk, rnd, { up: 1.2, wob: 0.1, n: 4, res: 8 });
    tube(pp, 0.009, 0.007, stemMat, 5);
    flower(pp[8], tangentAt(pp, 8), scale, open);
  }
  // flowers up the top of a stalk on short pedicels, buds at the tip
  function raceme(pts, t0, count, scale) {
    const last = pts.length - 1;
    for (let j = 0; j < count; j++) {
      const t = lerp(t0, 0.99, j / Math.max(1, count - 1)), idx = Math.round(t * last), P = pts[idx], T = tangentAt(pts, idx);
      const d = sideOf(T).applyAxisAngle(T, j * 2.39996 + rnd()).multiplyScalar(0.85).addScaledVector(T, 0.5);
      const pp = path(P, d, (0.1 + rnd() * 0.06) * S, rnd, { up: 1.5, wob: 0.1, n: 5, res: 8 });
      tube(pp, 0.009, 0.007, stemMat, 5);
      flower(pp[8], tangentAt(pp, 8), scale * (1 - 0.3 * t), t > 0.8 && count > 2 ? 0.03 : g.petalOpen);
    }
  }

  // ---- body plans ----
  const plans = [
    function rosette() {
      const n = Math.round(lerp(14, 32, g.count)), R = lerp(0.78, 1.2, g.spread) * S;
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1), a = i * 2.39996, e = lerp(1.3, 0.22 + (1 - g.spread) * 0.35, Math.pow(f, 0.7));
        const d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
        const up = V(-Math.cos(a) * Math.sin(e), Math.cos(e), -Math.sin(a) * Math.sin(e));
        leafAt(V(Math.cos(a) * (0.02 + 0.05 * f), 0.03 + (1 - f) * 0.07, Math.sin(a) * (0.02 + 0.05 * f)), d, R * lerp(0.3, 1, Math.pow(f, 0.6)), 1 - f, up);
      }
      if (g.flowers > 0.22) {
        const pts = path(V(0, 0.05, 0), azDir(rnd() * 6.283, 0.08 + rnd() * 0.15), lerp(1.0, 1.75, g.height) * S, rnd, { grav: 0.1 });
        tube(pts, 0.026, 0.01, stemMat);
        raceme(pts, 0.5, Math.round(lerp(3, 9, g.flowers)), 0.55);
      }
    },
    function trailing() {
      const n = Math.round(lerp(6, 11, g.count)), az0 = rnd() * 6.283, lsz = lerp(0.3, 0.42, g.spread) * S;
      for (let s = 0; s < n; s++) {
        const az = az0 + s * 6.283 / n + (rnd() - 0.5) * 0.5, len = lerp(1.0, 1.7, g.height) * (0.65 + rnd() * 0.5) * S;
        const pts = path(V(Math.cos(az) * 0.14, 0, Math.sin(az) * 0.14), azDir(az, lerp(0.5, 0.95, rnd())), len, rnd, { grav: lerp(2.6, 4.2, g.arch), collide: true, n: 22, wob: 0.5 });
        tube(pts, 0.02, 0.007, stemMat, 6);
        const fl = rnd() < g.flowers * 0.8;
        leavesAlong(pts, { count: Math.round(len * lerp(7, 11, g.count)), t0: 0.08, t1: fl ? 0.86 : 0.96, terminal: !fl, size: lsz, mode: 'alt', profile: (t) => 1 - 0.45 * t });
        if (fl) tipFlower(pts[40], tangentAt(pts, 40), 0.5, g.petalOpen, 0.14 * S);
      }
      for (let s = 0, m = 4 + Math.round(g.count * 3); s < m; s++) { // short upright shoots fill the crown
        const az = rnd() * 6.283, pts = path(V(Math.cos(az) * 0.08, 0, Math.sin(az) * 0.08), azDir(az, 0.15 + rnd() * 0.5), (0.25 + rnd() * 0.25) * S, rnd, { grav: 0.6, n: 6, res: 12 });
        tube(pts, 0.016, 0.007, stemMat, 6);
        leavesAlong(pts, { count: 4, t0: 0.2, size: lsz, mode: 'alt', profile: () => 0.9 });
      }
    },
    function frond() {
      const n = Math.round(lerp(5, 9, g.count)), az0 = rnd() * 6.283;
      for (let s = 0; s < n; s++) {
        const f = s / Math.max(1, n - 1), az = az0 + s * 2.39996;
        const len = lerp(1.1, 1.75, g.height) * S * (0.72 + 0.36 * f);
        const pts = path(V(Math.cos(az) * 0.05, 0, Math.sin(az) * 0.05), azDir(az, lerp(0.3, 0.95, g.spread) * (0.55 + 0.55 * f)), len, rnd, { grav: lerp(0.5, 1.25, g.arch) });
        tube(pts, 0.022, 0.005, stemMat, 6);
        const pairs = Math.round(lerp(9, 15, g.count));
        leavesAlong(pts, { count: pairs, t0: 0.2, t1: 0.97, size: len * lerp(0.2, 0.3, g.leafDroop), mode: 'opp', out: 0.95, profile: (t) => Math.pow(Math.sin(Math.PI * (0.08 + 0.86 * t)), 0.8) + 0.12 });
        if (g.flowers > 0.45) for (let j = 2; j < 40; j += 3) { // glowing spore beads under the rachis
          M.makeTranslation(pts[j].x, pts[j].y - 0.022, pts[j].z).multiply(Ml.makeScale(0.016, 0.016, 0.016)); beads.add(M, rnd());
        }
      }
      for (let c = 0, nc = 1 + (rnd() < 0.5 ? 1 : 0); c < nc; c++) { // unfurling croziers
        const az = rnd() * 6.283, h = (0.32 + rnd() * 0.3) * S, r0 = 0.07 + rnd() * 0.05, cp = [], lean = 0.12 + rnd() * 0.1;
        for (let i = 0; i <= 10; i++) cp.push([lean * (i / 10) ** 2 * h, h * i / 10]);
        for (let i = 1; i <= 26; i++) { const u = i / 26, th = u * 2.3 * Math.PI, r = r0 * (1 - 0.82 * u); cp.push([lean * h + r0 - r * Math.cos(th), h + r * Math.sin(th)]); }
        const pts = cp.map(([x, y]) => V(Math.cos(az) * x, y, Math.sin(az) * x));
        tube(pts, 0.02, 0.012, stemMat, 7);
      }
    },
    function columnar() {
      const n = 1 + Math.round(g.count * 3.2), ribs = Math.round(g.ribs), radial = ribs * 8, ring = radial + 1, az0 = rnd() * 6.283;
      for (let c = 0; c < n; c++) {
        const az = az0 + c * 2.39996, off = c ? 0.13 + rnd() * 0.08 : 0;
        const h = lerp(0.75, 1.9, g.height) * S * (c ? 0.3 + rnd() * 0.5 : 1), R = lerp(0.12, 0.19, g.spread) * (c ? 0.78 : 1) * (n > 2 ? 0.88 : 1);
        const lean = V(Math.cos(az), 0, Math.sin(az)).multiplyScalar(c ? 0.1 + rnd() * 0.12 : (rnd() - 0.5) * 0.1), np = 28, pts = [], rad = [];
        for (let i = 0; i < np; i++) {
          const t = i / (np - 1);
          pts.push(V(Math.cos(az) * off + lean.x * t * t, -0.05 + (h + 0.05) * t, Math.sin(az) * off + lean.z * t * t));
          rad.push(R * (0.8 + 0.2 * THREE.MathUtils.smoothstep(t, 0, 0.3)) * (t > 0.84 ? Math.sqrt(Math.max(0.03, 1 - ((t - 0.84) / 0.16) ** 2)) : 1));
        }
        const geom = tubeGeometry(pts, rad, { radial, ribs, ribAmp: lerp(0.1, 0.22, g.arch) });
        mesh(geom, bodyMat);
        const pos = geom.attributes.position, nor = geom.attributes.normal, P = V(0, 0, 0), Nn = V(0, 0, 0);
        const at = (i, k) => { const vi = i * ring + k * 8; P.fromBufferAttribute(pos, vi); Nn.fromBufferAttribute(nor, vi); };
        for (let i = 3; i < np - 2; i += 2) for (let k = 0; k < ribs; k++) { // areoles with spine pairs along each rib
          at(i, k);
          for (let sp = 0; sp < 3; sp++) {
            const d = Nn.clone().add(V(rnd() - 0.5, rnd() - 0.3, rnd() - 0.5).multiplyScalar(0.9)).normalize();
            spines.add(organMatrix(P, d, UP, (0.05 + rnd() * 0.04) * (0.7 + g.leafDroop * 0.6), M), rnd());
          }
        }
        const nf = Math.round(g.flowers * 3) + (c ? 0 : 1), k0 = Math.floor(rnd() * ribs);
        for (let j = 0; j < nf; j++) { at(np - 4, (k0 + j * Math.max(1, Math.round(ribs / 3))) % ribs); flower(P.clone(), Nn.clone().multiplyScalar(0.6).add(V(0, 0.7, 0)), c ? 0.42 : 0.58, j === 2 ? 0.03 : g.petalOpen); }
      }
    },
    function umbel() {
      const R = lerp(0.15, 0.22, g.spread) * S, bp = [], br = [];
      for (let i = 0; i < 16; i++) { const t = i / 15; bp.push(V(0, -0.12 + 0.34 * t, 0)); br.push(R * (0.25 + 0.75 * Math.pow(Math.sin(Math.PI * (0.12 + 0.78 * t)), 0.9)) * (1 - 0.55 * THREE.MathUtils.smoothstep(t, 0.6, 1))); }
      mesh(tubeGeometry(bp, br, { radial: 40, ribs: Math.round(g.ribs), ribAmp: 0.025 }), bodyMat);
      const n = Math.round(lerp(5, 9, g.count)), az0 = rnd() * 6.283;
      for (let i = 0; i < n; i++) {
        const az = az0 + i * 2.39996, sz = lerp(0.95, 1.45, g.height) * S * (0.7 + rnd() * 0.45);
        leafAt(V(Math.cos(az) * 0.03, 0.17, Math.sin(az) * 0.03), V(Math.cos(az), 0.05, Math.sin(az)), sz, 0.3 * rnd());
      }
      const ns = g.flowers > 0.6 && rnd() < 0.5 ? 2 : 1;
      for (let s = 0; s < ns; s++) {
        const pts = path(V(0, 0.18, 0), azDir(rnd() * 6.283, 0.06 + rnd() * 0.14 + s * 0.15), lerp(1.3, 1.95, g.height) * S * (1 - 0.2 * s), rnd, { grav: 0.06, wob: 0.2 });
        tube(pts, 0.026, 0.016, stemMat);
        const tip = pts[40], m = Math.round(lerp(8, 18, g.flowers)), L = lerp(0.2, 0.34, g.spread) * S;
        for (let j = 0; j < m; j++) {
          const y = 1 - (j + 0.5) / m * 1.45, r = Math.sqrt(Math.max(0, 1 - y * y)), ph = j * 2.39996;
          const d = V(r * Math.cos(ph), y, r * Math.sin(ph));
          const pp = path(tip, d, L * (0.85 + rnd() * 0.3), rnd, { wob: 0.1, n: 4, res: 6 });
          tube(pp, 0.007, 0.006, stemMat, 4);
          flower(pp[6], d, 0.36, j % 6 === 5 ? 0.03 : g.petalOpen);
        }
      }
    },
    function shrub() {
      const maxD = 3, spread = lerp(0.45, 0.9, g.spread);
      // a child leaves along its parent's direction and eases toward its own, so forks curve instead of kinking
      const branch = (o, dir, len, r0, depth, from) => {
        const start = from ? from.clone().multiplyScalar(0.55).addScaledVector(dir, 0.45) : dir;
        const pts = path(o, start, len, rnd, { up: 0.2, grav: depth ? g.arch * 0.5 : 0, wob: depth ? 2.4 : 1.6, n: 10, res: 24, aim: from ? dir.clone().normalize() : null });
        const r1 = r0 * 0.62;
        tube(pts, r0, r1, depth < 2 ? bodyMat : stemMat, depth < 2 ? 8 : 6);
        const end = pts[24], T = tangentAt(pts, 24);
        if (depth === maxD) {
          const fl = rnd() < g.flowers * 0.7; // a flowering tip drops its end leaves to make room
          leavesAlong(pts, { count: Math.round(lerp(3, 6, g.count)), t0: 0.25, t1: fl ? 0.68 : 0.96, terminal: !fl, size: lerp(0.24, 0.32, g.leafDroop) * S, mode: 'spiral' });
          if (fl) tipFlower(end, T, 0.45, rnd() < 0.25 ? 0.03 : g.petalOpen, 0.22 * S);
          return;
        }
        const kids = 2 + (rnd() < 0.25 + g.count * 0.35 ? 1 : 0), a0 = rnd() * 6.283, side = sideOf(T);
        for (let k = 0; k < kids; k++) {
          const d = T.clone().multiplyScalar(Math.cos(spread)).addScaledVector(side.clone().applyAxisAngle(T, a0 + k * 6.283 / kids + (rnd() - 0.5) * 0.6), Math.sin(spread));
          branch(end, d, len * (0.66 + rnd() * 0.14), r1, depth + 1, T);
        }
      };
      branch(V(0, -0.03, 0), azDir(rnd() * 6.283, 0.1 + rnd() * 0.25), lerp(0.5, 0.85, g.height) * S, 0.055, 0);
    },
  ];
  plans[plan]();

  for (const inst of [leaves, petals, budPetals, sepals, filaments, beads, spines]) { const m = inst && inst.build(); if (m) group.add(m); }
  return group;
}

// shared with later experiments
export { PALETTES, path, sideOf, tangentAt, azDir, taper, hueShift, lerp, V };
