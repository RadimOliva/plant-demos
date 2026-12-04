// Loop Demo 4, STRUCTURE layer: one parametric plant generator. A species is a parameter set, never code.
//
// The model is the one in The Algorithmic Beauty of Plants (Prusinkiewicz & Lindenmayer), kept as an explicit tree
// instead of a rewritten string, so units can be pruned and carry their own state:
//   - apex production  A -> I[L][bud]A  (ch. 1.6.3, 3.2): each growth step an active tip appends one Unit
//     (internode + node with its leaves, one bud in each leaf axil) and stays the tip.
//   - phyllotaxis (ch. 4.2, the cylindrical model): node n of an axis is rolled n x divergenceAngle about the stem.
//   - branch order, length ratio per order, branching angle, tropism (ch. 2).
//   - stem width from da Vinci's rule (ch. 2, p. 57), here as a pipe model: r^e = own^e + sum(children^e).
//
// This file holds topology and parameters only: no positions, no directions, no three.js. skeleton.js turns it into
// frames and points, view.js into meshes. Everything is deterministic: same params + seed + input log = same plant.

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

// Species parameters. Lengths are scene units, angles are degrees. BASE is preset 1; the others list only what differs.
const BASE = {
  name: 'Default',
  // pace and budget
  unitsPerSecond: 2.5,       // units made per second of light, shared equally between all active tips
  maxUnits: 1500,            // growth stops when the plant has this many units
  seedUnits: 1,              // units the seedling starts with
  // phyllotaxis (ch. 4)
  leavesPerNode: 2,
  divergenceAngle: 90,       // roll about the stem between one node and the next
  // stem
  segmentLength: 0.18,
  orderLengthRatio: 1,       // segment length is multiplied by this once per branch order
  tipRadius: 0.005,          // radius a unit is born with
  radiusExponent: 2,         // stem radius rule: r^e = own^e + sum(children^e). 2 = da Vinci (areas add up); high = hardly thickens
  // branching (ch. 2)
  branchAngle: 40,           // between a side shoot and the stem it leaves
  tropism: { x: 0, y: 1, z: 0, strength: 0.15 }, // each unit bends toward this vector by strength x |H x T| radians: up, droop, trail
  budWakeRule: { type: 'pruneOnly', n: 3 },      // 'pruneOnly' | 'distanceFromTip' (n units behind the tip) | 'always'
  maxBranchOrder: 12,
  pruneWakes: 8,             // most buds one cut wakes at the node below it
  // flowering (ch. 3)
  tipFate: 'indeterminate',  // 'indeterminate' | 'terminalFlower': after flower.after units the tip becomes a flowering shoot
  takeoverBuds: 1,           // ...and this many side buds of its last node take over, in the same branch order (sympodial)
  flowerPosition: 'terminal',// 'terminal' | 'axillary': from node flower.after on, buds in the leaf axils flower as well
  inflorescence: 'single',   // the flowering shoot: 'single' | 'spike' | 'umbel' | 'cluster'
  flower: {
    after: 12,               // units an axis makes before it flowers (the book's delay mechanism: the apex counts its leaves)
    count: 1,                // flowers in one inflorescence; for single axillary flowers, how many buds of a node flower
    scapeLength: 0,          // bare stalk under the inflorescence
    spacing: 0.03,           // between flowers along a spike or cluster
    rayLength: 0.1,          // flower stalks of an umbel or cluster
    rayAngle: 60,            // how far those stalks spread from the axis
    divergence: 137.5,       // spiral of flowers within the inflorescence
    size: 0.08,
  },
  // organs: read by the mesh layer only (flower size and leaf size are stored per unit at birth)
  leafSize: 0.2,
  organs: {
    leafShape: 'ovate',      // 'ovate' | 'round' | 'lance' | 'none'
    leafLift: 0.5,           // how far a leaf points along the stem rather than straight out
    leafColor: '#3f6a1a', leafTipColor: '#b9d048', leafGlow: '#ffe14a', // base, tip, and the glow in its veins ('#000000' for none)
    stemStyle: 'thin',       // 'thin' | 'woody' | 'succulent'
    spines: false, spineLength: 0.05,
    flowerSeed: 1, flowerForm: 'auto', flowerScheme: 'auto', // the Flora generator: its seed, and optionally a fixed form and colour scheme
  },
  // what light intensity does to units born now, as [low, middle, high]. Nothing else follows the light.
  light: { segLen: [1.8, 1, 0.6], leafSize: [0.6, 1, 1.5], radius: [0.7, 1, 1.4] },
  // cosmetic jitter from the seeded PRNG. Never decides structure.
  jitterAngle: 1.5,          // degrees
  jitterSize: 0.03,          // share of size
};
const clone = (o) => JSON.parse(JSON.stringify(o));
function preset(over) {
  const merge = (a, b) => { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) merge(a[k], b[k]); else a[k] = b[k]; } return a; };
  return merge(clone(BASE), over);
}
export const PRESETS = {
  // 1. opposite leaf pairs, each pair a quarter turn from the last; a pair of side shoots from every node four units behind the tip
  default: preset({ budWakeRule: { type: 'distanceFromTip', n: 4 }, maxBranchOrder: 3, orderLengthRatio: 0.8 }),
  // 2. long segments that droop over the pot and trail, round leaves, a side vine from every node
  vine: preset({ name: 'Trailing vine', leavesPerNode: 1, divergenceAngle: 180, segmentLength: 0.26, tipRadius: 0.004, branchAngle: 55,
    tropism: { x: 0.3, y: -1, z: 0.1, strength: 0.55 }, budWakeRule: { type: 'distanceFromTip', n: 6 }, maxBranchOrder: 1,
    leafSize: 0.17, organs: { leafShape: 'round', leafLift: 0.2, leafColor: '#2f6d3a', leafTipColor: '#7fc27a', leafGlow: '#000000' } }),
  // 3. near-zero segments, one leaf per node on the 137.5 degree spiral
  rosette: preset({ name: 'Rosette', unitsPerSecond: 0.6, leavesPerNode: 1, divergenceAngle: 137.5, segmentLength: 0.0015, tipRadius: 0.006,
    tropism: { strength: 0 }, leafSize: 0.5, jitterAngle: 0.5, organs: { leafShape: 'ovate', leafLift: 0.5, leafColor: '#2f7a55', leafTipColor: '#9fd6a0', leafGlow: '#000000' } }),
  // 4. alternate leaves, a side branch from every node three units behind the tip, woody stem
  tree: preset({ name: 'Small tree', unitsPerSecond: 3, leavesPerNode: 1, divergenceAngle: 137.5, segmentLength: 0.16, orderLengthRatio: 0.8,
    tipRadius: 0.004, radiusExponent: 2.2, branchAngle: 50, tropism: { strength: 0.06 }, budWakeRule: { type: 'distanceFromTip', n: 3 }, maxBranchOrder: 3,
    leafSize: 0.13, organs: { stemStyle: 'woody', leafColor: '#35701f', leafTipColor: '#8fbf45', leafGlow: '#000000' } }),
  // 5. a thick ribbed column: seven areoles per node stacked in straight rows, spines, no leaves; flowers near the top; arms where cut
  cactus: preset({ name: 'Columnar cactus', unitsPerSecond: 0.5, leavesPerNode: 7, divergenceAngle: 0, segmentLength: 0.06, tipRadius: 0.085, radiusExponent: 12,
    branchAngle: 85, tropism: { strength: 0.35 }, maxBranchOrder: 2, pruneWakes: 2, leafSize: 0, jitterAngle: 0.4,
    flowerPosition: 'axillary', flower: { after: 30, count: 1, size: 0.11 }, light: { radius: [0.8, 1, 1.2] },
    organs: { leafShape: 'none', stemStyle: 'succulent', spines: true, flowerSeed: 12 } }),
  // 6. a rosette of strap leaves, then the tip turns into one long bare stalk ending in an umbel
  bulb: preset({ name: 'Bulb plant', unitsPerSecond: 0.45, leavesPerNode: 1, divergenceAngle: 137.5, segmentLength: 0.006, tipRadius: 0.008,
    tropism: { strength: 0 }, leafSize: 0.75, jitterAngle: 0.5, tipFate: 'terminalFlower', takeoverBuds: 0, inflorescence: 'umbel',
    flower: { after: 9, count: 16, scapeLength: 1.3, rayLength: 0.17, rayAngle: 80, size: 0.1 },
    organs: { leafShape: 'lance', leafLift: 1.6, leafColor: '#2f6f3a', leafTipColor: '#86c070', leafGlow: '#000000', flowerSeed: 5 } }),
};

