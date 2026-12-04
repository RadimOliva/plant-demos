// The flower generator. One plant family: a bulb, strap leaves, a single stem, and whatever blooms on top.
//
// A flower is described in four independent layers, each with its own random stream, so any layer can be
// locked while the others keep varying:
//   1. arrangement  how flowers sit on the stem   (solitary, spike, umbel, cluster)
//   2. form         how one flower is constructed (a list of "series": rings or spirals of ribbons)
//   3. palette      colours, made in a perceptual colour space from a harmony scheme
//   4. pattern      what is painted on the petals (veins, margin, eye, specks, net, bands, streaks)
// A form is data, not code: each series says how many ribbons, how they are arranged, and how every
// shape number runs from the innermost ribbon to the outermost. New forms are new tables.
import * as THREE from 'three';
import { Batch, shared } from './ribbon.js';

export const INFLOS = ['solitary', 'spike', 'umbel', 'cluster'];
export const FORMS = ['lotus', 'dahlia', 'incurve', 'spider', 'daisy', 'protea', 'lily', 'bell', 'orchid', 'frilly', 'pompon', 'corona'];
export const SCHEMES = ['mono', 'analog', 'fire', 'jewel', 'white', 'pastel', 'bicolor', 'rainbow'];

const PI = Math.PI, TAU = PI * 2, GA = 2.39996323;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const ss = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const at = (p, t) => (typeof p === 'function' ? p(t) : Array.isArray(p) ? lerp(p[0], p[1], t) : p);
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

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
// random helpers bound to one stream
function tools(r) {
  return {
    R: (a, b) => a + r() * (b - a),
    I: (a, b) => Math.floor(a + r() * (b - a + 1)),
    pick: (list) => list[Math.floor(r() * list.length)],
    chance: (p) => r() < p,
    sign: () => (r() < 0.5 ? -1 : 1),
    weighted: (w) => { let s = 0; for (const k in w) s += w[k]; let x = r() * s; for (const k in w) { x -= w[k]; if (x <= 0) return k; } return Object.keys(w)[0]; },
  };
}

// ---------------------------------------------------------------------------------------------
// Colour. Lightness, chroma, hue (OKLCH) to linear RGB; chroma is reduced until the colour is displayable.
export function oklch(L, C, h) {
  h = h * PI / 180;
  for (let i = 0; i < 40; i++) {
    const a = C * Math.cos(h), b = C * Math.sin(h);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s];
    if (C < 0.004 || rgb.every((x) => x >= -0.002 && x <= 1.002)) return rgb.map((x) => clamp(x, 0, 1));
    C *= 0.93;
  }
  return [L, L, L];
}
const K = (c) => oklch(c[0], c[1], c[2]);

function makePalette(r, scheme) {
  const { R, pick, chance, sign } = tools(r);
  const h = r() * 360, sg = sign();
  let A, B, M = null, glow = false;
  switch (scheme) {
    case 'mono': A = [R(.26, .42), R(.16, .26), h]; B = [R(.6, .8), R(.14, .26), h + R(-15, 15)]; break;
    case 'analog': A = [R(.38, .56), R(.2, .3), h]; B = [R(.66, .84), R(.16, .26), h + sg * R(35, 95)]; break;
    case 'fire': A = [R(.36, .5), .26, R(15, 40)]; B = [R(.74, .86), .22, R(65, 100)]; break;
    case 'jewel': A = [R(.1, .17), R(.04, .09), h]; B = [R(.22, .36), R(.1, .17), h + R(-25, 25)]; glow = chance(.55); break;
    case 'white': A = [R(.74, .84), R(.07, .13), R(95, 135)]; B = [R(.87, .92), R(.005, .03), h]; break;
    case 'pastel': A = [R(.62, .74), R(.1, .15), h]; B = [R(.82, .9), R(.06, .1), h + sg * R(0, 60)]; break;
    case 'bicolor': A = [R(.3, .5), R(.2, .28), h]; B = [R(.7, .86), R(.15, .24), h + R(140, 220)]; break;
    default: A = [R(.55, .7), R(.18, .26), h]; M = [R(.66, .78), R(.18, .24), h + sg * R(80, 130)]; B = [R(.5, .66), R(.22, .3), h + sg * R(180, 260)];
  }
  if (['mono', 'analog', 'bicolor', 'fire'].includes(scheme) && chance(.3)) [A, B] = [B, A]; // dark tips on a light throat
  const light = B[0] > 0.7;
  // accent: margins, specks, bands
  const C = scheme === 'jewel' ? pick([[.8, .2, h + 180 + R(-40, 40)], [.84, .16, 88], [.78, .17, R(180, 200)]])
    : light ? pick([[.16, .08, A[2] + R(-40, 40)], [.5, .2, B[2] + 180], [.55, .21, h + 120], [.42, .2, A[2] - 30]])
      : pick([[.86, .16, 88], [.97, .02, h], [.8, .18, B[2] + 180], [.82, .15, h + 120]]);
  // inner petals differ from outer ones
  const im = pick(['same', 'same', 'light', 'dark', 'hue', 'hue', 'accent']);
  const hs = sg * R(25, 70);
  const inner = (c) => im === 'light' ? [Math.min(.95, c[0] + .1), c[1] * .85, c[2]] : im === 'dark' ? [c[0] * .72, c[1], c[2]]
    : im === 'hue' ? [c[0], c[1], c[2] + hs] : im === 'accent' ? [lerp(c[0], C[0], .5), lerp(c[1], C[1], .6), C[2]] : c;
  const D = chance(.5) ? [A[0] * .6, A[1], A[2]] : chance(.6) ? [Math.min(.97, B[0] + .12), B[1] * .5, B[2]] : [C[0], C[1] * .8, C[2]];
  const E = pick([[.14, .1, h + R(-40, 40)], [.86, .15, R(95, 125)], [.97, .02, h], [.5, .2, h + 180], [.3, .16, A[2] - 40]]);
  const fil = chance(.5) ? [.9, .06, R(80, 120)] : [Math.min(.95, B[0] + .1), B[1] * .6, B[2]];
  const anth = pick([[.82, .17, R(70, 95)], [.7, .19, 50], [.25, .06, 40], C, [.45, .16, h + 180]]);
  const dv = pick(['classic', 'classic', 'green', 'accent', 'teal']);
  const dh = dv === 'classic' ? R(40, 70) : dv === 'green' ? 125 : dv === 'teal' ? R(170, 200) : C[2];
  const d1 = [R(.2, .45), R(.06, .14), dh], d2 = dv === 'classic' ? [R(.72, .85), .17, R(75, 95)] : [R(.68, .85), R(.13, .19), dh + R(-50, 50)];
  const gh = R(118, 152), bronze = chance(.2);
  const top = chance(.5) ? { A: [A[0], A[1], A[2] + sign() * R(30, 100)], B: [B[0], B[1], B[2] + sign() * R(30, 100)] }
    : chance(.5) ? { A: [.6, .13, gh - 10], B: [.85, .1, gh - 25] } : null;
  const pout = { A: K(A), B: K(B), C: K(C) }, pin = { A: K(inner(A)), B: K(inner(B)), C: K(C) };
  return {
    scheme, pin, pout, M: M && K(M), tri: !!M, glow, D: K(D), E: K(E), fil: K(fil), anth: K(anth), d1: K(d1), d2: K(d2),
    d1d: K([d1[0] * .5, d1[1], d1[2]]), d2d: K([d2[0] * .55, d2[1], d2[2]]),
    stemA: K(bronze ? [.2, .05, R(340, 380)] : [R(.28, .38), R(.06, .1), gh]), stemB: K([R(.45, .55), R(.09, .13), gh - R(0, 12)]),
    leafA: K([R(.25, .34), R(.06, .1), gh + R(0, 15)]), leafB: K([R(.42, .55), R(.09, .14), gh - R(0, 12)]),
    leafVein: K([.68, .1, gh - 15]), leafTrans: K([.9, .2, gh - 20]), bud: K([R(.45, .55), .11, gh - 5]),
    top: top && { A: K(top.A), B: K(top.B) }, topAmt: R(.5, 1),
    back: [R(.72, 1), R(.72, 1), R(.72, 1)], trans: K([Math.min(.9, B[0] + .12), B[1] * 1.2, B[2]]),
    sheen: K([Math.min(.9, B[0] + .1), B[1], B[2] + 30]),
    bulb: K(chance(.25) ? [R(.25, .35), .08, R(330, 360)] : [R(.38, .62), R(.04, .09), R(35, 80)]),
  };
}

