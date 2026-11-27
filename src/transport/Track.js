import * as THREE from 'three';

/**
 * Track geometry shared by the railroad and the trains (Part 18), free of rendering so Node tests can run it:
 * RailLine (a line sampled every ~2 m with at(s), nearest(x, z)), composite() to join pieces of lines into one
 * route, and curveLimits() for the speed allowed on each sample.
 */
/** Standard-gauge track dimensions (metres). */
export const TRACK = { gauge: 1.435, ballastTop: 0.26, tieHeight: 0.16, railHeight: 0.15 };
/** Rail-top height above the carved bed. */
export const RAIL_TOP = TRACK.ballastTop + TRACK.tieHeight + TRACK.railHeight;

/** A line sampled every ~2 m. at(s) gives the rail-top centre point and the unit direction at arc length s. */
export class RailLine {
  constructor(id, points, top = RAIL_TOP) {
    this.id = id;
    const n = points.length / 3;
    this.xs = new Float32Array(n); this.ys = new Float32Array(n); this.zs = new Float32Array(n); this.s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.xs[i] = points[i * 3]; this.ys[i] = points[i * 3 + 1] + top; this.zs[i] = points[i * 3 + 2];
      if (i) this.s[i] = this.s[i - 1] + Math.hypot(this.xs[i] - this.xs[i - 1], this.ys[i] - this.ys[i - 1], this.zs[i] - this.zs[i - 1]);
    }
    this.length = this.s[n - 1]; this.n = n;
  }
  _seg(s) {
    if (s <= 0) return 0;
    if (s >= this.length) return this.n - 2;
    let lo = 0, hi = this.n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= s) lo = m; else hi = m; }
    return lo;
  }
  /** Point at arc length s (clamped; extrapolates past the ends along the end direction). */
  at(s, out = new THREE.Vector3(), dir = null) {
    const i = this._seg(s), a = this.s[i], b = this.s[i + 1], t = (s - a) / (b - a || 1);
    const dx = this.xs[i + 1] - this.xs[i], dy = this.ys[i + 1] - this.ys[i], dz = this.zs[i + 1] - this.zs[i], l = Math.hypot(dx, dy, dz) || 1;
    out.set(this.xs[i] + dx * t, this.ys[i] + dy * t, this.zs[i] + dz * t);
    if (dir) dir.set(dx / l, dy / l, dz / l);
    return out;
  }
  /** Arc length of the sample nearest (x, z), and its distance. */
  nearest(x, z) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.n; i++) { const d = (this.xs[i] - x) ** 2 + (this.zs[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return { s: this.s[best], distance: Math.sqrt(bd), index: best };
  }
}


const _p = new THREE.Vector3();

/** Joins pieces of lines into one path: [{ line, from, to }] (from > to runs backwards). Records line id and s per sample. */
export function composite(pieces) {
  const pts = [], ids = [], ss = [];
  for (const { line, from, to } of pieces) {
    const dir = to >= from ? 1 : -1, P = [];
    P.push(from);
    for (let i = 0; i < line.n; i++) { const s = line.s[i]; if ((dir > 0 && s > from + 0.5 && s < to - 0.5) || (dir < 0 && s < from - 0.5 && s > to + 0.5)) P.push(s); }
    P.push(to);
    if (dir < 0) P.sort((a, b) => b - a); else P.sort((a, b) => a - b);
    for (const s of P) {
      line.at(s, _p);
      const k = pts.length / 3;
      if (k && Math.hypot(pts[(k - 1) * 3] - _p.x, pts[(k - 1) * 3 + 2] - _p.z) < 0.6) continue;
      pts.push(_p.x, _p.y, _p.z); ids.push(line.id); ss.push(s);
    }
  }
  const path = new RailLine('route', Float32Array.from(pts), 0);
  path.lineIds = ids; path.lineS = ss;
  return path;
}


/** Curve speed limits per path sample: v = √(a·R), R from three samples 6 m apart, clamped to [minV, maxV]. */
export function curveLimits(P, lateral = 0.9, maxV = 13, minV = 4) {
  const out = new Float32Array(P.n).fill(maxV);
  for (let i = 3; i < P.n - 3; i++) {
    const ax = P.xs[i - 3], az = P.zs[i - 3], bx = P.xs[i], bz = P.zs[i], cx = P.xs[i + 3], cz = P.zs[i + 3];
    const A = Math.hypot(bx - ax, bz - az), B = Math.hypot(cx - bx, cz - bz), C = Math.hypot(cx - ax, cz - az);
    const area = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
    const R = area > 1e-3 ? (A * B * C) / (4 * area) : 1e6;
    out[i] = Math.max(minV, Math.min(maxV, Math.sqrt(lateral * R)));
  }
  return out;
}
