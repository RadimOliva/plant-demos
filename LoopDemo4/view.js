// Loop Demo 4, MESH layer. Reads the plant and the skeleton; never writes to either.
//   stems    one tube mesh, a fixed block of vertices per unit, with the Lab's organ material (bark)
//   leaves   the Lab's blade geometry and organ material, instanced
//   flowers  the Flora generator's ribbons, one instanced batch per ribbon series
//   spines, and dots for dormant buds (a debug aid), instanced
// A tick only rewrites what changed: newborn units, units that thickened, and the newest unit of each growing tip (drawn
// as far grown as the tip's progress). Everything is rewritten only after a prune or when a buffer had to grow.
// Which shapes and colours it uses comes from the species' organ settings.
import * as THREE from 'three';
import { radial } from './skeleton.js';
import { mulberry32 } from './plant.js';
import { bladeGeometry, organMaterial } from '../Lab/organs.js';
import { Batch } from '../Flora/ribbon.js';
import { flowerKit } from '../Flora/flora.js';

const STEM = { // [old stem, young shoot] colours, blended by thickness
  thin: ['#6b5330', '#b4c658'],
  woody: ['#4a3a28', '#8a7448'],
  succulent: ['#3f7446', '#5c9a58'],
};
const BLADES = { // leaf shapes, as numbers for the Lab's blade geometry
  ovate: { L: 1, W: 0.44, a: 0.95, b: 0.45, fold: 0.15, ruffle: 0.01, ruffleFreq: 3, lift: 0.3, droop: 0.3, petiole: 0.22 },
  round: { L: 1, W: 0.5, a: 1.05, b: 0.42, fold: 0.08, lift: 0.2, droop: 0.25, cordate: 0.5, petiole: 0.28 },
  lance: { L: 1, W: 0.075, a: 0.55, b: 0.5, fold: 0.5, lift: 0.1, droop: 0.9 },
};
const INFLO = { single: 'solitary', spike: 'spike', umbel: 'umbel', cluster: 'cluster' }; // our names -> Flora's
const ENV = 0.3;
const FLORAL = new THREE.Color('#a9c46a'), BUD = new THREE.Color('#e8d26a'), SPINE = new THREE.Color('#e9e2c4');
// leaf tint by the light a unit was born in, on top of the leaf material: washed out at low light, deep at high
const PALE = new THREE.Color(1.5, 1.3, 1.9), RICH = new THREE.Color(0.8, 0.95, 0.55), WHITE = new THREE.Color(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const sstep = THREE.MathUtils.smoothstep;
const _m = new THREE.Matrix4(), _c = new THREE.Color(), _r = [0, 0, 0];
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3();
const _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _h = new THREE.Vector3(), _q = new THREE.Vector3();

const range = (a, offset, count) => { if (a.addUpdateRange) a.addUpdateRange(offset, count); a.needsUpdate = true; }; // upload only this part

function spineGeometry() { // three needles fanning out along +Y
  const pos = [], idx = [];
  [[0, 1, 0], [0.55, 0.75, 0], [-0.55, 0.75, 0]].forEach((t, k) => {
    const o = k * 4, w = 0.035;
    pos.push(w, 0, 0, -w / 2, 0, w, -w / 2, 0, -w, ...t);
    idx.push(o, o + 1, o + 3, o + 1, o + 2, o + 3, o + 2, o, o + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// The Lab's leaf material in this species' colours, plus one extra uniform: uTilt lifts every leaf toward the lamp
// in the vertex shader, so the fast answer to the light costs no geometry update.
function leafMaterial(o, tilt) {
  const base = new THREE.Color(o.leafColor), tip = new THREE.Color(o.leafTipColor), hex = (c) => '#' + c.getHexString();
  const mat = organMaterial({ base: hex(base), tip: hex(tip), gradPow: 0.8, back: hex(base.clone().lerp(tip, 0.6).multiplyScalar(0.8)), backAmt: 0.35,
    edge: hex(base.clone().multiplyScalar(0.7)), edgeAmt: 0.4, edgeW: 0.1, veinCol: hex(tip.clone().lerp(WHITE, 0.6)), vein: 0.5, veinN: 8, veinAng: 0.6, veinNet: 0.25, netScale: [20, 9],
    centre: 0.22, centreCol: hex(tip.clone().lerp(WHITE, 0.25)), trans: 0.9, transCol: hex(tip.clone().lerp(WHITE, 0.2)), glow: o.leafGlow, glowVein: 0.25, wind: 0.03, roughness: 0.5, clearcoat: 0.1 });
  mat.envMapIntensity = ENV;
  const inner = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    inner(sh, r);
    sh.uniforms.uTilt = tilt;
    sh.vertexShader = sh.vertexShader.replace('uniform float uTime, uWind, uWindAmt;', 'uniform float uTime, uWind, uWindAmt, uTilt;')
      .replace('vOUV = aUV; vSeed = aSeed;', 'vOUV = aUV; vSeed = aSeed;\ntransformed.yz = vec2(transformed.y*cos(uTilt) + transformed.z*sin(uTilt), transformed.z*cos(uTilt) - transformed.y*sin(uTilt));');
  };
  return mat;
}

export class PlantView {
  // opt.lite: mobile tier (lighter leaf geometry, fewer flowers). opt.buds: draw a dot on every dormant bud. opt.bloom: seconds a flower takes to open.
  constructor(params, opt = {}) {
    const o = this.organs = params.organs;
    this.params = params; this.opt = opt;
    this.group = new THREE.Group();
    this.tilt = { value: 0 };   // set from outside: how far the leaves lift toward the lamp right now (radians)
    this.stemCols = (STEM[o.stemStyle] || STEM.thin).map((c) => new THREE.Color(c));
    this.succulent = o.stemStyle === 'succulent';
    // stems: a ribbed tube for succulents, with one ridge in front of every areole
    this.ribs = this.succulent && params.leavesPerNode >= 3 ? params.leavesPerNode : 0;
    this.rad = this.ribs ? this.ribs * 2 : 7;
    this.barkMat = organMaterial({ base: '#ffffff', tip: '#ffffff', gradPow: 1, mirror: 1, veinN: 0, roughness: this.succulent ? 0.6 : 0.75, bump: this.succulent ? 0.5 : 2 });
    this.barkMat.vertexColors = true; this.barkMat.envMapIntensity = ENV;
    this._tube(256);
    this.inst = {}; // instanced organs: key -> [geometry, material, casts shadow]
    if (BLADES[o.leafShape]) this.inst.leaves = [bladeGeometry(Object.assign({ nu: opt.lite ? 12 : 30, nv: opt.lite ? 4 : 6 }, BLADES[o.leafShape])), leafMaterial(o, this.tilt), true];
    if (o.spines) this.inst.spines = [spineGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.5 }), false];
    if (opt.buds) this.inst.buds = [new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), false];
    for (const k in this.inst) this._make(k, 256);
    this.kit = null; this.flowers = []; this.targets = []; // Flora batches, made when the first flower appears
    this.bloomed = new Set(); this.bloomAt = new Map(); this.flowerCount = 0;
    this.slot = new Map();  // unit id -> { i: its block in the tube, leaf: first of its row of leaf / spine / bud instances }
    this.count = 0; this.leafCount = 0;
    this.live = new Set();  // units drawn part grown last time
    this.prog = new Map();  // newest unit of each tip -> the tip's progress
    this.fresh = true; this.glow = -1;
  }

  // ---- buffers ------------------------------------------------------------------------------------------------------
  // The stem tube: every unit owns a fixed block of vertices (two rings and a cap point) and of triangles.
  _tube(cap) {
    if (this.tube) { this.group.remove(this.tube); this.tube.geometry.dispose(); }
    const R = this.rad, ring = R + 1, V = this.V = ring * 2 + 1, I = this.I = R * 9, g = new THREE.BufferGeometry();
    this.tp = new Float32Array(cap * V * 3); this.tn = new Float32Array(cap * V * 3); this.tc = new Float32Array(cap * V * 3); this.tu = new Float32Array(cap * V * 2);
    const idx = new Uint32Array(cap * I);
    for (let s = 0, k = 0; s < cap; s++) {
      const a = s * V, c = a + ring, top = a + ring * 2;
      for (let j = 0; j < R; j++) { idx[k++] = a + j; idx[k++] = a + j + 1; idx[k++] = c + j; idx[k++] = a + j + 1; idx[k++] = c + j + 1; idx[k++] = c + j; idx[k++] = top; idx[k++] = c + j; idx[k++] = c + j + 1; }
    }
    for (const [name, arr, n] of [['position', this.tp, 3], ['normal', this.tn, 3], ['color', this.tc, 3], ['aUV', this.tu, 2]]) {
      const at = new THREE.BufferAttribute(arr, n); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, at);
    }
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setDrawRange(0, 0);
    const m = this.tube = new THREE.Mesh(g, this.barkMat);
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.cap = cap; m.lo = Infinity; m.hi = -1;
    this.group.add(m);
  }
  _make(key, n) {
    const [geo, mat, shadow] = this.inst[key], g = geo.clone(), m = new THREE.InstancedMesh(g, mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.seeds = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('aSeed', m.seeds); // the organ material varies its pattern by this
    m.castShadow = m.receiveShadow = shadow; m.frustumCulled = false; m.count = 0; m.cap = n; m.lo = Infinity; m.hi = -1;
    this.group.add(m); this[key] = m;
  }
  // Room for n units and n leaves? If not, the buffer is replaced by a bigger one and everything has to be written again.
  _room(units, leaves) {
    let ok = true;
    if (units > this.tube.cap) { this._tube(units * 2); ok = false; }
    for (const k in this.inst) if (leaves > this[k].cap) { this.group.remove(this[k]); this[k].geometry.dispose(); this[k].dispose(); this._make(k, leaves * 2); ok = false; }
    return ok;
  }
  _put(m, i, matrix, color, seed = 0) {
    m.setMatrixAt(i, matrix); m.setColorAt(i, color); m.seeds.array[i] = seed;
    if (i < m.lo) m.lo = i; if (i > m.hi) m.hi = i;
  }
  // send only the range that changed
  _flush() {
    const t = this.tube;
    if (t.hi >= 0) {
      const at = t.geometry.attributes;
      for (const [a, n] of [[at.position, 3], [at.normal, 3], [at.color, 3], [at.aUV, 2]]) range(a, t.lo * this.V * n, (t.hi - t.lo + 1) * this.V * n);
      t.lo = Infinity; t.hi = -1;
    }
    t.geometry.setDrawRange(0, this.count * this.I);
    for (const k in this.inst) {
      const m = this[k];
      m.count = this.leafCount;
      if (m.hi < 0) continue;
      for (const [a, n] of [[m.instanceMatrix, 16], [m.instanceColor, 3], [m.seeds, 1]]) range(a, m.lo * n, (m.hi - m.lo + 1) * n);
      m.lo = Infinity; m.hi = -1;
    }
    for (const m of this.flowers) if (m.dirty) { m.dirty = false; m.instanceMatrix.needsUpdate = true; for (const k in m.geometry.attributes) m.geometry.attributes[k].needsUpdate = true; }
  }

  // ---- sync ---------------------------------------------------------------------------------------------------------
  // glow: 0..1, how lit the growing tips look right now.
  sync(plant, skel, glow) {
    const ch = plant.changes;
    this.now = plant.time;
    this.prog.clear();
    if (!plant.full) for (const t of plant.tips) if (t.last >= 0) this.prog.set(t.last, t.progress);
    if (ch.structure || this.fresh) return this._rebuild(plant, skel, glow);
    const was = this.live, live = this.live = new Set(), todo = new Set(), relit = glow !== this.glow;
    this.glow = glow;
    for (const u of ch.born) todo.add(u.id);
    for (const u of ch.touched) todo.add(u.id);
    for (const t of plant.tips) {
      if (t.last < 0) continue;
      live.add(t.last);
      // a growing unit is redrawn when it has visibly moved on: with hundreds of tips each one creeps, and most frames skip it
      const s = this.slot.get(t.last), g = Math.min(1, t.progress);
      if (!s || relit || !was.has(t.last) || Math.abs(g - s.g) >= 0.02 || (g >= 1 && s.g < 1)) todo.add(t.last);
    }
    for (const id of was) if (!live.has(id)) todo.add(id); // no longer the newest unit of a tip: draw it full grown
    for (const id of [...todo]) { const u = plant.units.get(id); if (u && u.parent >= 0) todo.add(u.parent); } // a stem's top ring follows the unit above it
    for (const id of todo) {
      const u = plant.units.get(id);
      if (u && !this._write(u, plant, skel, glow)) return this._rebuild(plant, skel, glow);
    }
    this._flush();
  }
  _rebuild(plant, skel, glow) {
    this.fresh = false; this.glow = glow;
    for (let pass = 0; pass < 24; pass++) { // more than one pass only when a buffer had to grow
      this.slot.clear(); this.live.clear(); this.bloomed.clear();
      this.count = this.leafCount = this.flowerCount = 0;
      for (const m of this.flowers) { m.count = 0; m.dirty = true; }
      for (const t of plant.tips) if (t.last >= 0) this.live.add(t.last);
      let ok = true;
      for (const u of plant.units.values()) if (!this._write(u, plant, skel, glow)) { ok = false; break; }
      if (ok) break;
    }
    this.tube.lo = 0; this.tube.hi = Math.max(0, this.count - 1);
    for (const k in this.inst) { this[k].lo = 0; this[k].hi = Math.max(0, this.leafCount - 1); }
    this._flush();
  }

  // Write everything one unit owns. Returns false if a buffer was too small and has been replaced (then all is rewritten).
  _write(u, plant, skel, glow) {
    const b = skel.bones.get(u.id);
    if (!b) return true;
    const nl = u.leaves.length;
    let s = this.slot.get(u.id);
    if (!s) {
      if (!this._room(this.count + 1, this.leafCount + nl)) return false;
      s = { i: this.count++, leaf: this.leafCount, g: 1 }; // g: how far grown it was drawn
      this.leafCount += nl;
      this.slot.set(u.id, s);
    }
    // the newest unit of a growing tip is drawn as far grown as the tip has got toward its next unit
    const tip = this.live.has(u.id), g = tip && this.prog.has(u.id) ? Math.min(1, this.prog.get(u.id)) : 1;
    const e = Math.max(0.001, g * g * (3 - 2 * g)), r = u.radius * (0.3 + 0.7 * e), len = u.length * e;
    s.g = g;
    _h.fromArray(b.H);
    _p.fromArray(b.p0).addScaledVector(_h, len); // the node at the top of this unit, where its leaves sit

    // ---- stem: a ring at each end and a cap point. Where one unit continues another, both use the same ring. ----
    const pb = u.from < 0 ? skel.bones.get(u.parent) : null, next = plant.units.get(u.next), nb = next && skel.bones.get(next.id);
    const young = 1 - sstep(u.radius, 0.007, 0.026), hot = tip ? glow : 0; // thin = fresh shoot, thick = wood; tips brighten with the light
    if (u.kind === 'stem') _c.copy(this.stemCols[0]).lerp(this.stemCols[1], young); else _c.copy(FLORAL);
    _c.r += hot * 1.6; _c.g += hot * 1.4; _c.b += hot * 0.5;
    let v = s.i * this.V;
    if (pb) _n.fromArray(pb.H).add(_h).normalize(); else _n.copy(_h); // a joint is cut along the bisector of the two stems
    v = this._ring(v, _q.fromArray(b.p0), _n, b.L, r, young);
    if (nb) { // the unit above decides the top ring: its thickness, and how far grown it is
      const ng = this.prog.has(next.id) ? Math.min(1, this.prog.get(next.id)) : 1, ne = Math.max(0.001, ng * ng * (3 - 2 * ng));
      _n.fromArray(nb.H).add(_h).normalize();
      v = this._ring(v, _p, _n, nb.L, next.radius * (0.3 + 0.7 * ne), young);
    } else v = this._ring(v, _p, _h, b.L, r * (tip ? 0.5 : this.succulent ? 0.62 : 0.85), young);
    _q.copy(_p); if (!nb) _q.addScaledVector(_h, r * (this.succulent ? 0.5 : 0.12)); // the cap: a low dome on a succulent
    this.tp[v * 3] = _q.x; this.tp[v * 3 + 1] = _q.y; this.tp[v * 3 + 2] = _q.z;
    this.tn[v * 3] = _h.x; this.tn[v * 3 + 1] = _h.y; this.tn[v * 3 + 2] = _h.z;
    this.tc[v * 3] = _c.r; this.tc[v * 3 + 1] = _c.g; this.tc[v * 3 + 2] = _c.b;
    this.tu[v * 2] = young; this.tu[v * 2 + 1] = 0;
    if (s.i < this.tube.lo) this.tube.lo = s.i; if (s.i > this.tube.hi) this.tube.hi = s.i;

    // ---- what sits on the node ----
    const lift = this.organs.leafLift, done = !tip || g >= 1;
    for (let k = 0; k < nl; k++) {
      const lf = u.leaves[k], R = radial(b, lf.azimuth, _r), i = s.leaf + k;
      _q.set(_p.x + R[0] * r, _p.y + R[1] * r, _p.z + R[2] * r); // the leaf axil, on the stem surface
      if (this.leaves) { // blade: length along +Z, upper face +Y, as close to straight up as it can be
        const sc = lf.size * e;
        _z.set(R[0] + _h.x * lift, R[1] + _h.y * lift + 0.1, R[2] + _h.z * lift).normalize();
        _x.crossVectors(UP, _z); if (_x.lengthSq() < 1e-4) _x.crossVectors(_h, _z); _x.normalize(); _y.crossVectors(_z, _x);
        _m.makeBasis(_x.multiplyScalar(sc), _y.multiplyScalar(sc), _z.multiplyScalar(sc)).setPosition(_q);
        if (u.light < 0.5) _c.copy(PALE).lerp(WHITE, u.light * 2); else _c.copy(WHITE).lerp(RICH, u.light * 2 - 1);
        this._put(this.leaves, i, _m, _c, (u.id * 0.37 + k * 0.11) % 1);
      }
      if (this.spines) { // a fan of spines on every areole, pointing straight out
        const ss = u.kind === 'stem' ? this.organs.spineLength * e : 0;
        _y.fromArray(R); _x.crossVectors(_y, _h).normalize(); _z.crossVectors(_x, _y);
        _m.makeBasis(_x.multiplyScalar(ss), _y.multiplyScalar(ss), _z.multiplyScalar(ss)).setPosition(_q);
        this._put(this.spines, i, _m, SPINE);
      }
      if (this.buds) { // debug: a dot while the bud is dormant
        const bs = lf.bud.state === 'dormant' && u.kind === 'stem' ? Math.max(0.006, r * 0.5) * e : 0;
        _m.makeScale(bs, bs, bs).setPosition(_q.x + _h.x * bs, _q.y + _h.y * bs, _q.z + _h.z * bs);
        this._put(this.buds, i, _m, BUD);
      }
      if (done && lf.bud.state === 'flower') { _a.set(R[0] + _h.x * 0.5, R[1] + _h.y * 0.5, R[2] + _h.z * 0.5).normalize(); this._bloom(u, k, _q, _a, b); } // a flower in the axil, facing out
    }
    if (done && u.terminal) this._bloom(u, nl, _p, _h, b); // the flower the tip turned into
    return true;
  }
  // One ring of the tube: `rad + 1` points round `centre`, square to `normal`, starting in the direction of `side`.
  _ring(v, centre, normal, side, r, young) {
    _a.fromArray(side).addScaledVector(normal, -(side[0] * normal.x + side[1] * normal.y + side[2] * normal.z)).normalize();
    _b.crossVectors(normal, _a);
    const P = this.tp, N = this.tn, C = this.tc, U = this.tu, R = this.rad;
    for (let j = 0; j <= R; j++, v++) {
      const th = (j / R) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th), rr = this.ribs ? r * (j % 2 ? 0.8 : 1) : r;
      const dx = _a.x * cs + _b.x * sn, dy = _a.y * cs + _b.y * sn, dz = _a.z * cs + _b.z * sn;
      P[v * 3] = centre.x + dx * rr; P[v * 3 + 1] = centre.y + dy * rr; P[v * 3 + 2] = centre.z + dz * rr;
      N[v * 3] = dx; N[v * 3 + 1] = dy; N[v * 3 + 2] = dz;
      C[v * 3] = _c.r; C[v * 3 + 1] = _c.g; C[v * 3 + 2] = _c.b;
      U[v * 2] = young; U[v * 2 + 1] = (j / R) * 2 - 1;
    }
    return v;
  }

  // ---- flowers: the Flora generator's ribbons -------------------------------------------------------------------------
  // A flower is added once, when the unit carrying it is full grown, and then opens by itself on Flora's shared uAge clock
  // (which the demo runs on the plant's own growth time).
  _bloom(u, k, pos, axis, bone) {
    const id = u.id * 64 + k;
    if (this.bloomed.has(id)) return;
    if (!this.kit) this._flowerBatches();
    if (this.flowerCount >= this.maxFlowers) return; // over the ribbon budget: this one is not drawn
    this.bloomed.add(id); this.flowerCount++;
    if (!this.bloomAt.has(id)) this.bloomAt.set(id, this.now); // kept through rebuilds, so a prune does not close open flowers
    const r = mulberry32(id * 7919 + 13);
    this.kit.add(this.targets, pos, axis, _b.fromArray(bone.L), u.flowerSize, r() * Math.PI * 2, { start: this.bloomAt.get(id), dur: this.opt.bloom ?? 4, max: 1 }, r);
  }
  _flowerBatches() {
    const P = this.params, o = this.organs;
    const kit = this.kit = flowerKit(o.flowerSeed, { inflo: P.flowerPosition === 'axillary' ? 'spike' : INFLO[P.inflorescence], form: o.flowerForm, scheme: o.flowerScheme });
    this.maxFlowers = Math.max(4, Math.floor((this.opt.lite ? 1200 : 3600) / kit.ribbons)); // Flora's own budget: about 3600 ribbons on a stem
    const zero = new THREE.Matrix4().makeScale(0, 0, 0), z4 = [0, 0, 1, 1], z3 = [0, 0, 0];
    for (const s of kit.series) { // Flora's Batch has a fixed size, so it is built full of empty ribbons and filled in place
      const b = new Batch(s.mat, s.res), cap = this.maxFlowers * s.n;
      for (let i = 0; i < cap; i++) b.add(zero, z4, z4, z4, z4, z3, z3, z3);
      const m = b.build(); m.count = 0; m.cap = cap; m.dirty = false;
      m.userData.noAO = true; // shaped in its vertex shader: a screen pass that swaps the material would see a flat grid
      const at = m.geometry.attributes;
      this.targets.push({ add(mx, shape, pose, form, time, A, B, C) {
        const i = m.count; if (i >= m.cap) return;
        mx.toArray(m.instanceMatrix.array, i * 16);
        at.aShape.array.set(shape, i * 4); at.aPose.array.set(pose, i * 4); at.aForm.array.set(form, i * 4); at.aTime.array.set(time, i * 4);
        at.aColA.array.set(A, i * 3); at.aColB.array.set(B, i * 3); at.aColC.array.set(C, i * 3);
        m.count++; m.dirty = true;
      } });
      this.flowers.push(m); this.group.add(m);
    }
  }

  // what is on screen, for the performance readout
  stats() {
    let tris = this.count * this.I / 3;
    const per = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
    for (const k in this.inst) tris += this[k].count * per(this[k].geometry);
    for (const m of this.flowers) tris += m.count * per(m.geometry);
    return { units: this.count, leaves: this.leaves ? this.leafCount : 0, flowers: this.flowerCount, triangles: Math.round(tris) };
  }
  dispose() {
    this.tube.geometry.dispose(); this.barkMat.dispose();
    for (const k in this.inst) { this[k].geometry.dispose(); this[k].dispose(); this.inst[k][0].dispose(); this.inst[k][1].dispose(); }
    for (const m of this.flowers) { m.geometry.dispose(); m.material.dispose(); m.customDepthMaterial.dispose(); m.dispose(); }
  }
}