// What is painted on a petal: a gradient, plus up to three features drawn from a weighted list.
function makePattern(r, pal) {
  const { R, I, chance, weighted } = tools(r);
  const o = { gradPow: R(.6, 2.4), veinCol: pal.D, eyeCol: pal.E, backTint: pal.back, budCol: pal.bud, budAmt: .5,
    transCol: pal.trans, trans: R(.2, .55), roughness: R(.45, .7), sheen: R(0, .4), sheenColor: pal.sheen, feats: [] };
  if (pal.tri) Object.assign(o, { tri: 1, mid: R(.3, .6), midCol: pal.M, gradPow: R(.8, 1.3) });
  if (chance(.3)) o.streak = R(.15, .5);
  const w = { vein: 3, edge: 2.5, eye: 2, speck: 1, stripe: 1, band: 1, net: 1 };
  const x = r(), k = x < .18 ? 0 : x < .55 ? 1 : x < .86 ? 2 : 3;
  const add = (f) => {
    if (o.feats.includes(f)) return;
    o.feats.push(f); delete w[f];
    if (f === 'vein') Object.assign(o, { vein: R(.3, .85), veinN: I(7, 19), veinW: R(.14, .26) });
    if (f === 'edge') Object.assign(o, { edge: R(.7, 1), edgeW: R(.07, .3) });
    if (f === 'eye') Object.assign(o, { eye: R(.15, .5), eyeFeather: R(.04, .35), eyeAmt: R(.7, 1) });
    if (f === 'speck') Object.assign(o, { speck: R(.2, .6), speckScale: R(4, 10), speckZone: chance(.5) ? [0, 1.2] : [R(0, .2), R(.5, .8)] });
    if (f === 'stripe') Object.assign(o, { stripe: R(.5, 1), stripeW: R(.08, .22) });
    if (f === 'band') Object.assign(o, { band: R(.6, 1), bandPos: R(.35, .7), bandW: R(.05, .16) });
    if (f === 'net') Object.assign(o, { net: R(.6, 1), netScale: [R(7, 16), R(3.5, 8)] });
  };
  for (let i = 0; i < k; i++) add(weighted(w));
  if (pal.glow) { if (!o.edge && !o.speck && !o.vein) add(chance(.7) ? 'edge' : 'vein'); o.glow = R(.6, 1.6); }
  return o;
}

const leafMat = (pal, extra = {}) => ({ gradPow: .8, vein: .3, veinN: 9, veinW: .12, veinCol: pal.leafVein, trans: .7, transCol: pal.leafTrans,
  roughness: .5, clearcoat: .15, sheen: .1, backTint: [.8, .9, .8], budPose: [.05, 0, 0, 1.9], budLen: .12, wind: 1.4, aoReach: .25, ...extra });
const leafCol = (pal) => ({ A: pal.leafA, B: pal.leafB, C: pal.leafB });

// a ring or spiral of filaments (thin tubes), optionally with a knob at the tip: stamens, styles, disc florets
function filaments(r, pal, o) {
  const { R } = tools(r);
  const col = o.col ?? { A: pal.fil, B: pal.anth, C: pal.anth }, knob = o.knob ?? R(1.8, 3.2);
  return { n: o.n, per: o.per, list: o.list, L: o.L, rad: o.rad ?? R(.005, .009), th: o.th, bend: o.bend ?? 0, curl: o.curl ?? 0, r: o.r ?? [0, .05], y: o.y ?? 0,
    open: o.open ?? [.9, .6], ao: o.ao ?? 0, cin: o.cin ?? col, cout: o.cout ?? col, jit: o.jit ?? .12, static: o.static, fil: true,
    mat: { profile: 1, knob, tipStep: knob > 0 ? 1 : 0, gradPow: 1.5, budPose: [.04, 0, 0, PI], budLen: .35, trans: .25, roughness: .5, sheen: 0, wind: 1.6, glow: 0, ...(o.mat || {}) },
    res: o.res ?? [10, 5] };
}
function calyx(r, pal, rad, composite) {
  const { R, pick } = tools(r);
  const per = composite ? 13 : pick([5, 5, 6, 8]), L = rad * (composite ? R(.14, .24) : R(.28, .45));
  return { n: composite ? 26 : per, per, L: [L, L * .8], W: L * R(.22, .34), a: .8, b: 1.1, th: [R(1.0, 1.35), R(1.3, 1.7)], bend: R(-.4, .3), cup: .6,
    r: composite ? rad * .1 : .015, y: -.012, open: [0, 0], ao: .2, cin: leafCol(pal), cout: leafCol(pal), mat: leafMat(pal, { budPose: [.1, -.5, 0, 1.2], budLen: .7, wind: .5 }), res: [10, 5] };
}

