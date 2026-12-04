// Loop Demo 4, SKELETON layer: the turtle interpretation of the unit tree (The Algorithmic Beauty of Plants, ch. 1.5).
// Each unit gets a start point p0, an end point p1 (its node) and the turtle frame it was drawn with: H heading along the
// stem, L to the left, U up, with H x L = U. Plain arrays, no three.js. A unit's bone is worked out once, when it is
// born, and never again: grown units do not change shape.

const RAD = Math.PI / 180;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, ka, b, kb) => [a[0] * ka + b[0] * kb, a[1] * ka + b[1] * kb, a[2] * ka + b[2] * kb];
// rotate v about unit axis k by angle a (Rodrigues)
function rot(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a), kv = cross(k, v), d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
}
// The direction at this azimuth (degrees) around the stem, in the frame of a bone: where a leaf or bud points away from it.
export function radial(bone, azimuth, out = [0, 0, 0]) {
  const c = Math.cos(azimuth * RAD), s = Math.sin(azimuth * RAD), L = bone.L, U = bone.U;
  out[0] = L[0] * c + U[0] * s; out[1] = L[1] * c + U[1] * s; out[2] = L[2] * c + U[2] * s;
  return out;
}

export class Skeleton {
  // floor: the height nothing grows below; a stem that reaches it trails along it
  constructor(origin = [0, 0, 0], floor = -Infinity) { this.origin = origin; this.floor = floor; this.bones = new Map(); this.top = origin[1]; }

  // Bring the skeleton up to date with the plant's changes since the last clearChanges().
  sync(plant) {
    const ch = plant.changes;
    if (ch.structure) { // pruned: drop the bones of removed units and measure the height again
      for (const u of ch.removed) this.bones.delete(u.id);
      this.top = this.origin[1];
      for (const b of this.bones.values()) if (b.p1[1] > this.top) this.top = b.p1[1];
    }
    for (const u of ch.born) if (plant.units.has(u.id)) this.add(u, plant);
  }

  add(u, plant) {
    const P = plant.params, pb = this.bones.get(u.parent);
    let H, L, U, p0;
    if (!pb) { // the first unit: straight up out of the soil
      H = [0, 1, 0]; L = [1, 0, 0]; p0 = this.origin;
    } else if (u.from < 0) { // continues its axis: the next node is rolled by the divergence angle, "/(d)" in the book
      H = pb.H; L = rot(pb.L, H, (u.kind === 'floral' ? P.flower.divergence : P.divergenceAngle) * RAD); p0 = pb.p1;
    } else { // a side shoot from a bud: pitched away from the stem by the branching angle, in the direction the bud faces
      const pu = plant.units.get(u.parent), R = radial(pb, pu.leaves[u.from].bud.azimuth), n = pu.leaves.length;
      // flower stalks spread by the ray angle; in an umbel the inner ones stand steeper, as in Vogel's disc (ch. 4.1): angle ~ sqrt(k)
      const a = (u.kind === 'pedicel' ? P.flower.rayAngle * (n > 3 ? Math.sqrt((u.from + 0.5) / n) : 1) : P.branchAngle) * RAD;
      H = norm(mix(pb.H, Math.cos(a), R, Math.sin(a)));
      L = norm(cross(pb.H, R)); // square to the plane of the fork, so its first leaves spread sideways
      p0 = pb.p1;
    }
    U = cross(H, L);
    // cosmetic jitter: a small turn about U and pitch about L
    H = rot(H, U, u.jitter[0] * RAD); L = rot(L, U, u.jitter[0] * RAD);
    H = rot(H, L, u.jitter[1] * RAD);
    // tropism (ch. 2, p. 58): bend toward T by strength x |H x T|
    const tr = P.tropism, T = norm([tr.x, tr.y, tr.z]), axis = cross(H, T), s = len(axis);
    if (s > 1e-6 && tr.strength && u.kind === 'stem') { // flowering shoots keep their line
      const k = [axis[0] / s, axis[1] / s, axis[2] / s], a = tr.strength * s;
      H = rot(H, k, a); L = rot(L, k, a);
    }
    if (p0[1] + H[1] * u.length < this.floor) { // would dip under the floor: level out and trail along it
      const flat = Math.hypot(H[0], H[2]) > 1e-3 ? [H[0], 0, H[2]] : [L[0], 0, L[2]];
      const y = Math.min(0, Math.max(-0.99, (this.floor - p0[1]) / u.length)), k = Math.sqrt(1 - y * y) / (len(flat) || 1);
      H = [flat[0] * k, y, flat[2] * k];
    }
    H = norm(H); L = norm(mix(L, 1, H, -(L[0] * H[0] + L[1] * H[1] + L[2] * H[2]))); U = cross(H, L);
    const bone = { p0, p1: mix(p0, 1, H, u.length), H, L, U };
    this.bones.set(u.id, bone);
    if (bone.p1[1] > this.top) this.top = bone.p1[1];
    return bone;
  }
}
