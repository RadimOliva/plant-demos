// Experiment 03: species variety.
// Adds a species layer on top of the six body plans: growth habit (3-4 per plan), leaf type (8),
// surface pattern (7), flower form (5), flower arrangement (3), separate leaf and flower palettes, rare traits.
// The question: on a sheet of 25 plants of ONE plan, how many read as different species?
import * as THREE from 'three';
import { mulberry32, bladeGeometry, tubeGeometry, organMaterial, organMatrix, Inst } from './organs.js';
import { PALETTES, path as basePath, sideOf, tangentAt, azDir, taper, hueShift, lerp, V } from './exp-plans.js';

export const id = 'species';
export const title = 'Species variety';
export const PLANS = ['Rosette', 'Trailing', 'Frond', 'Columnar', 'Bulb', 'Shrub'];
export const HABITS = [
  ['open', 'vase', 'ball', 'tiered'],
  ['cascade', 'pearls', 'climber'],
  ['arching', 'fan palm', 'tree fern', 'sword'],
  ['columns', 'barrel', 'candelabra', 'pads'],
  ['umbel', 'spike', 'solitary'],
  ['round', 'weeping', 'upright', 'umbrella'],
];
export const LEAF_TYPES = ['ovate', 'lance', 'round', 'heart', 'lobed', 'palmate', 'linear', 'toothed'];
export const PATTERNS = ['plain', 'patches', 'margin', 'stripes', 'polka', 'centre', 'net'];
export const FORMS = ['star', 'bell', 'daisy', 'spider', 'double'];

export const spec = {
  plan: [0, 5, 1], habit: [0, 3, 1], leafType: [0, 7, 1], pattern: [0, 6, 1], flowerForm: [0, 4, 1], inflo: [0, 2, 1], rare: [0, 3, 1],
  leafPal: [0, 5, 1], flowerPal: [0, 5, 1], hue: [-0.07, 0.07, 0.001],
  size: [0.85, 1.15, 0.01], count: [0, 1, 0.01], spread: [0, 1, 0.01], arch: [0, 1, 0.01], height: [0, 1, 0.01], trunk: [0, 1, 0.01],
  leafW: [0, 1, 0.01], leafFold: [0, 1, 0.01], leafRuffle: [0, 1, 0.01], leafDroop: [0, 1, 0.01], patternAmt: [0, 1, 0.01], veinCount: [6, 13, 1], ribs: [5, 11, 1],
  flowers: [0, 1, 0.01], petals: [5, 8, 1], petalLen: [0.3, 0.46, 0.01], petalWidth: [0.28, 0.46, 0.01], petalRuffle: [0.02, 0.09, 0.001],
  petalOpen: [0.4, 0.95, 0.01], spotAmt: [0, 0.7, 0.01], glow: [0.5, 1.6, 0.01],
};

export function genome(seed) {
  const r = mulberry32(seed * 2654435761 + 9973);
  const g = {};
  for (const [k, [a, b, s]] of Object.entries(spec)) g[k] = s >= 1 ? Math.min(b, Math.floor(a + r() * (b - a + 1))) : a + r() * (b - a);
  g.habit = Math.floor(r() * HABITS[g.plan].length);
  if (r() < 0.72) g.rare = 0;
  if (r() < 0.3) g.spotAmt = 0;
  return g;
}

// one-line species label shown by the bench
export function describe(g) {
  const plan = Math.round(g.plan), h = HABITS[plan][Math.min(Math.round(g.habit), HABITS[plan].length - 1)];
  const rare = ['', ' · glowing veins', ' · glowing fruit', ' · flushed tips'][Math.round(g.rare)];
  return `${PLANS[plan]} · ${h}` + (plan === 3 ? '' : ` · ${LEAF_TYPES[Math.round(g.leafType)]} leaf · ${PATTERNS[Math.round(g.pattern)]}`) + ` · ${FORMS[Math.round(g.flowerForm)]} flower${rare}`;
}

const UP = new THREE.Vector3(0, 1, 0);
const sstep = THREE.MathUtils.smoothstep;