// ---------------------------------------------------------------------------------------------
// Forms. Each returns { rad, series, ... }. Lengths are in flower units (the flower is scaled when placed).
// cx is a complexity budget: 1 for a single large flower, lower when many small ones share the stem.
// Pairs [a, b] run from the innermost ribbon to the outermost.
const FORMDEF = {
  lotus(r, pal, cx, P) {
    const { R, pick } = tools(r);
    const per = cx < .5 ? pick([5, 6, 8]) : pick([8, 9, 10, 12, 13]), wh = Math.max(1, Math.round(R(3, 6) * Math.sqrt(cx)));
    const Lo = R(.5, .72), asp = R(.17, .28);
    return { rad: Lo, tilt: [.15, .7], face: ['up', 'out'], series: [
      { n: per * wh, per, L: [Lo * R(.5, .65), Lo], W: [Lo * asp * .7, Lo * asp], a: R(.85, 1.15), b: R(.8, 1.4), th: [R(.12, .3), R(1.05, 1.5)],
        bend: [R(-.3, 0), R(-.9, -.3)], cup: [1.0, R(.35, .75)], r: [.03, .09], y: [.04, 0], open: [.55, 0], ao: [.5, .1], mat: P, cin: pal.pin, cout: pal.pout, res: [24, 9] },
      filaments(r, pal, { n: Math.round(R(50, 110) * cx) + 5, L: [Lo * .2, Lo * .3], th: [.08, R(.5, .9)], bend: [-.2, R(-1.1, -.3)], r: [0, .07] }),
      calyx(r, pal, Lo, false),
    ] };
  },
  dahlia(r, pal, cx, P) {
    const { R, chance } = tools(r);
    const n = Math.round(R(90, 240) * cx) + 8, Lo = R(.42, .62), asp = R(.13, .25), quill = chance(.3);
    return { rad: Lo, tilt: [.3, .9], face: ['up', 'out'], series: [
      { n, L: [Lo * R(.22, .4), Lo], W: [Lo * asp * .5, Lo * asp], a: R(.8, 1.3), b: R(.45, 1.2), th: [.08, R(1.45, 2.3)], tp: R(.7, 1.3),
        bend: [R(-.7, 0), R(-.4, .7)], cup: [1.5, quill ? R(1.6, 2.4) : R(.4, 1.3)], skew: chance(.4) ? R(-.25, .25) : 0,
        r: [0, R(.05, .12)], y: [R(.05, .14), 0], open: [.6, 0], ao: [.6, .12], mat: { ...P, cupTip: quill ? R(.3, .8) : 1 }, cin: pal.pin, cout: pal.pout, res: [20, 8] },
      calyx(r, pal, Lo, true),
    ] };
  },
  incurve(r, pal, cx, P) {
    const { R, chance } = tools(r);
    const n = Math.round(R(120, 260) * cx) + 10, Lo = R(.5, .7), asp = R(.08, .15), reflex = chance(.35);
    return { rad: Lo * .8, tilt: [.2, .8], face: ['up', 'out'], series: [
      { n, L: [Lo * .35, Lo], W: [Lo * asp * .6, Lo * asp], a: R(.8, 1.2), b: R(.5, 1), th: reflex ? [.2, R(2.2, 2.8)] : [.12, R(1.3, 1.75)],
        bend: reflex ? [.2, R(.4, 1.2)] : [-1.0, R(-2.7, -1.6)], cup: [1.2, R(.5, 1.2)], r: [0, R(.05, .1)], y: [R(.04, .1), 0], open: [.6, 0], ao: [.6, .15],
        mat: P, cin: pal.pin, cout: pal.pout, res: [22, 7] },
      calyx(r, pal, Lo, true),
    ] };
  },
  spider(r, pal, cx, P) {
    const { R, sign } = tools(r);
    const n = Math.round(R(50, 130) * cx) + 8, Lo = R(.7, 1.05);
    return { rad: Lo * .8, tilt: [.2, .8], face: ['up', 'out'], series: [
      { n, L: [Lo * .2, Lo], W: R(.03, .055), a: .45, b: .22, th: [.15, R(1.4, 2.0)], tp: .8, bend: [-.5, R(.1, 1.0)], curl: [R(-2, -1), sign() * R(2.5, 6.5)],
        cup: [2.8, R(2.3, 3.0)], r: [0, R(.04, .08)], y: [.06, 0], open: [.6, 0], ao: [.5, .1], mat: { ...P, cupTip: R(.15, 1), wind: 1.6 }, cin: pal.pin, cout: pal.pout, res: [34, 7] },
      calyx(r, pal, Lo * .6, true),
    ] };
  },
  daisy(r, pal, cx, P) {
    const { R, pick, chance } = tools(r);
    const per = cx < .5 ? pick([8, 10, 13]) : pick([13, 21, 34]), wh = pick([1, 1, 2, 3]), Rd = R(.1, .24), Lr = R(.4, .75);
    const W = clamp(TAU * (Rd + Lr * .5) / per * R(.45, .8), .02, Lr * .17), n = clamp(Math.round(Rd * Rd * 7000 * cx), 20, 420), rho = Rd * .8 / Math.sqrt(n);
    return { rad: Rd + Lr, tilt: [.4, 1.0], face: ['out', 'up'], series: [
      { n: per * wh, per, L: [Lr * .8, Lr], W, a: R(.9, 1.5), b: R(.4, .9), th: [R(1.1, 1.3), R(1.35, 1.7)], bend: R(-.25, .6), cup: R(-.4, .6), twist: R(-.3, .3),
        r: Rd * .95, y: 0, open: [.2, 0], ao: .25, mat: { ...P, tipEnd: R(.82, 1), notch: chance(.3) ? R(.03, .1) : 0, tipRound: .05 }, cin: pal.pin, cout: pal.pout, res: [20, 7] },
      filaments(r, pal, { n, L: [rho * 3, rho * 4.5], rad: rho * .6, knob: 1.7, th: [0, R(.5, 1.1)], r: [0, Rd], y: [Rd * R(.2, .7), 0], static: true, jit: .05,
        cin: { A: pal.d1d, B: pal.d1, C: pal.d1 }, cout: { A: pal.d2d, B: pal.d2, C: pal.d2 }, res: [5, 5], mat: { wind: 0 } }),
      calyx(r, pal, Rd * 3, true),
    ] };
  },
  protea(r, pal, cx, P) {
    const { R, pick } = tools(r);
    const per = pick([8, 10, 12, 13]), wh = Math.max(1, Math.round(R(3, 5) * Math.sqrt(cx))), Li = R(.5, .75), Wb = Li * R(.1, .16);
    return { rad: Li * .8, tilt: [.2, .7], face: ['up', 'out'], series: [
      { n: per * wh, per, L: [Li, Li * R(.3, .45)], W: [Wb, Wb * .8], a: R(.8, 1.1), b: R(.9, 1.4), th: [R(.2, .5), R(.7, 1.15)], bend: [R(-.25, .1), R(-.5, 0)], cup: [.9, .6],
        r: [.15, .11], y: [0, -.16], open: [.3, 0], ao: [.35, .1], mat: P, cin: pal.pin, cout: pal.pout, res: [22, 8] },
      filaments(r, pal, { n: Math.round(R(160, 340) * cx) + 10, L: [Li * R(.7, .9), Li * .5], th: [0, R(.3, .6)], bend: [0, R(-.6, -.1)], r: [0, .13], rad: .005, knob: R(1, 2),
        col: { A: pal.pin.B, B: pal.pout.C, C: pal.pout.C }, open: [.7, .4], ao: .3 }),
    ] };
  },
  lily(r, pal, cx, P) {
    const { R, pick } = tools(r);
    const k = pick([5, 6, 6, 4]), per = k === 6 ? 3 : k, L = R(.5, .85), asp = R(.12, .3);
    return { rad: L * .85, tilt: [.4, 1.2], face: ['out', 'up', 'nod'], series: [
      { n: k, per, L, W: L * asp, a: R(.75, 1.2), b: R(.55, 1.2), th: R(.45, 1.1), bend: R(.2, 2.0), curl: R(-.5, 1.2), cup: R(.2, .9), ruffle: R(0, .035), twist: R(-.3, .3),
        r: .03, y: 0, open: 0, ao: .3, mat: P, cin: pal.pin, cout: pal.pout, res: [28, 10] },
      filaments(r, pal, { n: k, per: k, L: L * R(.6, .9), th: R(.15, .45), bend: R(0, .5), rad: .008, knob: R(2.2, 3.5), r: .02 }),
      filaments(r, pal, { n: 1, L: L * .95, th: 0, rad: .012, knob: 1.5, r: 0, col: { A: pal.leafB, B: pal.fil, C: pal.fil } }),
      calyx(r, pal, L * .5, false),
    ] };
  },
  bell(r, pal, cx, P) {
    const { R, pick } = tools(r);
    const n = pick([5, 6, 6, 4]), Lb = R(.45, .85), Rt = Lb * R(.14, .3), cup = PI / n * R(1.2, 1.5);
    return { rad: Lb * .6, tilt: [1.9, 2.6], face: ['nod', 'nod', 'out'], series: [
      { n, per: n, L: Lb, W: Rt * cup * 1.1, a: R(.3, .5), b: R(.3, .6), th: R(.03, .3), bend: R(-.15, .3), curl: R(.4, 2.4), cup, r: Rt * .45, y: 0, open: 0, ao: .2, jit: .03,
        mat: { ...P, cupTip: R(.2, .6), budPose: [.02, -.1, -.5, cup * 1.2], budLen: .55 }, cin: pal.pin, cout: pal.pout, res: [26, 9] },
      filaments(r, pal, { n, per: n, L: Lb * R(.5, 1.1), th: R(.03, .15), rad: .007, r: .02 }),
      calyx(r, pal, Lb * .45, false),
    ] };
  },
  orchid(r, pal, cx, P, r2) {
    const { R } = tools(r);
    const L = R(.45, .65), P2 = makePattern(r2, pal), lip = { A: pal.pin.A, B: pal.pin.B, C: pal.pout.C };
    return { rad: L * .9, tilt: [1.1, 1.45], face: ['out'], bilateral: true, series: [
      { n: 3, list: [0, TAU / 3, -TAU / 3], L, W: L * R(.11, .2), a: 1, b: R(.8, 1.2), th: R(1.25, 1.55), bend: R(-.25, .35), cup: R(0, .5), r: .02, open: 0, ao: .15,
        mat: P, cin: pal.pout, cout: pal.pout, res: [22, 8] },
      { n: 2, list: [R(1.0, 1.4), 0].map((a, i, l) => (i ? -l[0] : a)), L: L * R(.85, 1.05), W: L * R(.26, .42), a: R(1, 1.3), b: R(.45, .7), th: R(1.2, 1.5), bend: R(-.2, .3),
        cup: R(-.2, .4), ruffle: R(0, .05), r: .02, y: .01, open: .2, ao: .15, mat: { ...P, rufFreq: R(3, 6) }, cin: pal.pout, cout: pal.pout, res: [26, 10] },
      { n: 1, list: [PI], L: L * R(.85, 1.15), W: L * R(.26, .42), a: R(1.2, 1.5), b: R(.35, .5), th: R(1.0, 1.4), bend: R(.3, 1.0), cup: R(.1, .9), ruffle: R(.03, .08),
        r: .02, y: .02, open: .3, ao: .15, mat: { ...P2, tipEnd: R(.8, .9), notch: R(0, .12), fringe: R(0, .05), fringeN: R(9, 21), rufFreq: R(3, 6), cupTip: .2 }, cin: lip, cout: lip, res: [30, 12] },
      filaments(r, pal, { n: 1, list: [PI], L: L * .28, rad: .028, knob: 1.3, th: .9, bend: .6, r: 0, col: { A: pal.fil, B: pal.anth, C: pal.anth }, jit: 0 }),
    ] };
  },
  frilly(r, pal, cx, P) {
    const { R, pick, sign } = tools(r);
    const wh = Math.max(1, Math.round(R(2, 4) * Math.sqrt(cx))), per = pick([5, 6, 7, 8, 9]), Lf = R(.4, .65), asp = R(.22, .38);
    return { rad: Lf, tilt: [.3, 1.0], face: ['out', 'up'], series: [
      { n: per * wh, per, L: [Lf * .55, Lf], W: [Lf * .55 * asp, Lf * asp], a: R(1.1, 1.5), b: R(.35, .5), th: [R(.3, .6), R(1.1, 1.5)], bend: R(-.4, .5), cup: R(.1, .6),
        twist: R(-.5, .5), ruffle: R(.04, .1), r: [.02, .05], y: [.03, 0], open: [.5, 0], ao: [.45, .15],
        mat: { ...P, tipEnd: R(.72, .9), tipRound: R(.05, .15), fringe: R(.02, .09), fringeN: R(9, 27), rufFreq: R(3, 6.5) }, cin: pal.pin, cout: pal.pout, res: [34, 14] },
      filaments(r, pal, { n: Math.round(R(15, 50) * cx) + 4, L: [Lf * .3, Lf * R(.35, .55)], curl: sign() * R(2, 6), th: [.1, .9], r: [0, .04], col: { A: pal.pout.C, B: pal.anth, C: pal.anth } }),
      calyx(r, pal, Lf * .6, false),
    ] };
  },
  pompon(r, pal, cx) {
    const { R, chance } = tools(r);
    const n = Math.round(R(80, 220) * cx) + 24, Lp = R(.3, .5), cover = R(.7, .98);
    return { rad: Lp, tilt: [.1, .6], face: ['up', 'out'], series: [
      filaments(r, pal, { n, L: Lp, th: (t) => Math.acos(1 - 2 * t * cover), r: .02, rad: R(.004, .007), knob: chance(.75) ? R(1.5, 3) : 0, open: [.3, .5], ao: .25, jit: .1,
        cin: { A: pal.pin.A, B: pal.pin.B, C: pal.pin.C }, cout: { A: pal.pout.A, B: pal.pout.B, C: pal.pout.C }, mat: { glow: 0 } }),
    ] };
  },
  corona(r, pal, cx, P, r2) {
    const { R, pick } = tools(r);
    const L = R(.45, .7), asp = R(.14, .27), n = pick([6, 8, 5]), Lc = L * R(.3, .9), Rt = L * R(.15, .3), cup = PI / n * 1.4, P2 = makePattern(r2, pal);
    return { rad: L, tilt: [.9, 1.4], face: ['out', 'nod'], series: [
      { n: 6, per: 3, L, W: L * asp, a: R(.8, 1.2), b: R(.6, 1.1), th: R(1.1, 1.5), bend: R(-.2, .4), cup: R(0, .5), twist: R(-.3, .3), r: .03, open: 0, ao: .2, mat: P, cin: pal.pout, cout: pal.pout, res: [24, 9] },
      { n, per: n, L: Lc, W: Rt * cup * 1.15, a: R(.3, .5), b: R(.3, .5), th: R(.05, .5), curl: R(.2, 1.2), cup, ruffle: R(.02, .07), r: Rt * .45, y: .01, open: .4, ao: .2, jit: .03,
        mat: { ...P2, tipEnd: .85, fringe: R(0, .06), fringeN: R(7, 15), rufFreq: R(4, 8), cupTip: .5, budPose: [.02, -.1, 0, cup * 1.2], budLen: .5 }, cin: pal.pin, cout: pal.pin, res: [22, 10] },
      filaments(r, pal, { n: 6, per: 6, L: Lc * R(.5, .9), th: .08, rad: .008, r: .015 }),
      calyx(r, pal, L * .4, false),
    ] };
  },
};

