// Determinism test for the plant generator. Run:  node LoopDemo4/replay-test.mjs
// Records a session of inputs (ticks at varying frame times and intensities, prunes, a parameter change), replays the
// log into a fresh plant and compares structure hashes. Also checks the rules that pruning and growth must keep.
import { Plant, PRESETS, mulberry32 } from './plant.js';
import { Skeleton } from './skeleton.js';

const UNBRANCHED = { ...PRESETS.default, budWakeRule: { type: 'pruneOnly', n: 3 } };
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); if (!ok) failed++; };

// A scripted session. The script's own random numbers stand in for a player; the plant never sees them, only the inputs.
function session(params, seed, script = 7) {
  const rnd = mulberry32(script), p = new Plant(params, seed);
  for (let i = 0; i < 6000; i++) {
    p.tick(1 / 144 + rnd() * 0.04, (Math.sin(i / 90) + 1) / 2);
    if (i % 450 === 449) { const ids = [...p.units.keys()]; p.prune(ids[Math.floor(rnd() * ids.length)]); }
    if (i === 3000) p.set('branchAngle', 55);
  }
  return p;
}
const bonesHash = (p) => {
  const s = new Skeleton([0, 0, 0]); let h = 0;
  for (const u of p.units.values()) { const b = s.add(u, p); for (const v of [...b.p1, ...b.H, ...b.L]) h = (Math.imul(h, 31) + Math.round(v * 1e9)) | 0; }
  return h;
};

for (const [key, params] of Object.entries(PRESETS)) {
  const a = session(params, 42), b = Plant.replay(a.initial, a.seed, a.log);
  check(`${key}: replay gives the same structure`, a.hash() === b.hash(), `${a.hash()} vs ${b.hash()}, ${a.units.size} units, ${a.tips.length} tips, ${a.log.length} inputs`);
  check(`${key}: replay gives the same skeleton`, bonesHash(a) === bonesHash(b));
  const c = Plant.replay(JSON.parse(JSON.stringify(a.initial)), a.seed, JSON.parse(JSON.stringify(a.log)));
  check(`${key}: replay from a saved (JSON) log gives the same structure`, a.hash() === c.hash());
  check(`${key}: another seed gives another plant`, session(params, 43).hash() !== a.hash());
  check(`${key}: another input log gives another plant`, session(params, 42, 8).hash() !== a.hash());

  // seed only jitters: same topology whatever the seed
  const topo = (p) => [...p.units.values()].map((u) => `${u.id}:${u.parent}:${u.from}:${u.order}`).join(' ');
  check(`${key}: the seed changes no branching decision`, topo(session(params, 43)) === topo(a));

  // structural rules
  let ok = true, why = '';
  for (const u of a.units.values()) {
    if (u.parent >= 0 && !a.units.has(u.parent)) { ok = false; why = `unit ${u.id} has no parent`; }
    for (const c2 of u.children) if (!a.units.has(c2)) { ok = false; why = `unit ${u.id} lists a removed child`; }
    if (u.radius < u.r0) { ok = false; why = `unit ${u.id} is thinner than at birth`; }
  }
  for (const t of a.tips) if ((t.last >= 0 && !a.units.has(t.last)) || (t.base >= 0 && !a.units.has(t.base))) { ok = false; why = `tip ${t.id} sits on a removed unit`; }
  check(`${key}: tree is consistent after pruning`, ok, why);
  check(`${key}: random pruning never leaves a plant that cannot grow or flower`, a.tips.length > 0 || [...a.units.values()].some((u) => u.terminal), `${a.units.size} units, ${a.tips.length} tips`);
  check(`${key}: unit cap holds`, a.units.size <= a.params.maxUnits);

  // grown units never change shape except thickening
  const p = new Plant(params, 5);
  for (let i = 0; i < 600; i++) p.tick(1 / 60, 0.2);
  const shape = (u) => JSON.stringify([u.length, u.jitter, u.light, u.leaves.map((l) => [l.azimuth, l.size])]);
  const before = new Map([...p.units.values()].map((u) => [u.id, shape(u)]));
  for (let i = 0; i < 600; i++) p.tick(1 / 60, 1);
  p.prune([...p.units.keys()][12]);
  for (let i = 0; i < 600; i++) p.tick(1 / 60, 0.6);
  check(`${key}: grown units keep their shape`, [...before].every(([id, s]) => !p.units.has(id) || shape(p.units.get(id)) === s));

  if (key !== 'default') continue; // the next three count units on a single unbranched stem, so buds wake only where it is cut
  // prune: removes everything above, wakes the buds at the node below
  const q = new Plant(UNBRANCHED, 5);
  for (let i = 0; i < 480; i++) q.tick(1 / 60, 0.5);
  const n0 = q.units.size, target = [...q.units.values()][5], node = q.units.get(target.parent);
  const gone = q.prune(target.id);
  check(`${key}: prune removes the unit and everything above it`, gone === n0 - 5 && q.units.size === 5 && !q.units.has(target.id), `${gone} removed, ${q.units.size} left`);
  check(`${key}: prune wakes the buds of the node below`, node.leaves.every((l) => l.bud.state === 'active') && q.tips.length === node.leaves.length && q.tips.every((t) => t.base === node.id));
  check(`${key}: the first unit cannot be removed`, (q.prune(0), q.units.has(0)));
}

// growth rate is fixed and shared: the same seconds of light give the same number of units at any intensity and tip count
{
  const count = (I, cuts) => { const p = new Plant(UNBRANCHED, 1); for (let i = 0; i < 1200; i++) { p.tick(1 / 60, I); if (cuts && i === 300) p.prune(3); } return p; };
  const lo = count(0, false), hi = count(1, false), cut = count(0.5, true);
  check('fixed units per second at any intensity', lo.units.size === hi.units.size, `${lo.units.size} vs ${hi.units.size} units in 20 s`);
  const grownAfterCut = cut.nextUnit - 1, grownUncut = lo.nextUnit - 1;
  check('units per second are shared between tips', Math.abs(grownAfterCut - grownUncut) <= 2, `${grownAfterCut} units made with two tips vs ${grownUncut} with one`);
}

// the unit cap, on the species that branches hardest
{
  const p = new Plant(PRESETS.tree, 1);
  for (let i = 0; i < 60 * 900; i++) p.tick(1 / 60, 0.5);
  check('unit cap stops growth at maxUnits', p.units.size === p.params.maxUnits, `${p.units.size} units, ${p.tips.length} tips after 900 s`);
  check('replay matches at the cap', Plant.replay(p.initial, p.seed, p.log).hash() === p.hash());
}
// flowering: the bulb plant's tip ends in an umbel and growth stops by itself
{
  const p = new Plant(PRESETS.bulb, 1);
  for (let i = 0; i < 60 * 200; i++) p.tick(1 / 60, 0.5);
  const flowers = [...p.units.values()].filter((u) => u.terminal).length;
  check('bulb plant ends in an umbel', flowers === p.params.flower.count && p.tips.length === 0, `${flowers} flowers, ${p.tips.length} tips left, ${p.units.size} units`);
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