const BUD_STATES = ['dormant', 'active', 'flower', 'removed'];
const byLight = (a, x) => (x < 0.5 ? a[0] + (a[1] - a[0]) * x * 2 : a[1] + (a[2] - a[1]) * (x * 2 - 1));
export const KINDS = ['stem', 'scape', 'floral', 'pedicel'];

export class Plant {
  constructor(params, seed = 1) {
    this.initial = clone(params);   // what a replay starts from
    this.params = clone(params);    // live values; change them with set() so the change is logged
    this.seed = seed >>> 0;
    this.rnd = mulberry32(this.seed);
    this.units = new Map();         // id -> Unit, in birth order
    this.tips = [];                 // active growing tips, in creation order
    this.nextUnit = 0; this.nextTip = 0;
    this.time = 0;                  // seconds of growth so far; a unit's age is time - unit.born
    this.log = [];                  // every input, in order: ['t', dt, intensity] | ['p', unitId] | ['s', path, value]
    this.changes = { born: [], touched: new Set(), structure: false, removed: [] }; // for the layers above; see clearChanges()
    this.tips.push(this._tip(-1, -1, 0));
    for (let i = 0; i < this.params.seedUnits; i++) this._grow(this.tips[0], 0.5);
  }

  // ---- growth API ------------------------------------------------------------------------------------------------
  // Advance growth by dt seconds at this light intensity (0..1). A fixed number of units per second is shared equally
  // between the active tips. Intensity only sets the segment length, leaf size and stem radius of units born now.
  tick(dt, intensity) {
    this.log.push(['t', dt, intensity]);
    const P = this.params, I = Math.min(1, Math.max(0, intensity));
    this.time += dt;
    const tips = this.tips.slice(); // tips woken during this tick start growing on the next one
    if (!tips.length || this.full) return;
    const share = P.unitsPerSecond * dt / tips.length;
    for (const t of tips) {
      t.progress += share;
      while (t.progress >= 1 && !t.done && !this.full) { t.progress -= 1; this._grow(t, I); }
    }
  }