const FORM_WEIGHTS = {
  solitary: { lotus: 1.2, dahlia: 1.4, incurve: 1, spider: 1, daisy: 1.2, protea: 1, lily: 1, orchid: .9, frilly: 1, pompon: .6, corona: .8, bell: .4 },
  spike: { lily: 1.2, bell: 1.4, pompon: 1, frilly: .6, corona: .5, orchid: .7, daisy: .6, lotus: .3, dahlia: .4 },
  umbel: { lily: 1.4, bell: 1.2, pompon: .8, corona: .5, frilly: .5, daisy: .5 },
  cluster: { lily: 1.2, bell: 1, orchid: 1.2, frilly: 1, corona: .8, daisy: .8, lotus: .5, dahlia: .6, protea: .4, spider: .5 },
};

// ---------------------------------------------------------------------------------------------
// placement helpers
function frame(pos, axis, up, s = 1, spin = 0) {
  const Y = axis.clone().normalize(), Z = up.clone().addScaledVector(Y, -up.dot(Y));
  if (Z.lengthSq() < 1e-4) Z.set(1, 0, 0).addScaledVector(Y, -Y.x);
  Z.normalize();
  const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z);
  if (spin) m.multiply(new THREE.Matrix4().makeRotationY(spin));
  return m.scale(V(s, s, s)).setPosition(pos);
}
const tangent = (pts, i) => new THREE.Vector3().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
function perp(T) { const s = new THREE.Vector3().crossVectors(T, UP); if (s.lengthSq() < 0.03) s.crossVectors(T, V(1, 0, 0)); return s.normalize(); }