// age: 0 = just planted, 1 = mature and in bloom. A young plant is an earlier state of the same mature plant.
// life: which individual of this species. Same seed + different life = same species, different plant.
// vary: how strongly individuals differ (0 = every life identical, 1 = default).
export function build(g, seed, age = 1, life = 0, vary = 1) {
  // Three random streams. Species-level choices come from the seed alone. Everything about the
  // individual (angles, counts, sizes, which leaf is a bit crooked) comes from seed + life.
  // As before, every draw happens at every age, so an individual never changes shape as it grows.
  const VAR = Math.max(0, vary), clamp = THREE.MathUtils.clamp;
  const sr = mulberry32(seed * 7919 + 13);
  const rnd = mulberry32((seed * 7919 + 13 + life * 104729) >>> 0);
  const lr = mulberry32((seed * 40503 + life * 2654435 + 17) >>> 0);
  const path = (o, d, len, r, opts = {}) => basePath(o, d, len, r, { ...opts, wob: (opts.wob ?? 0.35) * (1 + 0.5 * VAR) });
  // The individual's genes: the species' genes nudged within limits. Counts of stems, leaves and
  // flowers follow from these, so they differ between lives but stay inside the species' range.
  g = { ...g };
  if (VAR > 0) {
    const J = { size: [0.07, 0.8, 1.2], count: [0.22, 0, 1], spread: [0.2, 0, 1], arch: [0.2, 0, 1], height: [0.2, 0, 1], trunk: [0.25, 0, 1],
      leafW: [0.2, 0, 1], leafFold: [0.25, 0, 1], leafRuffle: [0.25, 0, 1], leafDroop: [0.2, 0, 1], patternAmt: [0.25, 0, 1], flowers: [0.25, 0, 1],
      petalLen: [0.035, 0.28, 0.5], petalWidth: [0.035, 0.24, 0.5], petalRuffle: [0.015, 0.01, 0.1], petalOpen: [0.12, 0.4, 0.98], glow: [0.25, 0.4, 1.8], hue: [0.02, -0.1, 0.1] };
    for (const [k, [amp, lo, hi]] of Object.entries(J)) g[k] = clamp(g[k] + (lr() * 2 - 1) * amp * VAR, lo, hi);
    if (g.spotAmt > 0) g.spotAmt = clamp(g.spotAmt + (lr() * 2 - 1) * 0.15 * VAR, 0.05, 0.8); else lr();
    g.petals = clamp(Math.round(g.petals + (lr() * 2 - 1) * 1.2 * VAR), 4, 9);
    g.veinCount = clamp(Math.round(g.veinCount + (lr() * 2 - 1) * 1.5 * VAR), 5, 14);
  }
  // a handful of slightly different shapes for leaves and petals, picked per organ, so they are not clones
  const variants = (shape, mat, n, amp) => {
    const list = [];
    for (let i = 0; i < n; i++) {
      const j = (k) => (lr() * 2 - 1) * k * VAR * amp;
      list.push(new Inst(bladeGeometry({ ...shape, W: shape.W * (1 + j(0.09)), a: shape.a * (1 + j(0.07)), droop: (shape.droop ?? 0.6) + j(0.28), lift: (shape.lift ?? 0.2) + j(0.1),
        fold: Math.max(0, (shape.fold ?? 0.3) + j(0.12)), ruffle: Math.max(0, (shape.ruffle || 0) * (1 + j(0.45)) + Math.abs(j(0.006))), twist: (shape.twist || 0) + j(0.3) }), mat));
    }
    return { add: (m, s, t) => list[Math.min(n - 1, Math.floor(s * n))].add(m, s, t), build: () => list.map((x) => x.build()).filter(Boolean) };
  };
  const group = new THREE.Group();
  const plan = Math.round(g.plan), habit = Math.min(Math.round(g.habit), HABITS[plan].length - 1), S = g.size;
  const lp = hueShift(PALETTES[Math.round(g.leafPal)], g.hue), fp = hueShift(PALETTES[Math.round(g.flowerPal)], -g.hue);
  const rare = Math.round(g.rare), pattern = Math.round(g.pattern), form = Math.round(g.flowerForm), inflo = Math.round(g.inflo);
  const M = new THREE.Matrix4(), tint = new THREE.Color(), young = new THREE.Color(lp.young), white = new THREE.Color(1, 1, 1);
  const mesh = (geom, mat) => { const m = new THREE.Mesh(geom, mat); m.castShadow = m.receiveShadow = true; group.add(m); return m; };
  // ---- growth clock ----
  // Vegetative growth runs to about 0.75, leaves finish expanding by 0.95, flowers bud from 0.76 and open by 1.
  // Rule: every random number is drawn at every age, and unborn organs are only scaled to nothing,
  // so the plant never changes shape between ages.
  const A = Math.min(1, Math.max(0, age)), mature = A >= 0.999;
  const ss = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
  const born = (b, d = 0.2) => (mature ? 1 : ss((A - b) / d)); // 0 before b, 1 after b + d
  const sprout = mature ? 1 : 0.3 + 0.7 * ss(A / 0.4);
  // A stem born at b that lengthens for d: returns the grown part of the path (same point count),
  // tagged with .f (fraction grown), .th (thickness factor) and its timing.
  function grow(pts, b, d) {
    const f = mature ? 1 : Math.min(1, Math.max(0, (A - b) / d)), n = pts.length - 1, fc = Math.max(f, 0.03);
    const out = fc >= 0.999 ? pts.slice() : pts.map((_, i) => { const x = (i / n) * fc * n, i0 = Math.floor(x); return pts[i0].clone().lerp(pts[Math.min(n, i0 + 1)], x - i0); });
    out.f = f; out.b = b; out.d = d;
    out.th = mature ? 1 : A < b ? 0 : 0.4 + 0.6 * ss((A - b) / Math.max(0.3, 0.95 - b));
    return out;
  }
  // index of the point at fraction t of the full-grown stem (the tip, if the stem has not reached t yet)
  const idxAt = (pts, t) => Math.round(Math.min(1, t / Math.max(pts.f ?? 1, 0.03)) * (pts.length - 1));
  const tube = (pts, r0, r1, mat, radial = 8) => { const th = pts.th ?? 1; if (th > 0) mesh(tubeGeometry(pts, taper(pts, r0 * th, r1 * th), { radial }), mat); };

  // ---- leaf type -> blade shape ----
  let lt = Math.round(g.leafType);
  if ((plan === 0 || plan === 2) && lt === 5) lt = 1; // no compound leaves on rosettes or fronds
  const w = 0.8 + 0.4 * g.leafW;
  const T = [
    { W: 0.32 * w, a: 0.62, b: 0.9 },
    { W: 0.14 * w, a: 0.7, b: 1.0, len: 1.25 },
    { W: 0.46 * w, a: 0.95, b: 0.42, len: 0.8, petiole: 0.22 },
    { W: 0.42 * w, a: 0.42, b: 0.62, cordate: 0.55, petiole: 0.2, len: 0.9 },
    { W: 0.36 * w, a: 0.7, b: 0.7, lobes: 3, lobeDepth: 0.5 },
    { W: 0.14 * w, a: 0.75, b: 1.0, len: 0.8, compound: 5 + 2 * Math.round(g.leafW) },
    { W: 0.05 * w, a: 0.8, b: 0.5, len: 1.5, fold: 0.6 },
    { W: 0.3 * w, a: 0.6, b: 0.85, teeth: 0.22, teethN: 11, nu: 66 },
  ][lt];
  const compound = T.compound || 0, lenMul = T.len || 1;
  let shape = { fold: 0.1 + 0.45 * g.leafFold, ruffle: g.leafRuffle * 0.05, ruffleFreq: 3.5, lift: 0.25, droop: 0.2 + 0.8 * g.leafDroop, petiole: 0.13, nu: 30, nv: 8, ...T };
  let strap = lt === 6;
  if (compound) Object.assign(shape, { nu: 16, nv: 6 }); // many leaflets: keep each one light
  if (plan === 0) Object.assign(shape, { petiole: 0, lift: 0.3, nv: 10, droop: habit === 2 ? -0.55 : habit === 1 ? 0.9 : lerp(-0.25, 0.75, g.arch) }, habit === 2 ? { W: Math.min(0.5, shape.W * 1.4), b: 0.5 } : {});
  if (plan === 2) shape = habit === 1
    ? { W: 0.09 + 0.05 * g.leafW, a: 0.7, b: 1.0, fold: 0.5, lift: 0.05, droop: 0.3 + 0.5 * g.leafDroop, nu: 20, nv: 6 }
    : { ...shape, W: Math.min(shape.W, 0.3) * 0.75 + 0.05, petiole: 0, lift: 0.1, droop: 0.1 + 0.5 * g.leafDroop, nu: T.teeth ? 40 : 16, nv: 6 };
  if (plan === 4) {
    strap = lt === 1 || lt === 5 || lt === 6;
    shape = strap
      ? { W: 0.045 + 0.06 * g.leafW, a: 0.75, b: 0.5, fold: 0.5, lift: lerp(1.25, 0.8, g.spread), droop: lerp(1.2, 2.3, g.arch), ruffle: g.leafRuffle * 0.02, ruffleFreq: 5, nu: 44, nv: 6 }
      : { ...shape, petiole: 0.32, lift: 1.0, droop: 1.0 + g.arch * 0.6, nu: Math.max(36, shape.nu) };
  }

  // ---- surface pattern -> material ----
  const amt = g.patternAmt, accent = sr() < 0.5 ? lp.leafVar : fp.petalTip; // species-level, so it must not change with life
  const pat = [
    {},
    { vari: 0.3 + 0.45 * amt, varCol: accent },
    { edge: accent, edgeAmt: 1, edgeW: 0.22 + 0.2 * amt },
    { stripe: 0.55 + 0.45 * amt, varCol: accent },
    { spot: 0.45 + 0.45 * amt, spotCol: accent, spotScale: 6 + 4 * amt, spotZone: [2, 3] },
    { centre: 0.3 + 0.4 * amt, centreCol: accent },
    { vein: 0.95, veinNet: 0.9, veinCol: accent },
  ][pattern];
  const leafMat = organMaterial({
    base: lp.leafBase, tip: rare === 3 ? fp.petalTip : lp.leafTip, gradPow: rare === 3 ? 1.7 : 0.8, back: lp.leafBack, backAmt: 0.45,
    edge: lp.leafEdge, edgeAmt: 0.55, edgeW: 0.1, veinCol: rare === 1 ? fp.glow : lp.vein, vein: rare === 1 ? 0.8 : strap ? 0.3 : 0.5,
    veinN: strap ? 5 : g.veinCount, veinAng: strap ? 0.05 : 0.7, veinNet: strap || plan === 2 ? 0 : 0.3, netScale: [20, 20 * shape.W],
    trans: plan === 0 ? 0.45 : 0.9, transCol: lp.leafTrans, glow: fp.glow, glowVein: rare === 1 ? 1.6 : 0,
    wind: plan === 0 ? 0.008 : 0.03, roughness: 0.48, clearcoat: plan === 0 ? 0.35 : 0.15, ...pat,
  });
  const petalMat = organMaterial({
    base: fp.petalBase, tip: fp.petalTip, gradPow: 0.75, back: fp.petalTip, backAmt: 0.35,
    edge: fp.petalEdge, edgeAmt: 0.4, edgeW: 0.18, veinCol: fp.petalVein, vein: 0.3, veinN: 13, veinAng: 1.7,
    spotCol: fp.spot, spot: g.spotAmt, spotScale: 9, spotZone: [0.3, 0.75],
    trans: 0.45, transCol: fp.petalTip, glow: fp.glow, glowBase: g.glow,
    wind: 0.02, roughness: 0.6, sheen: 0.5, sheenColor: fp.petalEdge, sheenRoughness: 0.4, bump: 0.12,
  });
  const stemMat = organMaterial({ base: lp.stemBase, tip: lp.stemTip, gradPow: 0.6, mirror: 1, spotCol: lp.bodyVar, spot: 0.25, spotScale: 30, roughness: 0.5, clearcoat: 0.2, veinN: 0 });
  const bodyMat = organMaterial({ base: lp.bodyBase, tip: lp.bodyTip, gradPow: plan === 5 ? 0.6 : 1.3, mirror: 1, veinN: 0,
    vari: 0.5, varCol: lp.bodyVar, varScale: 2.2, spotCol: lp.bodyVar, spot: 0.35, spotScale: 16, roughness: 0.8, bump: 2.5 });
  const pearlMat = organMaterial({ base: lp.leafBase, tip: lp.leafTip, veinN: 0, trans: 0.5, transCol: lp.leafTrans, roughness: 0.35, clearcoat: 0.6, bump: 0 });
  const antherMat = new THREE.MeshStandardMaterial({ color: fp.anther, emissive: fp.glow, emissiveIntensity: 0.5 + g.glow * 0.6, roughness: 0.5 });
  const berryMat = new THREE.MeshStandardMaterial({ color: fp.petalBase, emissive: fp.glow, emissiveIntensity: 1.6, roughness: 0.35 });

  // ---- organs ----
  const leaves = plan === 3 ? null : variants(shape, leafMat, 3, plan === 2 ? 0.6 : 1);
  const P = Math.round(g.petals), pw = g.petalWidth, pr = g.petalRuffle;
  const F = [
    { shape: { W: pw, a: 1.45, b: 0.75, fold: 0.35, ruffle: pr, ruffleFreq: 4.5, ruffleTip: 0.9, lift: 0.35, droop: 0.95, nu: 30, nv: 12 }, whorls: 2, n: P, e0: 0.22, step: 0.34, shrink: 0.8, stamens: 1 },
    { shape: { W: pw * 1.3, a: 1.2, b: 0.6, fold: 0.55, ruffle: pr * 0.6, ruffleFreq: 4, ruffleTip: 1, lift: 0.1, droop: 1.55, nu: 30, nv: 10 }, whorls: 1, n: Math.min(6, P), e0: 1.08, stamens: 0.75, bell: true },
    { shape: { W: 0.13, a: 1.2, b: 0.6, fold: 0.4, lift: 0.05, droop: 0.35, nu: 14, nv: 4 }, whorls: 1, n: P * 2 + 5, e0: 0.12, disc: true },
    { shape: { W: 0.1, a: 1.0, b: 0.9, fold: 0.5, ruffle: pr * 1.2, ruffleFreq: 6, lift: 0.5, droop: 2.0, nu: 30, nv: 6 }, whorls: 1, n: P, e0: 0.3, stamens: 1.4, len: 1.3 },
    { shape: { W: pw * 1.15, a: 1.3, b: 0.6, fold: 0.45, ruffle: pr * 0.7, ruffleFreq: 4, ruffleTip: 0.9, lift: 0.45, droop: 0.6, nu: 24, nv: 10 }, whorls: 4, n: P, e0: 0.3, step: 0.27, shrink: 0.82 },
  ][form];
  // species with many small flowers get lighter petals; a large solitary bloom keeps full detail
  const solitary = (plan === 4 && habit === 2) || (plan === 0 && inflo === 2 && habit !== 3);
  if (!solitary) Object.assign(F.shape, { nu: Math.round(F.shape.nu * 0.55), nv: Math.max(4, Math.round(F.shape.nv * 0.6)) });
  // Opening petals unfurl: their curvature moves from the bud shape to the open shape as bloom advances,
  // so a flower never swaps from one petal shape to another in a single frame.
  const kUnfurl = born(0.87, 0.11);
  const petals = variants({ ...F.shape, lift: lerp(0.1, F.shape.lift, kUnfurl), droop: lerp(-0.55, F.shape.droop, kUnfurl), ruffle: (F.shape.ruffle || 0) * kUnfurl }, petalMat, 3, 0.8 * kUnfurl);
  const budPetals = new Inst(bladeGeometry({ ...F.shape, ruffle: 0, lift: 0.1, droop: -0.55, nu: 14, nv: 6 }), petalMat);
  const sepals = new Inst(bladeGeometry({ W: 0.2, a: 0.7, b: 1.1, fold: 0.5, lift: 0.1, droop: 0.4, nu: 12, nv: 6 }), leafMat);
  const filaments = new Inst(tubeGeometry(Array.from({ length: 8 }, (_, i) => V(0, i / 7, 0.3 * (i / 7) ** 2)), Array.from({ length: 8 }, (_, i) => 0.014 - 0.006 * i / 7), { radial: 5 }),
    new THREE.MeshStandardMaterial({ color: fp.petalEdge, roughness: 0.6 }));
  const beads = new Inst(new THREE.SphereGeometry(1, 10, 8), antherMat);
  const berries = new Inst(new THREE.SphereGeometry(1, 12, 10), berryMat);
  const pearls = new Inst(new THREE.SphereGeometry(1, 14, 10), pearlMat);
  const stalks = new Inst(tubeGeometry([V(0, 0, 0), V(0, 0, 0.34), V(0, 0, 0.67), V(0, 0, 1)], [0.011, 0.01, 0.009, 0.008], { radial: 5 }), stemMat);
  const cone = new THREE.ConeGeometry(0.06, 1, 4); cone.translate(0, 0.5, 0); cone.rotateX(Math.PI / 2);
  const spines = new Inst(cone, new THREE.MeshStandardMaterial({ color: new THREE.Color(lp.bodyVar).lerp(white, 0.5), roughness: 0.6 }));

  function blade(Pt, dir, sz, age, up) {
    // every leaf is its own: size, width, colour, direction and roll all vary a little, and now and then one is missing
    const lv = plan === 2 ? 0.5 * VAR : VAR;
    tint.copy(white).lerp(young, Math.min(1, 0.75 * Math.pow(age, 3) + 0.25 * lv * rnd() * rnd())).multiplyScalar(0.88 + rnd() * 0.24);
    const sj = 1 + (rnd() - 0.5) * (0.16 + 0.3 * lv), wj = 0.92 + rnd() * 0.16 + (rnd() - 0.5) * 0.2 * lv;
    const d2 = dir.clone().add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.22 * lv)).normalize();
    const up2 = up.clone().applyAxisAngle(d2, (rnd() - 0.5) * 0.7 * lv);
    if (rnd() < 0.035 * lv) sz = 0;
    sz = Math.max(sz, 1e-4);
    leaves.add(organMatrix(Pt, d2, up2, [sz * wj * sj, sz * sj, sz * sj], M), rnd(), tint);
  }
  // a fan of blades sharing one base: palmate leaves and palm fronds
  function fan(Pt, dir, up, n, span, sz, age = 0) {
    const side = new THREE.Vector3().crossVectors(up, dir).normalize(), nrm = new THREE.Vector3().crossVectors(dir, side).normalize();
    for (let k = 0; k < n; k++) {
      const a = (k / (n - 1) - 0.5) * span, d = dir.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)).addScaledVector(nrm, 0.12);
      blade(Pt, d.normalize(), sz * (1 - 0.3 * Math.abs(a) / (span / 2)), age, nrm);
    }
  }
  function leafAt(Pt, dir, sz, age = 0, up = UP) {
    sz *= lenMul;
    if (!compound) return blade(Pt, dir, sz, age, up);
    const st = sz * 0.5;
    stalks.add(organMatrix(Pt, dir, up, [Math.min(1, sz * 4), Math.min(1, sz * 4), Math.max(st, 1e-4)], M), rnd());
    fan(Pt.clone().addScaledVector(dir, st), dir, up, compound, 2.3, sz * 0.8, age);
  }
  // Leaves along a stem. On a growing stem a leaf appears when the tip passes it, then expands.
  function leavesAlong(pts, { count, t0 = 0.16, t1 = 0.96, size, mode = 'alt', terminal = true, out = 0.82, profile = (t) => 0.5 + 0.5 * Math.sin(Math.PI * (0.12 + 0.76 * t)) }) {
    const last = pts.length - 1, growing = pts.f !== undefined;
    for (let j = 0; j < count; j++) {
      const t = lerp(t0, t1, count > 1 ? Math.pow(j / (count - 1), 0.9) : 0.5), idx = idxAt(pts, t), Pt = pts[idx], Tn = tangentAt(pts, idx), Sv = sideOf(Tn);
      const k = growing ? born(pts.b + t * pts.d) : 1;
      for (const sg of mode === 'opp' ? [1, -1] : [j % 2 ? 1 : -1]) {
        let d;
        if (mode === 'spiral') { const psi = j * 2.39996; d = Sv.clone().multiplyScalar(Math.cos(psi)).addScaledVector(new THREE.Vector3().crossVectors(Sv, Tn), Math.sin(psi)).multiplyScalar(out).addScaledVector(Tn, 0.55); }
        else d = Sv.clone().multiplyScalar(sg * out).addScaledVector(Tn, 0.55);
        d.y += 0.16 + (1 - k) * 0.5; leafAt(Pt, d.normalize(), size * profile(t) * k, Math.max(t, 1 - k));
      }
    }
    if (terminal) { const k = growing ? Math.max(pts.th > 0 ? 0.3 : 0, born(pts.b + pts.d)) : 1; leafAt(pts[last], tangentAt(pts, last), size * profile(1) * k, 1); }
  }

  const Y = V(0, 1, 0), qf = new THREE.Quaternion(), qs = new THREE.Quaternion(), Mf = new THREE.Matrix4(), Ml = new THREE.Matrix4(), v = new THREE.Vector3();
  // Flowers come last: a small bud appears, swells, then opens. Each flower is offset a little so they don't open in unison.
  let flowerNo = 0;
  function flower(Pt, axis, s, open) {
    // The offset must not depend on the flower's position: stalks are still moving when buds appear,
    // and a position-based offset re-rolled every frame, making buds flicker in size and openness.
    const h = (Math.abs(Math.sin(++flowerNo * 12.9898) * 43758.5) % 1) * 0.06;
    const kb = born(0.76 + h, 0.1), ko = born(0.84 + h, 0.1);
    const finalBud = open < 0.2; // a flower that stays a bud at maturity
    // every flower is its own: size, openness, tilt, petal count and tint differ a little
    const f1 = rnd(), f2 = rnd(), f3 = rnd(), f4 = rnd(), f5 = rnd(), f6 = rnd(), f7 = rnd();
    s *= 1 + (f1 - 0.5) * 0.4 * VAR;
    if (!finalBud) open = clamp(open + (f2 - 0.5) * 0.3 * VAR, 0.25, 1);
    axis = axis.clone().normalize().add(V(f5 - 0.5, 0, f6 - 0.5).multiplyScalar(0.35 * VAR));
    const nP = Math.max(3, F.n + (f3 < 0.3 * VAR ? (f4 < 0.5 ? -1 : 1) : 0));
    const fr = 1 + (f7 - 0.5) * 0.22 * VAR, fb = 1 + (f1 - 0.5) * 0.22 * VAR;
    s *= Math.max(1e-4, kb * lerp(0.5, 1, ko)); open = lerp(Math.min(open, 0.03), open, ko);
    qf.setFromUnitVectors(Y, axis.clone().normalize()).multiply(qs.setFromAxisAngle(Y, rnd() * 6.283));
    Mf.compose(Pt, qf, V(s, s, s));
    const bud = finalBud, target = bud ? budPetals : petals; // only permanent buds use the bud shape
    const e0 = lerp(F.bell ? 1.42 : 1.38, F.e0, open);
    for (let wh = 0; wh < F.whorls; wh++) for (let i = 0; i < nP; i++) {
      const a = (i + wh * 0.5) / nP * 6.283 + (rnd() - 0.5) * (0.08 + 0.22 * VAR);
      const elev = Math.min(1.5, e0 + wh * (F.step || 0) + (rnd() - 0.5) * (0.08 + 0.16 * VAR)), len = g.petalLen * (F.len || 1) * Math.pow(F.shrink || 1, wh) * (1 + (rnd() - 0.5) * (0.1 + 0.22 * VAR));
      const roll = (rnd() - 0.5) * 0.5 * VAR, pwj = 1 + (rnd() - 0.5) * 0.24 * VAR; // each petal rolls and widens a little differently
      Ml.makeRotationY(a).multiply(M.makeTranslation(0, wh * 0.012, F.disc ? 0.05 : 0.03)).multiply(M.makeRotationX(-elev)).multiply(M.makeRotationZ(roll)).multiply(M.makeScale(len * pwj, len, len));
      // draw the same random numbers whether the flower is currently a bud or open, or every flower
      // after this one changes shape the moment it opens
      const tv = finalBud ? 1 : 0.95 + rnd() * 0.1;
      tint.setScalar(bud ? 0.8 : lerp(0.8, (wh ? 1.06 : 0.97) * tv, ko));
      tint.r *= fr; tint.b *= fb;
      target.add(M.multiplyMatrices(Mf, Ml), rnd(), tint);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i + 0.25) / 5 * 6.283, elev = bud || F.bell ? 1.15 : lerp(1.15, -0.15, ko), len = g.petalLen * (bud ? 0.75 : lerp(0.75, 0.5, ko));
      Ml.makeRotationY(a).multiply(M.makeTranslation(0, -0.01, 0.02)).multiply(M.makeRotationX(-elev)).multiply(M.makeScale(len, len, len));
      sepals.add(M.multiplyMatrices(Mf, Ml), rnd());
    }
    // stamens and disc: always consume the same random numbers, only shown once the flower is open
    const rot = Mf.clone().setPosition(0, 0, 0), show = finalBud ? 1e-4 : Math.max(1e-4, ss((ko - 0.3) / 0.6)); // stamens extend as the flower opens
    if (F.disc) { v.set(0, 0.012, 0).applyMatrix4(Mf); beads.add(Ml.makeTranslation(v.x, v.y, v.z).multiply(rot).multiply(M.makeScale(0.075 * show, 0.04 * show, 0.075 * show)), rnd()); return; }
    if (!F.stamens) return;
    const ns = 8 + Math.floor(rnd() * 6), len = g.petalLen * 0.6 * F.stamens * show, thin = F.bell ? 0.5 : 1;
    for (let i = 0; i < ns; i++) {
      const a = i / ns * 6.283 + rnd() * 0.3, l = len * (0.85 + rnd() * 0.3);
      Ml.makeRotationY(a).multiply(M.makeScale(l * thin, l, l * thin));
      M.multiplyMatrices(Mf, Ml); filaments.add(M, rnd());
      v.set(0, 1, 0.3).applyMatrix4(M);
      beads.add(Ml.makeTranslation(v.x, v.y, v.z).multiply(rot).multiply(new THREE.Matrix4().makeScale(0.017 * show, 0.03 * show, 0.017 * show)), rnd());
    }
  }
  const pedicel = (pp) => grow(pp, 0.72, 0.1); // flower stalks appear just before the buds
  function tipFlower(Pt, Tn, scale, open, stalk) {
    const pp = pedicel(path(Pt, Tn.clone().add(V(0, 0.7, 0)), stalk, rnd, { up: 1.2, wob: 0.1, n: 4, res: 8 }));
    tube(pp, 0.009, 0.007, stemMat, 5);
    flower(pp[8], tangentAt(pp, 8), scale, open);
  }
  function raceme(pts, t0, count, scale) {
    for (let j = 0; j < count; j++) {
      const t = lerp(t0, 0.99, j / Math.max(1, count - 1)), idx = idxAt(pts, t), Pt = pts[idx], Tn = tangentAt(pts, idx);
      const d = sideOf(Tn).applyAxisAngle(Tn, j * 2.39996 + rnd()).multiplyScalar(0.85).addScaledVector(Tn, 0.5);
      const pp = pedicel(path(Pt, d, (0.1 + rnd() * 0.06) * S, rnd, { up: 1.5, wob: 0.1, n: 5, res: 8 }));
      tube(pp, 0.009, 0.007, stemMat, 5);
      flower(pp[8], tangentAt(pp, 8), scale * (1 - 0.3 * t), t > 0.8 && count > 2 ? 0.03 : g.petalOpen);
    }
  }
  function umbelAt(tip, m, L, scale) {
    for (let j = 0; j < m; j++) {
      const y = 1 - (j + 0.5) / m * 1.45, r = Math.sqrt(Math.max(0, 1 - y * y)), ph = j * 2.39996, d = V(r * Math.cos(ph), y, r * Math.sin(ph));
      const pp = pedicel(path(tip, d, L * (0.85 + rnd() * 0.3), rnd, { wob: 0.1, n: 4, res: 6 }));
      tube(pp, 0.007, 0.006, stemMat, 4);
      flower(pp[6], d, scale, j % 6 === 5 ? 0.03 : g.petalOpen);
    }
  }
  // the species' flower arrangement on top of a stalk
  function bloomOn(pts, k = 1) {
    const last = pts.length - 1;
    if (inflo === 0) raceme(pts, 0.5, Math.round(lerp(3, 9, g.flowers)), 0.55 * k);
    else if (inflo === 1) umbelAt(pts[last], Math.round(lerp(6, 14, g.flowers)), lerp(0.16, 0.26, g.spread) * S, 0.34 * k);
    else flower(pts[last], tangentAt(pts, last).add(V(0, 0.25, 0)), 0.95 * k, g.petalOpen);
  }
  const fruit = () => Math.max(1e-4, born(0.84, 0.16)); // fruit and spores ripen at the end
  function berryCluster(Pt) { // rare trait: glowing fruit
    const kf = fruit();
    for (let i = 0; i < 3; i++) { const s = (0.022 + rnd() * 0.014) * S * kf; berries.add(M.makeTranslation(Pt.x + (rnd() - 0.5) * 0.05, Pt.y - 0.03 - rnd() * 0.04, Pt.z + (rnd() - 0.5) * 0.05).multiply(Ml.makeScale(s, s, s)), rnd()); }
  }
  function crozier(o, az, h) { // unfurling fern shoot
    const r0 = (0.07 + rnd() * 0.05) * sprout, cp = [], lean = 0.12 + rnd() * 0.1;
    for (let i = 0; i <= 10; i++) cp.push([lean * (i / 10) ** 2 * h, h * i / 10]);
    for (let i = 1; i <= 26; i++) { const u = i / 26, th = u * 2.3 * Math.PI, r = r0 * (1 - 0.82 * u); cp.push([lean * h + r0 - r * Math.cos(th), h + r * Math.sin(th)]); }
    tube(cp.map(([x, y]) => V(o.x + Math.cos(az) * x, o.y + y, o.z + Math.sin(az) * x)), 0.02 * sprout, 0.012 * sprout, stemMat, 7);
  }
  // ribbed spiny body along a path; flowers near the top
  function column(pts, rad, ribs, per, ribAmp, nf, fscale) {
    const np = pts.length, ring = ribs * per + 1, th = Math.max(pts.th ?? 1, 1e-3);
    const geom = tubeGeometry(pts, rad.map((r) => r * th), { radial: ribs * per, ribs, ribAmp });
    mesh(geom, bodyMat);
    const pos = geom.attributes.position, nor = geom.attributes.normal, Pt = V(0, 0, 0), Nn = V(0, 0, 0);
    const vtx = (i, k) => { const vi = i * ring + k * per; Pt.fromBufferAttribute(pos, vi); Nn.fromBufferAttribute(nor, vi); };
    for (let i = 3; i < np - 2; i += 2) for (let k = 0; k < ribs; k++) {
      vtx(i, k);
      for (let sp = 0; sp < 3; sp++) spines.add(organMatrix(Pt, Nn.clone().add(V(rnd() - 0.5, rnd() - 0.3, rnd() - 0.5).multiplyScalar(0.9)).normalize(), UP, (0.05 + rnd() * 0.04) * (0.7 + g.leafDroop * 0.6) * th, M), rnd());
    }
    const k0 = Math.floor(rnd() * ribs);
    for (let j = 0; j < nf; j++) { vtx(np - 4, (k0 + j * Math.max(1, Math.round(ribs / Math.max(3, nf)))) % ribs); flower(Pt.clone(), Nn.clone().multiplyScalar(0.6).add(V(0, 0.7, 0)), fscale, j === 2 ? 0.03 : g.petalOpen); }
  }
  const domeRad = (np, R, d0 = 0.84) => Array.from({ length: np }, (_, i) => { const t = i / (np - 1); return R * (0.8 + 0.2 * sstep(t, 0, 0.3)) * (t > d0 ? Math.sqrt(Math.max(0.03, 1 - ((t - d0) / (1 - d0)) ** 2)) : 1); });

  // ---- body plans x habits ----
  const plans = [
    function rosette() {
      // outer leaves are the oldest; each new leaf starts upright in the centre and opens outward
      const ring = (c, n, R, eIn, eOut, a0, flat, kTier = 1) => {
        for (let i = 0; i < n; i++) {
          const f = n > 1 ? i / (n - 1) : 1, k = flat ? kTier : born((1 - f) * 0.55, 0.3);
          const a = a0 + (flat ? i * 6.283 / n : i * 2.39996), e = Math.min(1.45, (flat ? eOut + (rnd() - 0.5) * 0.12 : lerp(eIn, eOut, Math.pow(f, 0.7))) + (1 - k) * 0.6);
          const d = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), up = V(-Math.cos(a) * Math.sin(e), Math.cos(e), -Math.sin(a) * Math.sin(e));
          const rr = flat ? 0.02 : 0.02 + 0.05 * f;
          leafAt(V(c.x + Math.cos(a) * rr, c.y + (flat ? 0 : (1 - f) * 0.07), c.z + Math.sin(a) * rr), d, R * (flat ? 0.9 + rnd() * 0.2 : lerp(0.3, 1, Math.pow(f, 0.6))) * k, flat ? Math.max(0.2, 1 - k) : Math.max(1 - f, 1 - k), up);
        }
      };
      if (habit === 3) { // tiers of whorled leaves up a stem
        const pts = grow(path(V(0, 0, 0), azDir(rnd() * 6.283, 0.04 + rnd() * 0.1), lerp(0.6, 1.15, g.height) * S, rnd, { grav: 0.05, wob: 0.3, res: 30 }), 0, 0.6);
        tube(pts, 0.034, 0.02, stemMat);
        for (let k = 0; k < 3; k++) ring(pts[idxAt(pts, (k + 1) / 3)], 5 + Math.round(g.count * 3), lerp(0.42, 0.62, g.spread) * S * (1 - 0.16 * k), 0, 0.12 + 0.3 * (1 - g.spread), k * 0.7 + rnd(), true, born(0.6 * (k + 1) / 3 - 0.08, 0.28));
        if (g.flowers > 0.22) tipFlower(pts[30], tangentAt(pts, 30), 0.8, g.petalOpen, 0.16 * S);
        return;
      }
      const n = Math.round([lerp(14, 30, g.count), lerp(11, 20, g.count), lerp(26, 42, g.count)][habit]);
      const R = [lerp(0.78, 1.2, g.spread), lerp(1.0, 1.45, g.spread), lerp(0.42, 0.6, g.spread)][habit] * S;
      ring(V(0, 0.03, 0), n, R, 1.3, [0.22 + (1 - g.spread) * 0.35, 0.8 + 0.3 * (1 - g.spread), 0.32][habit], rnd() * 6, false);
      if (g.flowers > (habit === 2 ? 0.5 : 0.22)) {
        const pts = grow(path(V(0, 0.05, 0), azDir(rnd() * 6.283, 0.08 + rnd() * 0.15), lerp(1.0, 1.75, g.height) * S * (habit === 2 ? 0.6 : 1), rnd, { grav: 0.1 }), 0.5, 0.26);
        tube(pts, 0.026, 0.01, stemMat);
        bloomOn(pts);
      }
    },
    function trailing() {
      const az0 = rnd() * 6.283;
      if (habit === 2) { // climber twining up a stake
        const H = lerp(1.5, 2.25, g.height) * S, lsz = lerp(0.24, 0.36, g.spread) * S;
        tube([V(0, -0.05, 0), V(0, H * 0.5, 0), V(0, H, 0)], 0.016, 0.012, bodyMat, 6);
        for (let s = 0, m = 2 + Math.round(g.count * 1.6); s < m; s++) {
          const turns = 2.5 + rnd() * 2, a0 = az0 + s * 6.283 / m, top = H * (0.75 + rnd() * 0.25), full = [];
          for (let i = 0; i <= 64; i++) { const t = i / 64, a = a0 + t * turns * 6.283, r = 0.05 + 0.03 * Math.sin(t * 9 + s); full.push(V(Math.cos(a) * r, t * top, Math.sin(a) * r)); }
          const pts = grow(full, 0.02 + 0.05 * s, 0.55);
          tube(pts, 0.016, 0.006, stemMat, 6);
          leavesAlong(pts, { count: Math.round(lerp(9, 18, g.count)), t0: 0.1, size: lsz, mode: 'alt', out: 1.1, profile: (t) => 1 - 0.35 * t });
          if (g.flowers > 0.3) for (let j = 12; j < 60; j += 16) { const i = idxAt(pts, j / 64), Tn = tangentAt(pts, i), o = V(pts[i].x, 0, pts[i].z).normalize(); tipFlower(pts[i], o.add(Tn.multiplyScalar(0.3)), 0.42, g.petalOpen, 0.12 * S); }
          if (rare === 2) for (let j = 6; j < 60; j += 9) berryCluster(pts[idxAt(pts, j / 64)]);
        }
        return;
      }
      const pearl = habit === 1, n = Math.round(lerp(6, 11, g.count)) + (pearl ? 2 : 0), lsz = lerp(0.3, 0.42, g.spread) * S;
      for (let s = 0; s < n; s++) {
        const az = az0 + s * 6.283 / n + (rnd() - 0.5) * 0.5, len = lerp(1.0, 1.7, g.height) * (0.65 + rnd() * 0.5) * S * (pearl ? 1.15 : 1);
        const pts = grow(path(V(Math.cos(az) * 0.14, 0, Math.sin(az) * 0.14), azDir(az, lerp(0.5, 0.95, rnd())), len, rnd, { grav: lerp(2.6, 4.2, g.arch), collide: true, n: 22, wob: 0.5 }), 0.02 + 0.3 * (s / n), 0.45);
        tube(pts, pearl ? 0.009 : 0.02, pearl ? 0.004 : 0.007, stemMat, 6);
        const fl = rnd() < g.flowers * 0.8;
        if (pearl) {
          for (let j = 1, m = Math.round(len * lerp(13, 20, g.count)); j < m; j++) {
            const t = j / m, idx = idxAt(pts, t), sz = Math.max(1e-4, lerp(0.034, 0.058, g.spread) * S * (1 - 0.35 * t) * (0.85 + rnd() * 0.3) * born(pts.b + t * pts.d)), o = sideOf(tangentAt(pts, idx)).multiplyScalar((j % 2 ? 1 : -1) * sz * 0.8);
            pearls.add(M.makeTranslation(pts[idx].x + o.x, pts[idx].y + o.y - sz * 0.4, pts[idx].z + o.z).multiply(Ml.makeScale(sz, sz * 1.12, sz)), rnd(), tint.setScalar(0.85 + rnd() * 0.3));
          }
        } else leavesAlong(pts, { count: Math.round(len * lerp(7, 11, g.count) / (compound ? 1.8 : 1)), t0: 0.08, t1: fl ? 0.86 : 0.96, terminal: !fl, size: lsz, mode: 'alt', profile: (t) => 1 - 0.45 * t });
        if (fl) tipFlower(pts[40], tangentAt(pts, 40), pearl ? 0.36 : 0.5, g.petalOpen, 0.14 * S);
        if (rare === 2) for (let j = 8; j < 40; j += 8) berryCluster(pts[idxAt(pts, j / 40)]);
      }
      if (!pearl) for (let s = 0, m = 4 + Math.round(g.count * 3); s < m; s++) {
        const az = rnd() * 6.283, pts = grow(path(V(Math.cos(az) * 0.08, 0, Math.sin(az) * 0.08), azDir(az, 0.15 + rnd() * 0.5), (0.25 + rnd() * 0.25) * S, rnd, { grav: 0.6, n: 6, res: 12 }), 0.04 * s, 0.25);
        tube(pts, 0.016, 0.007, stemMat, 6);
        leavesAlong(pts, { count: compound ? 2 : 4, t0: 0.2, size: lsz, mode: 'alt', profile: () => 0.9 });
      }
    },
    function frond() {
      let crown = V(0, 0, 0);
      const tree = habit === 2;
      if (tree) { // tree fern: fronds from the top of a trunk
        const h = lerp(0.45, 1.0, g.height) * S, lean = V(rnd() - 0.5, 0, rnd() - 0.5).multiplyScalar(0.2), full = [];
        for (let i = 0; i <= 12; i++) { const t = i / 12; full.push(V(lean.x * t * t, -0.05 + (h + 0.05) * t, lean.z * t * t)); }
        const tp = grow(full, 0, 0.6), th = Math.max(tp.th, 1e-3);
        mesh(tubeGeometry(tp, tp.map((_, i) => lerp(0.075, 0.055, i / 12) * (0.9 + 0.3 * g.trunk) * th), { radial: 16, ribs: 8, ribAmp: 0.08 }), bodyMat);
        crown = tp[12].clone();
      }
      const n = Math.round(lerp(5, 9, g.count)) - (habit === 1 ? 1 : 0), az0 = rnd() * 6.283;
      const tiltK = [lerp(0.3, 0.95, g.spread), lerp(0.3, 0.9, g.spread), lerp(0.7, 1.25, g.spread), lerp(0.08, 0.4, g.spread)][habit];
      const gravK = [lerp(0.5, 1.25, g.arch), lerp(0.3, 0.9, g.arch), lerp(1.0, 1.8, g.arch), lerp(0.1, 0.45, g.arch)][habit];
      for (let s = 0; s < n; s++) { // the widest, longest fronds are the oldest; a frond lengthens from its base like a fern unrolling
        const f = s / Math.max(1, n - 1), az = az0 + s * 2.39996;
        const len = [lerp(1.1, 1.75, g.height), lerp(0.8, 1.35, g.height), lerp(0.9, 1.4, g.height), lerp(1.2, 1.9, g.height)][habit] * S * (0.72 + 0.36 * f);
        const pts = grow(path(V(crown.x + Math.cos(az) * 0.05, crown.y, crown.z + Math.sin(az) * 0.05), azDir(az, tiltK * (0.55 + 0.55 * f)), len, rnd, { grav: gravK }), (tree ? 0.1 : 0.02) + (1 - f) * (tree ? 0.3 : 0.42), tree ? 0.28 : 0.3);
        if (habit === 1) { // fan palm: bare stalk ending in a fan of leaflets
          tube(pts, 0.02, 0.012, stemMat, 6);
          const Tn = tangentAt(pts, 40), side = sideOf(Tn), nrm = new THREE.Vector3().crossVectors(side, Tn).normalize(); if (nrm.y < 0) nrm.negate();
          fan(pts[40], Tn, nrm, 9 + 2 * Math.round(g.count * 3), lerp(2.3, 3.0, g.spread), lerp(0.45, 0.7, g.leafDroop) * S * Math.max(pts.th > 0 ? 0.12 : 0, born(pts.b + pts.d - 0.08, 0.26)), f * 0.4);
          continue;
        }
        tube(pts, 0.022, 0.005, stemMat, 6);
        leavesAlong(pts, { count: Math.round(lerp(9, 15, g.count)), t0: 0.2, t1: 0.97, size: len * lerp(0.2, 0.3, g.leafDroop) * (habit === 3 ? 0.75 : 1), mode: 'opp', out: habit === 3 ? 0.7 : 0.95,
          profile: (t) => Math.pow(Math.sin(Math.PI * (0.08 + 0.86 * t)), 0.8) + 0.12 });
        if (rare === 2) { for (let j = 6; j < 40; j += 7) berryCluster(pts[j]); }
        else if (g.flowers > 0.45) { const kf = 0.016 * fruit(); for (let j = 2; j < 40; j += 3) { M.makeTranslation(pts[j].x, pts[j].y - 0.022, pts[j].z).multiply(Ml.makeScale(kf, kf, kf)); beads.add(M, rnd()); } }
      }
      if (habit !== 1) for (let c = 0, nc = 1 + (rnd() < 0.5 ? 1 : 0); c < nc; c++) crozier(crown, rnd() * 6.283, (0.32 + rnd() * 0.3) * S * sprout);
    },
    function columnar() {
      const az0 = rnd() * 6.283, ribs = Math.round(g.ribs), amp = lerp(0.1, 0.22, g.arch);
      const upright = (o, h, lean, np = 28) => Array.from({ length: np }, (_, i) => { const t = i / (np - 1); return V(o.x + lean.x * t * t, o.y - 0.05 + (h + 0.05) * t, o.z + lean.z * t * t); });
      if (habit === 1) { // barrel: swells as a whole
        const kk = mature ? 1 : 0.12 + 0.88 * ss(A / 0.75);
        const R = Math.min(0.36, lerp(0.26, 0.36, g.spread) * S) * kk, h = R * lerp(1.5, 2.3, g.height), pts = upright(V(0, 0, 0), h, V(0, 0, 0), 26), rb = ribs + 6;
        column(pts, pts.map((_, i) => R * Math.pow(Math.sin(Math.PI * (0.07 + 0.9 * (i / 25))), 0.7)), rb, 6, amp * 0.8, 2 + Math.round(g.flowers * 4), 0.5);
      } else if (habit === 2) { // candelabra: trunk with arms that turn upward
        const R = lerp(0.11, 0.15, g.spread), h = lerp(1.1, 1.95, g.height) * S, pts = grow(upright(V(0, 0, 0), h, V((rnd() - 0.5) * 0.08, 0, (rnd() - 0.5) * 0.08)), 0, 0.62);
        column(pts, domeRad(28, R), ribs, 8, amp, 1 + Math.round(g.flowers * 2), 0.5);
        for (let a = 0, m = 1 + Math.round(g.count * 2.4); a < m; a++) {
          const az = az0 + a * 6.283 / m + (rnd() - 0.5) * 0.7, o = pts[idxAt(pts, lerp(8, 17, rnd()) / 27)];
          const ap = grow(path(o, azDir(az, 1.5), lerp(0.45, 0.95, rnd()) * h * 0.6, rnd, { up: 3.4, wob: 0.12, n: 12, res: 21 }), 0.3 + 0.08 * a, 0.4);
          column(ap, domeRad(22, R * 0.74, 0.8), ribs, 8, amp, rnd() < g.flowers ? 1 : 0, 0.42);
        }
      } else if (habit === 3) { // flat pads growing from pads, one generation after another
        const maxD = 1 + Math.round(g.count * 1.3);
        const pad = (M0, full, depth) => {
          const size = full * (mature ? 1 : Math.max(0.03, ss((A - depth * 0.27) / 0.38)));
          const np = 14, pp = [], rr = [];
          for (let i = 0; i < np; i++) { const t = i / (np - 1); pp.push(V(0, size * t, 0)); rr.push(size * 0.42 * Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * t)), 0.6)); }
          const geom = tubeGeometry(pp, rr, { radial: 20 }); geom.scale(1, 1, 0.2); geom.applyMatrix4(M0); mesh(geom, bodyMat);
          const pos = geom.attributes.position, nor = geom.attributes.normal, Pt = V(0, 0, 0), Nn = V(0, 0, 0);
          for (let k = 0; k < 46; k++) { const vi = 21 * 2 + Math.floor(rnd() * 21 * 10); Pt.fromBufferAttribute(pos, vi); Nn.fromBufferAttribute(nor, vi); spines.add(organMatrix(Pt, Nn.clone().add(V(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.7)).normalize(), UP, (0.04 + rnd() * 0.035) * size / full, M), rnd()); }
          if (depth >= maxD) { if (rnd() < g.flowers + 0.2) flower(V(0, size * 0.97, 0).applyMatrix4(M0), V(0, 1, 0).transformDirection(M0), 0.48, g.petalOpen); return; }
          for (let k = 0, kids = depth ? 1 + (rnd() < 0.55 ? 1 : 0) : 2 + (rnd() < 0.5 ? 1 : 0); k < kids; k++) {
            const a = ((k + 0.5) / kids - 0.5) * 1.9 + (rnd() - 0.5) * 0.3;
            const Mc = M0.clone().multiply(new THREE.Matrix4().makeTranslation(Math.sin(a) * size * 0.3, size * (0.8 + 0.1 * rnd()), 0))
              .multiply(new THREE.Matrix4().makeRotationZ(-a * 0.85)).multiply(new THREE.Matrix4().makeRotationY((rnd() - 0.5) * 1.3));
            pad(Mc, full * (0.68 + 0.2 * rnd()), depth + 1);
          }
        };
        pad(new THREE.Matrix4().makeTranslation(0, -0.04, 0).multiply(new THREE.Matrix4().makeRotationY(az0)).multiply(new THREE.Matrix4().makeRotationZ((rnd() - 0.5) * 0.3)), lerp(0.5, 0.78, g.height) * S, 0);
      } else { // cluster of columns; offsets appear after the main one
        for (let c = 0, n = 1 + Math.round(g.count * 3.2); c < n; c++) {
          const az = az0 + c * 2.39996, off = c ? 0.13 + rnd() * 0.08 : 0;
          const h = lerp(0.75, 1.9, g.height) * S * (c ? 0.3 + rnd() * 0.5 : 1), R = lerp(0.12, 0.19, g.spread) * (c ? 0.78 : 1) * (n > 2 ? 0.88 : 1);
          const lean = V(Math.cos(az), 0, Math.sin(az)).multiplyScalar(c ? 0.1 + rnd() * 0.12 : (rnd() - 0.5) * 0.1);
          column(grow(upright(V(Math.cos(az) * off, 0, Math.sin(az) * off), h, lean), c ? 0.1 + 0.08 * c : 0, c ? 0.45 : 0.7), domeRad(28, R), ribs, 8, amp, Math.round(g.flowers * 3) + (c ? 0 : 1), c ? 0.42 : 0.58);
        }
      }
    },
    function bulb() {
      const kk = mature ? 1 : 0.3 + 0.7 * ss(A / 0.6); // the bulb fattens over the first half
      const R = lerp(0.15, 0.22, g.spread) * S, bp = [], br = [];
      for (let i = 0; i < 16; i++) { const t = i / 15; bp.push(V(0, (-0.12 + 0.34 * t) * kk, 0)); br.push(kk * R * (0.25 + 0.75 * Math.pow(Math.sin(Math.PI * (0.12 + 0.78 * t)), 0.9)) * (1 - 0.55 * sstep(t, 0.6, 1))); }
      mesh(tubeGeometry(bp, br, { radial: 40, ribs: Math.round(g.ribs), ribAmp: 0.025 }), bodyMat);
      const n = Math.round(strap ? lerp(5, 9, g.count) : lerp(4, 7, g.count)), az0 = rnd() * 6.283;
      for (let i = 0; i < n; i++) { // leaves come up one after another
        const az = az0 + i * 2.39996, sz = (strap ? lerp(0.95, 1.45, g.height) : lerp(0.7, 1.0, g.height) / lenMul) * S * (0.7 + rnd() * 0.45), k = born(i / n * 0.45, 0.3);
        blade(V(Math.cos(az) * 0.03, 0.17 * kk, Math.sin(az) * 0.03), V(Math.cos(az), 0.05 + (1 - k) * 0.6, Math.sin(az)).normalize(), sz * k, Math.max(0.3 * rnd(), 1 - k), UP);
      }
      for (let s = 0, ns = habit === 2 ? 1 + Math.round(g.flowers * 2) : (g.flowers > 0.6 && rnd() < 0.5 ? 2 : 1); s < ns; s++) {
        const pts = grow(path(V(0, 0.18 * kk, 0), azDir(rnd() * 6.283, 0.06 + rnd() * 0.14 + s * 0.15), lerp(1.3, 1.95, g.height) * S * (1 - 0.18 * s) * (habit === 2 ? 0.85 : 1), rnd, { grav: habit === 2 ? 0.3 : 0.06, wob: 0.2 }), 0.48, 0.27);
        tube(pts, 0.026, 0.016, stemMat);
        if (habit === 0) umbelAt(pts[40], Math.round(lerp(8, 18, g.flowers)), lerp(0.2, 0.34, g.spread) * S, 0.36);
        else if (habit === 1) raceme(pts, 0.5, Math.round(lerp(8, 18, g.flowers)), 0.5);
        else flower(pts[40], tangentAt(pts, 40).add(V(0, 0.15, 0)), lerp(0.95, 1.25, g.height), g.petalOpen);
      }
    },
    function shrub() {
      const H = [
        { spread: lerp(0.45, 0.9, g.spread), up: 0.2, tipGrav: g.arch * 0.5, tipLen: 1, trunk: 1, n: lerp(3, 6, g.count) },
        { spread: lerp(0.6, 1.0, g.spread), up: 0.1, tipGrav: lerp(2.4, 3.8, g.arch), tipLen: 1.5, trunk: 1.05, n: lerp(6, 10, g.count), weep: true },
        { spread: lerp(0.18, 0.34, g.spread), up: 0.5, tipGrav: 0, tipLen: 1.1, trunk: 0.9, n: lerp(3, 6, g.count) },
        { spread: lerp(0.9, 1.15, g.spread), up: 0.9, tipGrav: 0, tipLen: 0.8, trunk: 1.3, n: lerp(3, 5, g.count) },
      ][habit];
      const maxD = 3, lsz = lerp(0.24, 0.32, g.leafDroop) * S * (compound ? 0.85 : 1), DUR = [0.22, 0.18, 0.16, 0.14];
      // each branch order grows after the one before it; a growing shoot carries leaves until it branches
      const branch = (o, dir, len, r0, depth, from, b) => {
        const tip = depth === maxD, start = from ? from.clone().multiplyScalar(0.55).addScaledVector(dir, 0.45) : dir;
        const pts = grow(path(o, start, len * (tip ? H.tipLen : 1), rnd, { up: tip && H.weep ? 0 : H.up, grav: tip ? H.tipGrav : depth ? g.arch * 0.3 : 0, wob: depth ? 2.4 : 1.6, n: 10, res: 24, aim: from ? dir.clone().normalize() : null }), b, DUR[depth]);
        const r1 = r0 * 0.62;
        tube(pts, r0, r1, depth < 2 ? bodyMat : stemMat, depth < 2 ? 8 : 6);
        const end = pts[24], Tn = tangentAt(pts, 24);
        if (tip) {
          const fl = rnd() < g.flowers * 0.7;
          leavesAlong(pts, { count: Math.round(H.n / (compound ? 1.7 : 1)), t0: H.weep ? 0.12 : 0.25, t1: fl ? 0.68 : 0.96, terminal: !fl, size: lsz, mode: H.weep ? 'alt' : 'spiral' });
          if (fl) tipFlower(end, H.weep ? V(Tn.x, 0.2, Tn.z) : Tn, 0.45, rnd() < 0.25 ? 0.03 : g.petalOpen, (H.weep ? 0.1 : 0.22) * S);
          else if (rare === 2) berryCluster(end);
          return;
        }
        // Juvenile leaves: a young shoot is leafy along its length and ends in a tuft; these leaves drop away
        // as the next order of branches takes over. They use their own random stream so the rest is unchanged.
        const juv = mature || !leaves ? 0 : (pts.th > 0 ? 1 : 0) * (1 - born(b + DUR[depth] + 0.04, 0.3));
        if (juv > 0.01) {
          const jr = mulberry32(seed * 131 + depth * 17 + Math.round(b * 1000) + Math.round(o.x * 977 + o.z * 613));
          for (let j = 0; j < 6; j++) {
            const t = lerp(0.3, 1, j / 5), i = idxAt(pts, t), Tj = tangentAt(pts, i), top = j === 5;
            const d = top ? Tj.clone() : sideOf(Tj).applyAxisAngle(Tj, j * 2.4 + jr() * 6).multiplyScalar(0.8).addScaledVector(Tj, 0.6);
            d.y += 0.2; tint.copy(white).lerp(young, 0.45);
            const k = juv * born(b + t * DUR[depth] - 0.05, 0.15) * (compound ? 0.55 : 1);
            leaves.add(organMatrix(pts[i], d.normalize(), UP, Math.max(1e-4, lsz * lenMul * (0.75 + 0.3 * jr()) * k), M), jr(), tint);
          }
        }
        const kids = 2 + (rnd() < 0.25 + g.count * 0.35 ? 1 : 0), a0 = rnd() * 6.283, side = sideOf(Tn);
        for (let k = 0; k < kids; k++) {
          const d = Tn.clone().multiplyScalar(Math.cos(H.spread)).addScaledVector(side.clone().applyAxisAngle(Tn, a0 + k * 6.283 / kids + (rnd() - 0.5) * 0.6), Math.sin(H.spread));
          branch(end, d, len * (0.66 + rnd() * 0.14), r1, depth + 1, Tn, b + DUR[depth]);
        }
      };
      branch(V(0, -0.03, 0), azDir(rnd() * 6.283, 0.1 + rnd() * 0.25), lerp(0.45, 0.75, g.height) * S * H.trunk, lerp(0.04, 0.085, g.trunk), 0, null, 0);
    },
  ];
  plans[plan]();

  for (const inst of [leaves, petals, budPetals, sepals, filaments, beads, berries, pearls, stalks, spines]) for (const m of [].concat((inst && inst.build()) || [])) group.add(m);
  return group;
}