  // Cut through the stem segment of this unit. The cut lands just above the node below it: the unit and everything
  // growing from it is removed, and that node's dormant buds wake (see below for a node with none left). The plant's first unit cannot be removed; cutting it
  // cuts just above its own node instead. Returns how many units were removed (0 if there was nothing to cut).
  prune(unitId) {
    this.log.push(['p', unitId]);
    const cut = this.cutTarget(unitId);
    if (!cut) return 0;
    const node = this.units.get(cut.node), gone = new Set();
    if (cut.remove >= 0) {
      const top = this.units.get(cut.remove), stack = [top];
      while (stack.length) { const u = stack.pop(); gone.add(u.id); for (const c of u.children) stack.push(this.units.get(c)); }
      if (top.from >= 0) node.leaves[top.from].bud.state = 'removed'; // the bud this shoot grew from is spent
      else node.next = -1;
      node.children = node.children.filter((c) => c !== top.id);
      for (const id of gone) { this.changes.removed.push(this.units.get(id)); this.units.delete(id); }
    }
    // the tips that went with it; for a pinch (nothing above the node) that is the tip sitting on the node itself
    this.tips = this.tips.filter((t) => !(gone.has(t.base) || gone.has(t.last) || (cut.remove < 0 && t.last === node.id)));
    // The node below the cut wakes its dormant buds. A cut must never leave a plant with nothing to grow from: if no bud
    // woke and no tip is left anywhere, the nearest node further down wakes its buds instead.
    const most = this.params.pruneWakes;
    let woke = this._wake(node, most);
    for (let n = this.units.get(node.parent); n && !woke && !this.tips.length; n = this.units.get(n.parent)) woke = this._wake(n, most);
    if (!woke && !this.tips.length && node.next < 0 && !node.terminal) { // nothing left to grow from: the cut stem resprouts from its end
      const t = this._tip(-1, -1, node.order);
      t.last = t.veg = node.id; t.count = node.index + 1;
      this.tips.push(t);
    }
    this.changes.structure = true;
    return gone.size;
  }
  // Where a cut through this unit would land: { remove: first unit to go (-1: only the growing tip), node: the unit whose
  // node the cut sits on }, or null if there is nothing to cut.
  cutTarget(unitId) {
    const u = this.units.get(unitId);
    if (!u) return null;
    if (u.parent >= 0) return { remove: u.id, node: u.parent };
    if (u.next >= 0) return { remove: u.next, node: u.id };
    return this.tips.some((t) => t.last === u.id) ? { remove: -1, node: u.id } : null;
  }