// tube along a polyline, with a radius and a colour per point
function tube(pts, rad, col, radial = 10) {
  const n = pts.length, pos = [], nor = [], colr = [], idx = [];
  const T = V(0, 0, 0), N = V(0, 0, 0), B = V(0, 0, 0), pT = V(0, 0, 0), ax = V(0, 0, 0), d = V(0, 0, 0);
  for (let i = 0; i < n; i++) {
    T.copy(tangent(pts, i));
    if (i === 0) N.copy(perp(T));
    else { ax.crossVectors(pT, T); const s = ax.length(); if (s > 1e-6) N.applyAxisAngle(ax.normalize(), Math.asin(Math.min(1, s))); N.addScaledVector(T, -N.dot(T)).normalize(); }
    B.crossVectors(T, N);
    const c = col(i / (n - 1)), rr = rad(i / (n - 1));
    for (let j = 0; j <= radial; j++) {
      const th = j / radial * TAU;
      d.copy(N).multiplyScalar(Math.cos(th)).addScaledVector(B, Math.sin(th));
      pos.push(pts[i].x + d.x * rr, pts[i].y + d.y * rr, pts[i].z + d.z * rr); nor.push(d.x, d.y, d.z); colr.push(c[0], c[1], c[2]);
    }
    pT.copy(T);
  }
  const ring = radial + 1;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) { const a = i * ring + j, b = a + 1, c = a + ring, e = c + 1; idx.push(a, b, c, b, e, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  return g;
}

// put one series of ribbons into its batch, for one flower placed at matrix F
function emit(batch, s, F, timing, r, cmod) {
  const n = s.n, per = s.per || n, nW = Math.ceil(n / per), m = new THREE.Matrix4(), m2 = new THREE.Matrix4(), j = s.jit ?? 0.07;
  for (let i = 0; i < n; i++) {
    let t, az;
    if (s.list) { az = s.list[i]; t = n > 1 ? i / (n - 1) : 1; }
    else if (s.per) { const wh = Math.floor(i / per); t = nW > 1 ? wh / (nW - 1) : 1; az = ((i % per) + (wh % 2) * .5) / per * TAU + (r() - .5) * j; }
    else { t = n > 1 ? i / (n - 1) : 1; az = i * GA; }
    const tt = Math.pow(t, s.tp ?? 1), jj = () => 1 + (r() - .5) * 2 * j;
    const L = at(s.L, tt) * jj(), W = s.fil ? PI * at(s.rad, tt) : at(s.W, tt) * jj();
    const pose = [at(s.th, tt) + (r() - .5) * j, at(s.bend ?? 0, tt) + (r() - .5) * j * 2, at(s.curl ?? 0, tt) * jj(), s.fil ? PI : at(s.cup ?? 0, tt)];
    const form = [at(s.twist ?? 0, tt) + (r() - .5) * j, at(s.ruffle ?? 0, tt), at(s.skew ?? 0, tt), at(s.ao ?? 0, tt)];
    const rad = Array.isArray(s.r) ? lerp(s.r[0], s.r[1], s.per || s.list ? tt : Math.sqrt(t)) : (s.r ?? 0);
    m.makeRotationY(az).multiply(m2.makeTranslation(0, at(s.y ?? 0, tt), rad)).premultiply(F);
    const time = s.static ? [-1, .5, 1, r()] : [timing.start + timing.dur * .45 * at(s.open ?? 0, t), timing.dur * .55, timing.max, r()];
    const br = 1 + (r() - .5) * .12;
    let A = mixc(s.cin.A, s.cout.A, tt), B = mixc(s.cin.B, s.cout.B, tt);
    if (cmod) [A, B] = cmod(A, B);
    batch.add(m, [L, W, at(s.a ?? 1, tt), at(s.b ?? 1, tt)], pose, form, time, A.map((x) => x * br), B.map((x) => x * br), mixc(s.cin.C, s.cout.C, tt));
  }
}

// ---------------------------------------------------------------------------------------------
export function build(seed, locks = {}) {
  const rs = mulberry32(seed * 2654435761 + 101), rp = mulberry32(seed * 40503 + 7), rq = mulberry32(seed * 9973 + 31), rq2 = mulberry32(seed * 6151 + 77);
  const rf = mulberry32(seed * 7919 + 13), ri = mulberry32(seed * 104729 + 3), rd = mulberry32(seed * 131 + 977);
  const S = tools(rs), Ti = tools(ri);
  const inflo = INFLOS.includes(locks.inflo) ? locks.inflo : S.weighted({ solitary: .46, spike: .26, umbel: .12, cluster: .16 });
  const formPick = S.weighted(FORM_WEIGHTS[inflo]), schemePick = S.weighted({ mono: 1.2, analog: 1.6, fire: .7, jewel: 1.1, white: .9, pastel: .9, bicolor: 1, rainbow: .8 });
  const form = FORMS.includes(locks.form) ? locks.form : formPick, scheme = SCHEMES.includes(locks.scheme) ? locks.scheme : schemePick;
  const pal = makePalette(rp, scheme), P = makePattern(rq, pal);
  const cx = { solitary: 1, cluster: .6, spike: .25, umbel: .25 }[inflo];
  const def = FORMDEF[form](rf, pal, cx, P, rq2);
  const perFlower = def.series.reduce((a, s) => a + s.n, 0), budget = Math.max(6, Math.floor(3600 / perFlower));

  const group = new THREE.Group(), shoot = new THREE.Group();
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 });
  const add = (parent, geom) => { const m = new THREE.Mesh(geom, solid); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };

  // ---- bulb: sits in the soil, about half exposed ----
  const Rb = Ti.R(.16, .23), Hb = Rb * Ti.R(1.5, 2.0), neck = .05, bp = [], streak = Array.from({ length: 12 }, () => ri());
  for (let i = 0; i <= 22; i++) { const t = i / 22; bp.push(V(0, -Hb * .42 + Hb * t, 0)); }
  const bulbR = (t) => Math.max(neck * (1.3 - .3 * t), Rb * Math.pow(Math.max(0, Math.sin(PI * (.1 + .88 * Math.min(1, t / .8)))), .85));
  const bulbGeo = tube(bp, bulbR, (t) => mixc(pal.bulb.map((x) => x * (.55 + .5 * t)), pal.stemA, ss((t - .78) / .2)), 28);
  { const c = bulbGeo.attributes.color; for (let i = 0; i < c.count; i++) { const k = .8 + .4 * streak[(i % 29) % 12]; c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); } }
  add(group, bulbGeo);
  shoot.position.set(0, Hb * .58 - .01, 0); group.add(shoot);

  // ---- stem ----
  const H = Ti.R(1.5, 2.25), camDir = V(.3, 0, .95).applyAxisAngle(UP, Ti.R(-.7, .7));
  const tilt = lerp(def.tilt[0], def.tilt[1], ri()), gooseneck = inflo === 'spike' && Ti.chance(.4);
  const o = inflo === 'solitary' ? { az: Math.atan2(camDir.z, camDir.x), lean: Ti.R(0, .12), arch: Math.min(tilt, 1.5) * .7, a0: .7 }
    : { az: ri() * TAU, lean: Ti.R(0, .18), arch: gooseneck ? Ti.R(.6, 1.5) : Ti.R(0, .3), a0: Ti.R(.45, .7) };
  const pts = [V(0, 0, 0)], wv = V(ri() - .5, 0, ri() - .5), ph = ri() * 6, NS = 64, wob = Ti.R(.02, .1);
  for (let i = 1, p = V(0, 0, 0); i <= NS; i++) {
    const t = i / NS, phi = o.lean * t + o.arch * Math.pow(ss((t - o.a0) / (1 - o.a0)), 1.3);
    const d = V(Math.sin(phi) * Math.cos(o.az), Math.cos(phi), Math.sin(phi) * Math.sin(o.az)).addScaledVector(wv, Math.sin(t * 4 + ph) * wob).normalize();
    p.addScaledVector(d, H / NS); pts.push(p.clone());
  }
  const r0 = Ti.R(.032, .048), r1 = r0 * (inflo === 'spike' ? Ti.R(.22, .4) : Ti.R(.4, .65)), stemR = (t) => lerp(r0, r1, t);
  add(shoot, tube(pts, stemR, (t) => mixc(pal.stemA, pal.stemB, t), 12));
  const tip = pts[NS], Ttip = tangent(pts, NS);

  // ---- batches: one per series, shared by every flower on the stem ----
  const scaleRes = (s) => (cx >= 1 ? s.res : [Math.max(s.fil ? 5 : 8, Math.round(s.res[0] * (cx < .5 ? .5 : .75))), Math.max(s.fil ? 5 : 4, Math.round(s.res[1] * (cx < .5 ? .6 : .8)))]);
  const batches = def.series.map((s) => new Batch(s.mat, scaleRes(s)));
  const stalks = new Batch({ profile: 1, knob: 0, gradPow: 1, trans: .2, sheen: 0, wind: 0 }, [4, 6]);
  const leaves = new Batch(leafMat(pal), [30, 8]);
  const stalk = (P0, dir, len, rad) => stalks.add(frame(P0, dir, UP), [len, PI * rad, 1, 1], [0, 0, 0, PI], [0, 0, 0, 0], [-1, .5, 1, rd()], pal.stemB, pal.stemB, pal.stemB);

  // ---- flowers ----
  const flowers = []; // { F, timing, t }
  const axisFor = (T, out, face) => (face === 'up' ? T.clone().multiplyScalar(.8).addScaledVector(out, .6) : face === 'nod' ? out.clone().multiplyScalar(.55).add(V(0, -1, 0)) : out.clone().addScaledVector(T, .25)).normalize();
  const face = Ti.pick(def.face);
  if (inflo === 'solitary') {
    const Rv = Ti.R(.4, .62), axis = face === 'nod' && form === 'bell' ? V(camDir.x * .6, -1, camDir.z * .6) : Ttip.clone().addScaledVector(camDir, tilt * .45);
    flowers.push({ F: frame(tip, axis, UP, Rv / def.rad, def.bilateral ? 0 : ri() * TAU), timing: { start: .45, dur: .55, max: 1 }, t: 0, at: tip, rad: Rv });
  } else if (inflo === 'spike') {
    const Rf = Ti.R(.12, .24) * (def.bilateral ? 1.3 : 1), tA = Ti.R(.42, .68), i0 = tA * NS, Ls = H * (1 - tA);
    const n = clamp(Math.round(Ls / (Rf * Ti.R(.14, .42))), 10, Math.min(150, budget)), arr = Ti.pick(['spiral', 'spiral', 'whorl', 'side']), k = Ti.pick([2, 3, 4, 5]);
    const pa = Ti.R(.6, 1.4), pl = Rf * Ti.R(.2, 1.2), taper = Ti.R(.35, .85), openFrac = Ti.chance(.3) ? 1.1 : Ti.R(.5, .9), side = ri() * TAU;
    for (let i = 0; i < n; i++) {
      const t = arr === 'whorl' ? Math.floor(i / k) / Math.max(1, Math.ceil(n / k) - 1) : i / (n - 1), x = i0 + t * (NS - i0) * .98, ix = Math.floor(x);
      const Pt = pts[ix].clone().lerp(pts[Math.min(NS, ix + 1)], x - ix), T = tangent(pts, ix);
      const az = arr === 'spiral' ? i * GA : arr === 'whorl' ? (i % k) / k * TAU + Math.floor(i / k) * PI / k : side + (rd() - .5) * 1.3;
      const out = perp(T).applyAxisAngle(T, az), d = T.clone().multiplyScalar(Math.cos(pa)).addScaledVector(out, Math.sin(pa)).normalize();
      const max = t <= openFrac ? 1 : Math.pow(clamp(1 - (t - openFrac) / .18, 0, 1), 2), sc = lerp(1, taper, t) * lerp(.6, 1, max), len = pl * lerp(1, taper, t);
      const base = Pt.clone().addScaledVector(out, stemR(x / NS) * .8), pos = base.clone().addScaledVector(d, len);
      stalk(base, d, len, .006);
      flowers.push({ F: frame(pos, axisFor(T, out, face), def.bilateral ? UP : T, Rf * sc / def.rad, def.bilateral ? 0 : rd() * TAU), timing: { start: .42 + .4 * t, dur: .18, max }, t, at: pos, rad: Rf });
    }
  } else if (inflo === 'umbel') {
    const Rf = Ti.R(.09, .19), n = clamp(Ti.I(14, 60), 8, budget), cover = Ti.R(.45, 1.0), pl = Ti.R(.25, .55), F0 = frame(tip, Ttip, UP);
    for (let i = 0; i < n; i++) {
      const y = 1 - (i + .5) / n * (1 - Math.cos(cover * PI)), rr = Math.sqrt(Math.max(0, 1 - y * y)), az = i * GA;
      const d = V(rr * Math.cos(az), y, rr * Math.sin(az)).transformDirection(F0), len = pl * (.88 + rd() * .24), pos = tip.clone().addScaledVector(d, len);
      stalk(tip, d, len, .006);
      const axis = face === 'nod' ? d.clone().multiplyScalar(.5).add(V(0, -1, 0)) : d;
      flowers.push({ F: frame(pos, axis, UP, Rf / def.rad, def.bilateral ? 0 : rd() * TAU), timing: { start: .45 + .3 * rd(), dur: .22, max: 1 }, t: i / n, at: pos, rad: Rf });
    }
  } else {
    const n = Ti.I(2, 6), Rf = Ti.R(.26, .42) * (n > 4 ? .8 : 1), F0 = frame(tip, Ttip, UP), a0 = ri() * TAU;
    for (let i = 0; i < n; i++) {
      const az = a0 + i / n * TAU + (rd() - .5) * .5, tl = Ti.R(.5, 1.25), len = Ti.R(.2, .5);
      const d = V(Math.sin(tl) * Math.cos(az), Math.cos(tl), Math.sin(tl) * Math.sin(az)).transformDirection(F0);
      const endDir = face === 'nod' ? d.clone().multiplyScalar(.6).add(V(0, -.9, 0)) : face === 'up' ? d.clone().add(V(0, .9, 0)) : d.clone().add(V(0, .15, 0));
      const P1 = tip.clone().addScaledVector(d, len * .6), P2 = P1.clone().addScaledVector(endDir.normalize(), len * .4);
      const curve = new THREE.QuadraticBezierCurve3(tip.clone(), P1, P2).getPoints(10);
      add(shoot, tube(curve, (t) => lerp(r1, r1 * .6, t), () => pal.stemB, 7));
      flowers.push({ F: frame(P2, tangent(curve, 10), UP, Rf / def.rad, def.bilateral ? 0 : rd() * TAU), timing: { start: .45 + .3 * i / n, dur: .28, max: 1 }, t: i / Math.max(1, n - 1), at: P2, rad: Rf });
    }
  }
  const useTop = pal.top && inflo !== 'solitary' && flowers.length > 3;
  for (const f of flowers) {
    const cmod = useTop ? (A, B) => [mixc(A, pal.top.A, f.t * pal.topAmt), mixc(B, pal.top.B, f.t * pal.topAmt)] : null;
    def.series.forEach((s, i) => emit(batches[i], s, f.F, f.timing, rd, s.fil || s.mat.budLen === .7 ? null : cmod));
  }

  // ---- leaves: a fan from the bulb, and sometimes a few up the stem ----
  const strap = Ti.chance(.6), nb = Ti.I(3, 7), Ll = Ti.R(.7, 1.4), lt = { start: .03, dur: .7, max: 1 };
  emit(leaves, { n: nb, L: [Ll * .7, Ll], W: strap ? Ti.R(.035, .07) : Ti.R(.1, .2), a: strap ? .55 : Ti.R(.6, .9), b: strap ? .5 : Ti.R(.6, 1), th: [Ti.R(.1, .3), Ti.R(.35, .7)],
    bend: [Ti.R(.3, .8), Ti.R(.8, 2.0)], cup: Ti.R(.4, 1.0), twist: Ti.R(-.6, .6), ruffle: strap ? 0 : Ti.R(0, .02), r: [.01, .04], y: 0, open: [.4, 0], ao: .25,
    cin: leafCol(pal), cout: leafCol(pal), jit: .15 }, new THREE.Matrix4().makeRotationY(ri() * TAU), lt, rd, null);
  for (let i = 0, nl = Ti.chance(.5) ? Ti.I(1, 5) : 0; i < nl; i++) {
    const t = lerp(.1, .5, (i + .5) / nl), ix = Math.round(t * NS), l = Ti.R(.25, .5) * (1 - .6 * t);
    emit(leaves, { n: 1, list: [0], L: l, W: l * Ti.R(.08, .18), a: .6, b: .8, th: Ti.R(.5, 1.0), bend: Ti.R(.3, 1.3), cup: .7, r: stemR(t) * .7, ao: .15, cin: leafCol(pal), cout: leafCol(pal) },
      frame(pts[ix], tangent(pts, ix), UP, 1, i * GA + ri()), { start: .1 + .3 * t, dur: .5, max: 1 }, rd, null);
  }

  for (const b of [...batches, stalks, leaves]) { const m = b.build(); if (m) shoot.add(m); }

  // where the flowers are, for framing the camera
  const box = new THREE.Box3();
  for (const f of flowers) box.expandByPoint(f.at.clone().addScalar(f.rad)).expandByPoint(f.at.clone().addScalar(-f.rad));
  const size = box.getSize(V(0, 0, 0)), center = box.getCenter(V(0, 0, 0)).add(shoot.position), radius = Math.max(size.x, size.y, size.z) * .62;
  let tris = 0; shoot.traverse((m) => { if (m.isMesh) tris += m.geometry.index.count / 3 * (m.count || 1); });
  group.userData = {
    info: { inflo, form, scheme, features: P.feats, flowers: flowers.length, tris },
    focus: { center, radius, top: Math.max(center.y + radius, shoot.position.y + H * .6) },
    // the whole life in one number: 0 = bare bulb, 0.5 = full height in bud, 1 = in bloom
    setAge(age) { shared.uAge.value = age; shoot.scale.setScalar(lerp(.03, 1, ss(age / .5))); },
  };
  return group;
}

// ---------------------------------------------------------------------------------------------
// For other demos: this generator's flowers without its bulb and stem. Picks form, palette and pattern from the seed
// exactly as build() does, and returns what is needed to place single flowers on a plant of your own:
//   series   one entry per ribbon batch a flower needs: { mat, res, n } (make one Batch-like target for each)
//   add()    puts one flower into those targets. A target only needs add(matrix, shape, pose, form, time, A, B, C).
// inflo ('solitary' | 'spike' | 'umbel' | 'cluster') sets how detailed one flower is: the more flowers share a stem,
// the fewer ribbons each gets.
export function flowerKit(seed, locks = {}) {
  const rs = mulberry32(seed * 2654435761 + 101), rp = mulberry32(seed * 40503 + 7), rq = mulberry32(seed * 9973 + 31), rq2 = mulberry32(seed * 6151 + 77);
  const rf = mulberry32(seed * 7919 + 13), S = tools(rs);
  const inflo = INFLOS.includes(locks.inflo) ? locks.inflo : S.weighted({ solitary: .46, spike: .26, umbel: .12, cluster: .16 });
  const formPick = S.weighted(FORM_WEIGHTS[inflo]), schemePick = S.weighted({ mono: 1.2, analog: 1.6, fire: .7, jewel: 1.1, white: .9, pastel: .9, bicolor: 1, rainbow: .8 });
  const form = FORMS.includes(locks.form) ? locks.form : formPick, scheme = SCHEMES.includes(locks.scheme) ? locks.scheme : schemePick;
  const pal = makePalette(rp, scheme), P = makePattern(rq, pal);
  const cx = { solitary: 1, cluster: .6, spike: .25, umbel: .25 }[inflo];
  const def = FORMDEF[form](rf, pal, cx, P, rq2);
  const res = (s) => (cx >= 1 ? s.res : [Math.max(s.fil ? 5 : 8, Math.round(s.res[0] * (cx < .5 ? .5 : .75))), Math.max(s.fil ? 5 : 4, Math.round(s.res[1] * (cx < .5 ? .6 : .8)))]);
  return {
    inflo, form, scheme, palette: pal,
    series: def.series.map((s) => ({ mat: s.mat, res: res(s), n: s.n })),
    ribbons: def.series.reduce((a, s) => a + s.n, 0),
    // pos, axis, up: THREE.Vector3. radius: flower radius in scene units. timing: { start, dur, max } on the shared uAge clock.
    // r: a random stream for this flower's small irregularities.
    add(targets, pos, axis, up, radius, spin, timing, r) {
      const F = frame(pos, axis, up, radius / def.rad, def.bilateral ? 0 : spin);
      def.series.forEach((s, i) => emit(targets[i], s, F, timing, r, null));
    },
  };
}