  // Change one parameter while the plant lives, by path ('branchAngle', 'tropism.strength', 'light.segLen.0').
  // Only growth from now on sees it. Logged, so a replay makes the same change at the same moment.
  set(path, value) {
    this.log.push(['s', path, value]);
    const keys = path.split('.');
    let o = this.params;
    for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
    o[keys[keys.length - 1]] = value;
  }

  get full() { return this.units.size >= this.params.maxUnits; }
  age(unit) { return this.time - unit.born; }
  clearChanges() { const c = this.changes; c.born.length = 0; c.touched.clear(); c.structure = false; c.removed.length = 0; }

  // ---- determinism -----------------------------------------------------------------------------------------------
  // Rebuild a plant from its starting parameters, seed and input log.
  static replay(params, seed, log) {
    const p = new Plant(params, seed);
    for (const e of log) {
      if (e[0] === 't') p.tick(e[1], e[2]); else if (e[0] === 'p') p.prune(e[1]); else p.set(e[1], e[2]);
    }
    return p;
  }
  // A hash of the whole structure, bit for bit: every unit, leaf, bud and tip.
  hash() {
    const out = [this.seed, this.nextUnit, this.nextTip, this.time, this.units.size, this.tips.length];
    for (const u of this.units.values()) {
      out.push(u.id, u.parent, u.from, u.next, u.order, u.index, u.length, u.r0, u.radius, u.light, u.born, u.jitter[0], u.jitter[1], KINDS.indexOf(u.kind), u.terminal ? 1 : 0, u.flowerSize, u.leaves.length);
      for (const l of u.leaves) out.push(l.azimuth, l.size, l.bud.azimuth, BUD_STATES.indexOf(l.bud.state));
    }
    for (const t of this.tips) out.push(t.id, t.base, t.leaf, t.last, t.order, t.count, t.progress, t.phase.length, t.f, t.veg, t.ending, t.stalks);
    const bytes = new Uint8Array(new Float64Array(out).buffer);
    let h = 0x811c9dc5; // FNV-1a
    for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  // ---- internals -------------------------------------------------------------------------------------------------
  // A tip is an active bud: `base`/`leaf` say which bud it started from (-1 for the seed), `last` is the newest unit of
  // its axis (-1 before it has made one). `progress` counts toward its next unit; the view draws the newest unit that far grown.
  // A new tip starts at progress 1: its first unit is born on the next tick, at no size, and takes one full step to grow.
  // phase: 'veg' makes leafy units, 'bloom' builds a flowering shoot, 'pedicel' makes one flower stalk.
  // ending: >= 0 once the tip has made its last unit; it ends one growth step later, when that unit is full grown.
  _tip(base, leaf, order, phase = 'veg') { return { id: this.nextTip++, base, leaf, last: -1, order, count: 0, progress: 1, phase, f: 0, veg: -1, ending: -1, stalks: -1, done: false }; }

  // One growth step of one tip. Every call either appends one Unit or ends the tip.
  _grow(tip, I) {
    const P = this.params, F = P.flower;
    if (tip.ending >= 0) return this._end(tip, tip.ending);
    if (tip.phase === 'pedicel') { this._unit(tip, I, 'pedicel', F.rayLength, 0).terminal = true; tip.ending = 0; return; }
    if (tip.phase === 'veg' && P.tipFate === 'terminalFlower' && tip.count >= F.after) tip.phase = 'bloom';
    if (tip.phase === 'bloom') return this._bloom(tip, I);
    // vegetative: the book's  A -> I[L][bud]A
    const u = this._unit(tip, I, 'stem', P.segmentLength * Math.pow(P.orderLengthRatio, tip.order), P.leavesPerNode);
    tip.veg = u.id;
    if (P.flowerPosition === 'axillary' && u.index >= F.after) { // the apex is in its flowering state: buds in the leaf axils flower
      const n = u.leaves.length, single = P.inflorescence === 'single';
      for (let j = 0; j < (single ? Math.min(n, F.count) : n); j++) {
        const k = (u.index + j) % n, bud = u.leaves[k].bud; // which bud flowers moves round by one each node
        if (single) bud.state = 'flower';
        else if (u.order < P.maxBranchOrder) { bud.state = 'active'; this.tips.push(this._tip(u.id, k, u.order + 1, 'bloom')); }
      }
    }
    // apical dominance: a bud wakes once its node is far enough behind the tip
    const rule = P.budWakeRule;
    if (rule.type !== 'pruneOnly') {
      let back = rule.type === 'always' ? 0 : Math.max(0, rule.n | 0), t = u;
      while (back > 0 && t && t.from < 0) { t = this.units.get(t.parent); back--; }
      if (t && back === 0) this._wake(t);
    }
  }
  // The flowering shoot, built one unit per growth step (ch. 3.3): a bare stalk, then the inflorescence.
  //   single   one flower at the end                    spike    flowers sitting along the axis (raceme)
  //   umbel    all flower stalks from one node          cluster  short axis, three stalked flowers per node
  _bloom(tip, I) {
    const P = this.params, F = P.flower, kind = P.inflorescence, n = Math.max(1, F.count | 0);
    const stalk = tip.f === 0 && F.scapeLength > 0;
    if (kind === 'single') {
      const u = stalk ? this._unit(tip, I, 'scape', F.scapeLength, 0) : this.units.get(tip.last);
      if (u) { u.terminal = true; this.changes.touched.add(u); }
      tip.ending = P.takeoverBuds; return;
    }
    if (kind === 'umbel') {
      tip.stalks = this._unit(tip, I, 'scape', F.scapeLength, n, true).id; // its rays start once the stalk is full grown
      tip.ending = P.takeoverBuds; return;
    }
    if (tip.f === 0) { tip.f = 1; if (stalk) { this._unit(tip, I, 'scape', F.scapeLength, 0); return; } } // tip.f - 1 = flowers made so far
    const per = kind === 'spike' ? 1 : 3, u = this._unit(tip, I, 'floral', F.spacing, per);
    if (kind === 'spike') for (const l of u.leaves) l.bud.state = 'flower'; else this._stalks(u);
    tip.f += per;
    if (tip.f > n) { u.terminal = true; tip.ending = P.takeoverBuds; }
  }
  // every bud of this node grows one flower stalk
  _stalks(u) { u.leaves.forEach((l, k) => { l.bud.state = 'active'; this.tips.push(this._tip(u.id, k, u.order + 1, 'pedicel')); }); }
  // The tip is used up. `takeover` side buds of its last leafy node carry the axis on, in the same branch order.
  _end(tip, takeover) {
    tip.done = true;
    this.tips = this.tips.filter((t) => t !== tip);
    if (this.units.has(tip.stalks)) this._stalks(this.units.get(tip.stalks));
    const node = this.units.get(tip.veg);
    if (!node || !takeover) return;
    for (let k = node.leaves.length - 1; k >= 0 && takeover > 0; k--) {
      const bud = node.leaves[k].bud;
      if (bud.state !== 'dormant') continue;
      bud.state = 'active'; takeover--;
      this.tips.push(this._tip(node.id, k, tip.order));
    }
    this.changes.touched.add(node);
  }

  // Append one Unit to a tip's axis. `length` and sizes are scaled by the light now; that is all the light ever does.
  // leaves: how many the node carries (0 on a bare stalk; in an inflorescence they are bracts of size 0 that only hold buds).
  _unit(tip, I, kind, length, leaves, spiral = false) {
    const P = this.params, rnd = this.rnd, jit = () => rnd() * 2 - 1;
    const first = tip.last < 0, parent = first ? tip.base : tip.last, veg = kind === 'stem';
    const u = {
      id: this.nextUnit++,
      parent,                          // the unit whose node this one starts from (-1 for the first unit)
      from: first ? tip.leaf : -1,     // which of the parent's buds it grew from; -1 = it continues the parent's axis
      next: -1,                        // the unit that continues this axis
      children: [],                    // every unit starting at this node: `next` and the side shoots
      order: tip.order,                // branch order: 0 for the main axis
      index: tip.count,                // position along its axis
      kind,                            // 'stem' | 'scape' | 'floral' | 'pedicel'
      terminal: false,                 // its tip has turned into a flower
      length: length * byLight(P.light.segLen, I) * (1 + P.jitterSize * jit()),
      r0: P.tipRadius * byLight(P.light.radius, I) * (veg ? 1 : kind === 'scape' ? 0.7 : 0.4),
      radius: 0,
      flowerSize: P.flower.size * byLight(P.light.leafSize, I) * (1 + P.jitterSize * jit()),
      light: I,                        // light intensity at birth
      born: this.time,
      jitter: [P.jitterAngle * jit(), P.jitterAngle * jit()], // turn and pitch, degrees
      leaves: [],
    };
    u.radius = u.r0;
    for (let k = 0; k < leaves; k++) {
      const azimuth = spiral ? (k * P.flower.divergence) % 360 : (k * 360) / leaves; // within the node; the node itself is rolled along the axis
      u.leaves.push({ azimuth, size: veg ? P.leafSize * byLight(P.light.leafSize, I) * (1 + P.jitterSize * jit()) : 0, bud: { state: 'dormant', azimuth } });
    }
    this.units.set(u.id, u);
    if (parent >= 0) {
      const p = this.units.get(parent);
      p.children.push(u.id);
      if (!first) p.next = u.id;
    }
    tip.last = u.id; tip.count++;
    this.changes.born.push(u);
    this._thicken(parent);
    return u;
  }
  // Thickening is the only way a unit ever changes after birth. Walk down from a new unit and stop where nothing changes.
  _thicken(id) {
    const e = this.params.radiusExponent;
    for (let u = this.units.get(id); u; u = this.units.get(u.parent)) {
      let sum = Math.pow(u.r0, e);
      for (const c of u.children) sum += Math.pow(this.units.get(c).radius, e);
      const r = Math.pow(sum, 1 / e);
      if (r <= u.radius) break; // never shrinks, also not after pruning
      u.radius = r; this.changes.touched.add(u);
    }
  }
  // Dormant buds at this node become growing tips, one branch order up. Returns how many woke.
  _wake(u, most = Infinity) {
    if (u.order + 1 > this.params.maxBranchOrder || u.kind !== 'stem') return 0;
    const every = Math.max(1, Math.floor(u.leaves.length / Math.max(1, most))); // when only some may wake, spread them round the stem
    let n = 0;
    u.leaves.forEach((l, k) => {
      if (l.bud.state !== 'dormant' || n >= most || k % every) return;
      l.bud.state = 'active'; n++;
      this.tips.push(this._tip(u.id, k, u.order + 1));
    });
    this.changes.touched.add(u);
    return n;
  }
}
