// 3D-Modelle: mittelalterliche Gebäude, Räuber, Bäume, Tiere, Requisiten
import * as THREE from 'three';
import { regionUV } from './textures.js';

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color();
const hash3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };

// Sammelt viele Teilgeometrien in einer einzigen Geometrie (ein Draw-Call)
export class GB {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; }
  add(geo, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const m = o.m || null, nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
    const P = g.attributes.position, Nn = g.attributes.normal, U = g.attributes.uv;
    const r = regionUV(o.reg || 'plain');
    const jit = o.jitter || 0, colFn = typeof o.col === 'function' ? o.col : null;
    if (!colFn) _c.set(o.col === undefined ? 0xffffff : o.col);
    const flip = o.flipU;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i);
      if (jit) { const x = _v.x, y = _v.y, z = _v.z; _v.x += (hash3(x, y, z) - 0.5) * jit; _v.y += (hash3(y, z, x) - 0.5) * jit; _v.z += (hash3(z, x, y) - 0.5) * jit; }
      if (colFn) colFn(_v, _c);
      if (m) _v.applyMatrix4(m);
      this.p.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(Nn, i); if (nm) _n.applyMatrix3(nm).normalize();
      this.n.push(_n.x, _n.y, _n.z);
      let u = U ? U.getX(i) : 0.5, v = U ? U.getY(i) : 0.5;
      if (flip) u = 1 - u;
      this.uv.push(r.u0 + u * (r.u1 - r.u0), r.v0 + v * (r.v1 - r.v0));
      this.c.push(_c.r, _c.g, _c.b);
    }
    if (jit) this._needNormals = true;
    return this;
  }
  build(recomputeNormals) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (recomputeNormals) { const m = mergeByPos(g); return m; }
    g.computeBoundingSphere();
    return g;
  }
}
// Normalen weich berechnen, auch wenn die Geometrie nicht indiziert ist (für Laub, Felsen)
function mergeByPos(g) {
  const P = g.attributes.position, N = g.attributes.normal, map = new Map(), acc = [];
  const key = (i) => `${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
    fn.subVectors(c, b).cross(a.clone().sub(b));
    for (let k = 0; k < 3; k++) { const kk = key(i + k); let s = map.get(kk); if (!s) { s = new THREE.Vector3(); map.set(kk, s); } s.add(fn); acc[i + k] = s; }
  }
  for (let i = 0; i < P.count; i++) { const s = acc[i].clone().normalize(); N.setXYZ(i, s.x, s.y, s.z); }
  N.needsUpdate = true; g.computeBoundingSphere();
  return g;
}

const M = () => new THREE.Matrix4();
const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const TRS = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const plane = (w, h) => new THREE.PlaneGeometry(w, h);
const cyl = (rt, rb, h, s = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, s, 1, open);

function tri(a, b, c, ua, ub, uc) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([...ua, ...ub, ...uc], 2));
  g.computeVertexNormals();
  return g;
}
// Vorder- und Rückseite aus derselben Fläche (für Fahnen und Segel)
function twoSided(geo) {
  const a = geo.index ? geo.toNonIndexed() : geo.clone();
  const b = a.clone(), P = b.attributes.position, N = b.attributes.normal;
  for (let i = 0; i < P.count; i += 3) {
    for (const at of [P, N, b.attributes.uv]) { const t = [at.getX(i + 1), at.getY(i + 1), at.itemSize > 2 ? at.getZ(i + 1) : 0]; if (at.itemSize > 2) { at.setXYZ(i + 1, at.getX(i + 2), at.getY(i + 2), at.getZ(i + 2)); at.setXYZ(i + 2, t[0], t[1], t[2]); } else { at.setXY(i + 1, at.getX(i + 2), at.getY(i + 2)); at.setXY(i + 2, t[0], t[1]); } }
  }
  for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
  return [a, b];
}
const lighten = (hex, t) => new THREE.Color(hex).lerp(new THREE.Color(0xffffff), t);
const darken = (hex, t) => new THREE.Color(hex).lerp(new THREE.Color(0x000000), t);

// Satteldach mit First entlang x
function gableRoof(gb, cx, cz, W, D, yEave, RH, col, reg = 'roof') {
  const ov = 0.018, halfD = D / 2 + ov, rise = RH + 0.012;
  const len = Math.hypot(halfD, rise), ang = Math.atan2(rise, halfD);
  [1, -1].forEach((s) => {
    gb.add(box(W + 0.035, 0.013, len), { m: TRS(cx, yEave - 0.006 + rise / 2, cz + s * halfD / 2, s * ang, 0, 0), reg, col });
  });
  gb.add(cyl(0.009, 0.009, W + 0.04, 8), { m: TRS(cx, yEave + rise - 0.002, cz, 0, 0, Math.PI / 2), reg: 'plain', col: darken(col, 0.45) });
}
function walls(gb, cx, y0, cz, W, H, D, regLong = 'wall', regSide = 'wallside', col = 0xffffff) {
  gb.add(plane(W, H), { m: T(cx, y0 + H / 2, cz + D / 2), reg: regLong, col });
  gb.add(plane(W, H), { m: TRS(cx, y0 + H / 2, cz - D / 2, 0, Math.PI, 0), reg: regLong, col });
  gb.add(plane(D, H), { m: TRS(cx + W / 2, y0 + H / 2, cz, 0, Math.PI / 2, 0), reg: regSide, col });
  gb.add(plane(D, H), { m: TRS(cx - W / 2, y0 + H / 2, cz, 0, -Math.PI / 2, 0), reg: regSide, col });
}
function gables(gb, cx, cz, W, D, y, RH, reg = 'gable', col = 0xffffff) {
  [1, -1].forEach((s) => {
    const x = cx + s * W / 2;
    const a = [x, y, cz - s * D / 2], b = [x, y, cz + s * D / 2], c = [x, y + RH, cz];
    gb.add(tri(a, b, c, [0, 0], [1, 0], [0.5, 1]), { reg, col });
  });
}
function flag(gb, x, y0, z, h, col) {
  gb.add(cyl(0.0035, 0.0045, h, 6), { m: T(x, y0 + h / 2, z), reg: 'plain', col: 0x3b2a1a });
  // leicht gewellte Fahne
  const g = new THREE.PlaneGeometry(0.075, 0.042, 6, 1), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { const px = P.getX(i); P.setZ(i, Math.sin((px + 0.0375) * 60) * 0.006); }
  g.computeVertexNormals();
  const [f1, f2] = twoSided(g);
  gb.add(f1, { m: T(x + 0.0375, y0 + h - 0.024, z), reg: 'cloth', col });
  gb.add(f2, { m: T(x + 0.0375, y0 + h - 0.024, z), reg: 'cloth', col: darken(col, 0.2) });
}

// ---------------- Hütte: Fachwerkhaus ----------------
export function hutGeometry(color) {
  const gb = new GB();
  const W = 0.2, D = 0.145, H = 0.112, F = 0.022, RH = 0.1;
  gb.add(cyl(0.158, 0.162, 0.014, 28), { m: T(0, 0.007, 0), reg: 'cobble', col: lighten(color, 0.25) });
  gb.add(box(W + 0.016, F, D + 0.016), { m: T(0, F / 2 + 0.01, 0), reg: 'stone', col: 0xd8d0c4 });
  walls(gb, 0, F + 0.01, 0, W, H, D);
  gables(gb, 0, 0, W, D, F + 0.01 + H, RH);
  gableRoof(gb, 0, 0, W, D, F + 0.01 + H, RH, color);
  // Schornstein
  gb.add(box(0.028, 0.1, 0.028), { m: T(0.052, F + H + RH * 0.75, -0.032), reg: 'stone', col: 0xb8aa98 });
  gb.add(box(0.034, 0.01, 0.034), { m: T(0.052, F + H + RH * 0.75 + 0.052, -0.032), reg: 'stone', col: 0x8e8270 });
  // Tür und Vordach
  gb.add(plane(0.036, 0.06), { m: T(-0.045, F + 0.01 + 0.03, D / 2 + 0.002), reg: 'door' });
  gb.add(box(0.05, 0.005, 0.02), { m: TRS(-0.045, F + 0.01 + 0.066, D / 2 + 0.01, 0.35, 0, 0), reg: 'plank', col: 0x7a5232 });
  // Fass und Holzstapel neben dem Haus
  gb.add(cyl(0.012, 0.012, 0.026, 10), { m: T(0.085, 0.027, D / 2 + 0.03), reg: 'plank', col: 0x8a5a2b });
  for (let i = 0; i < 3; i++) gb.add(cyl(0.006, 0.006, 0.05, 6), { m: TRS(-W / 2 - 0.012, 0.02 + i * 0.011, -0.02 + (i % 2) * 0.006, Math.PI / 2, 0, 0), reg: 'plain', col: 0x7b5030 });
  flag(gb, -W / 2 - 0.025, 0.014, -D / 2 - 0.02, 0.3, color);
  return gb.build();
}

// ---------------- Turm: kleine Burg mit Rundturm ----------------
export function towerGeometry(color) {
  const gb = new GB();
  gb.add(cyl(0.2, 0.205, 0.016, 32), { m: T(0, 0.008, 0), reg: 'cobble', col: lighten(color, 0.25) });
  // Halle
  const hx = -0.06, hz = 0.035, W = 0.16, D = 0.12, H = 0.15, y0 = 0.016, RH = 0.085;
  gb.add(box(W + 0.012, 0.02, D + 0.012), { m: T(hx, y0 + 0.01, hz), reg: 'stone', col: 0xa89c8a });
  walls(gb, hx, y0 + 0.02, hz, W, H, D, 'stone', 'stone', 0xe6ded0);
  gables(gb, hx, hz, W, D, y0 + 0.02 + H, RH, 'stone', 0xe6ded0);
  gableRoof(gb, hx, hz, W, D, y0 + 0.02 + H, RH, color);
  gb.add(plane(0.042, 0.072), { m: T(hx - 0.02, y0 + 0.02 + 0.036, hz + D / 2 + 0.002), reg: 'door' });
  [[hx + 0.035, 0.13], [hx - 0.06, 0.13]].forEach(([x, y]) => gb.add(plane(0.022, 0.032), { m: T(x, y0 + y, hz + D / 2 + 0.002), reg: 'window' }));
  // Rundturm
  const tx = 0.065, tz = -0.035, r = 0.07, th = 0.36;
  gb.add(cyl(r, r + 0.008, th, 20), { m: T(tx, y0 + th / 2, tz), reg: 'stone', col: 0xece4d6 });
  gb.add(cyl(r + 0.016, r, 0.03, 20), { m: T(tx, y0 + th + 0.015, tz), reg: 'stone', col: 0xc9bfae });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    gb.add(box(0.026, 0.03, 0.018), { m: TRS(tx + Math.cos(a) * (r + 0.008), y0 + th + 0.045, tz + Math.sin(a) * (r + 0.008), 0, -a + Math.PI / 2, 0), reg: 'stone', col: 0xd5ccbc });
  }
  gb.add(new THREE.ConeGeometry(r + 0.012, 0.18, 20, 1, true), { m: T(tx, y0 + th + 0.03 + 0.09, tz), reg: 'roof', col: color });
  [0.12, 0.24].forEach((y) => gb.add(plane(0.016, 0.04), { m: T(tx, y0 + y, tz + r + 0.004), reg: 'window' }));
  gb.add(plane(0.016, 0.04), { m: TRS(tx + r + 0.004, y0 + 0.2, tz, 0, Math.PI / 2, 0), reg: 'window' });
  flag(gb, tx, y0 + th + 0.03 + 0.17, tz, 0.11, color);
  // Mauerstück mit Zinnen
  gb.add(box(0.05, 0.1, 0.03), { m: T(tx + 0.01, y0 + 0.05, tz + r + 0.03), reg: 'stone', col: 0xd8d0c0 });
  for (let i = 0; i < 2; i++) gb.add(box(0.014, 0.018, 0.03), { m: T(tx - 0.005 + i * 0.03, y0 + 0.109, tz + r + 0.03), reg: 'stone', col: 0xd0c6b4 });
  return gb.build();
}

// ---------------- Pfad: Bohlenweg (Länge 1 entlang x, wird skaliert) ----------------
export function roadGeometry(color) {
  const gb = new GB();
  gb.add(box(1, 0.022, 0.12), { m: T(0, 0.011, 0), reg: 'stone', col: 0x8a847a });
  gb.add(box(0.975, 0.024, 0.09), { m: T(0, 0.034, 0), reg: 'plank', col: lighten(color, 0.05) });
  return gb.build();
}

// ---------------- Räuber ----------------
export function robberParts() {
  const gb = new GB();
  const cloak = 0x2a2c33, dark = 0x121316;
  const prof = [[0.0, 0], [0.118, 0], [0.122, 0.012], [0.108, 0.05], [0.094, 0.12], [0.083, 0.2], [0.078, 0.27], [0.082, 0.305], [0.072, 0.33], [0.048, 0.348], [0.0, 0.352]].map(([x, y]) => new THREE.Vector2(x, y));
  const lathe = new THREE.LatheGeometry(prof, 22);
  // Faltenwurf
  { const P = lathe.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), y = P.getY(i); const a = Math.atan2(z, x); const f = 1 + Math.sin(a * 7) * 0.05 * (1 - y / 0.36); P.setX(i, x * f); P.setZ(i, z * f); } lathe.computeVertexNormals(); }
  gb.add(lathe, { reg: 'cloth', col: (v, c) => c.set(cloak).lerp(new THREE.Color(0x45485a), Math.max(0, 0.5 - v.y * 1.5) * 0.5) });
  // Schulterumhang in dunklem Weinrot
  const cape = new THREE.LatheGeometry([[0.104, 0.205], [0.096, 0.25], [0.088, 0.3], [0.082, 0.33], [0.06, 0.352], [0.03, 0.362]].map(([x, y]) => new THREE.Vector2(x, y)), 22);
  { const P = cape.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), y = P.getY(i); const a = Math.atan2(z, x); const f = 1 + Math.sin(a * 9) * 0.06 * (0.36 - y) * 6; P.setX(i, x * f); P.setZ(i, z * f); } cape.computeVertexNormals(); }
  gb.add(cape, { reg: 'cloth', col: 0x4a2420 });
  // Kapuze mit Spitze nach hinten
  const hood = new THREE.LatheGeometry([[0.0, 0.0], [0.05, 0.006], [0.063, 0.03], [0.066, 0.058], [0.06, 0.088], [0.045, 0.112], [0.024, 0.13], [0.0, 0.138]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
  gb.add(hood, { m: TRS(0, 0.335, -0.008, -0.12, 0, 0, 1, 1, 1.12), reg: 'cloth', col: 0x2f2a2e });
  gb.add(new THREE.ConeGeometry(0.03, 0.09, 10), { m: TRS(0, 0.455, -0.055, -1.0, 0, 0), reg: 'cloth', col: 0x2f2a2e });
  gb.add(new THREE.SphereGeometry(0.046, 14, 10), { m: TRS(0, 0.39, 0.05, 0, 0, 0, 0.8, 0.92, 0.55), reg: 'plain', col: dark });
  // Halstuch über Mund und Nase
  gb.add(new THREE.SphereGeometry(0.04, 12, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), { m: TRS(0, 0.388, 0.056, 0, 0, 0, 0.86, 0.78, 0.55), reg: 'cloth', col: 0x5a1c18 });
  // Wanderstab
  gb.add(cyl(0.007, 0.009, 0.52, 7), { m: TRS(-0.066, 0.26, 0.07, 0.05, 0, 0.06), reg: 'plank', col: 0x5a3a1e });
  // Arme
  [1, -1].forEach((s) => {
    const a = new THREE.Vector3(s * 0.072, 0.305, 0), b = new THREE.Vector3(s * 0.062, 0.185, 0.068);
    const mid = a.clone().add(b).multiplyScalar(0.5), dir = b.clone().sub(a), len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    gb.add(cyl(0.024, 0.02, len, 10), { m: new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)), reg: 'cloth', col: cloak });
    gb.add(new THREE.SphereGeometry(0.017, 8, 6), { m: T(b.x, b.y - 0.01, b.z + 0.004), reg: 'plain', col: 0x6b4a35 });
  });
  // Gürtel
  gb.add(new THREE.TorusGeometry(0.081, 0.007, 6, 24), { m: TRS(0, 0.205, 0, Math.PI / 2, 0, 0), reg: 'plain', col: 0x5a3b1e });
  gb.add(box(0.018, 0.016, 0.006), { m: T(0, 0.205, 0.086), reg: 'plain', col: 0xc9a24a });
  // Dolch in der rechten Hand
  gb.add(box(0.006, 0.075, 0.016), { m: TRS(0.064, 0.13, 0.08, 0.25, 0, 0), reg: 'plain', col: 0xd5dae2 });
  gb.add(box(0.03, 0.006, 0.008), { m: T(0.062, 0.168, 0.07), reg: 'plain', col: 0x8a7a40 });
  // Beutesack
  gb.add(new THREE.SphereGeometry(0.06, 12, 10), { m: TRS(-0.06, 0.24, -0.085, 0, 0, 0.3, 1, 1.15, 0.9), reg: 'cloth', col: 0x9a7848, jitter: 0.008 });
  gb.add(cyl(0.012, 0.018, 0.03, 8), { m: TRS(-0.045, 0.31, -0.08, 0, 0, 0.3), reg: 'cloth', col: 0x7a5a30 });
  const body = gb.build();
  const eyes = new THREE.BufferGeometry();
  {
    const g1 = new THREE.SphereGeometry(0.0075, 8, 6).translate(-0.015, 0.404, 0.074);
    const g2 = new THREE.SphereGeometry(0.0075, 8, 6).translate(0.015, 0.404, 0.074);
    const gg = new GB(); gg.add(g1); gg.add(g2);
    return { body, eyes: gg.build() };
  }
}

// ---------------- Natur ----------------
export function coniferGeometry() {
  const gb = new GB();
  gb.add(cyl(0.008, 0.015, 0.09, 6), { m: T(0, 0.045, 0), col: 0x4a321c });
  const dark = new THREE.Color(0x173a1f), light = new THREE.Color(0x4a7a3c);
  // 5 Etagen, unten breit und dunkel (Eigenschatten), Spitzen der Zweige heller
  const layers = [[0.086, 0.1, 0.085], [0.072, 0.095, 0.125], [0.058, 0.09, 0.162], [0.043, 0.08, 0.197], [0.027, 0.07, 0.232]];
  layers.forEach(([r, h, y], i) => gb.add(new THREE.ConeGeometry(r, h, 9, 2), { m: TRS(0, y, 0, 0, i * 1.3, 0), jitter: 0.011, col: (v, c) => {
    const rim = 1 - (v.y + h / 2) / h; // 1 = untere Außenkante der Etage
    c.copy(dark).lerp(light, Math.min(1, 0.12 + i * 0.1 + rim * 0.38));
  } }));
  return gb.build(true);
}
export function leafTreeGeometry() {
  const gb = new GB();
  gb.add(cyl(0.008, 0.015, 0.12, 6), { m: T(0, 0.06, 0), col: 0x4f3720 });
  gb.add(cyl(0.004, 0.006, 0.06, 5), { m: TRS(0.016, 0.1, 0, 0, 0, -0.7), col: 0x4f3720 });
  gb.add(cyl(0.004, 0.006, 0.055, 5), { m: TRS(-0.014, 0.105, 0.006, 0.3, 0, 0.75), col: 0x4f3720 });
  const dark = new THREE.Color(0x214a1c), light = new THREE.Color(0x86ae4e);
  // Blätterbüschel als Kuppel; unten und innen dunkler (Eigenschatten)
  const clumps = [[0, 0.165, 0, 0.058], [0.05, 0.135, 0.01, 0.045], [-0.045, 0.14, -0.02, 0.047], [0.01, 0.135, -0.05, 0.043], [-0.012, 0.13, 0.048, 0.044], [0.03, 0.19, 0.025, 0.04], [-0.028, 0.195, -0.01, 0.038]];
  clumps.forEach(([x, y, z, r]) => gb.add(new THREE.IcosahedronGeometry(r, 1), { m: T(x, y, z), jitter: r * 0.4, col: (v, c) => {
    const up = v.y / r, out = (v.x * x + v.z * z) / (r * Math.hypot(x, z) + 1e-4);
    c.copy(dark).lerp(light, Math.max(0, Math.min(1, 0.3 + up * 0.32 + (y - 0.13) * 3.5 + Math.max(0, out) * 0.12)));
  } }));
  return gb.build(true);
}
export function bushGeometry() {
  const gb = new GB();
  const dark = new THREE.Color(0x2c561f), light = new THREE.Color(0x8cb655);
  [[0, 0.026, 0, 0.034], [0.03, 0.02, 0.012, 0.026], [-0.026, 0.019, -0.01, 0.027], [0.006, 0.018, -0.03, 0.022], [-0.008, 0.04, 0.012, 0.022]].forEach(([x, y, z, r]) =>
    gb.add(new THREE.IcosahedronGeometry(r, 1), { m: T(x, y, z), jitter: r * 0.35, col: (v, c) => c.copy(dark).lerp(light, Math.max(0, Math.min(1, 0.4 + v.y / r * 0.45 + (y - 0.02) * 6))) }));
  return gb.build(true);
}
export function sheepGeometry() {
  const gb = new GB();
  gb.add(new THREE.IcosahedronGeometry(0.034, 1), { m: TRS(0, 0.05, 0, 0, 0, 0, 1.4, 0.95, 1), jitter: 0.007, col: (v, c) => c.set(0xf4efe2).lerp(new THREE.Color(0xc9c2b0), Math.max(0, -v.y / 0.034) * 0.6) });
  gb.add(new THREE.SphereGeometry(0.017, 10, 8), { m: TRS(0.052, 0.062, 0, 0, 0, -0.3, 1.3, 1, 0.95), col: 0x2e2a26 });
  [1, -1].forEach((s) => gb.add(box(0.012, 0.004, 0.006), { m: TRS(0.045, 0.072, s * 0.016, 0, 0, s * 0.3), col: 0x2e2a26 }));
  [[0.026, 0.016], [0.026, -0.016], [-0.026, 0.016], [-0.026, -0.016]].forEach(([x, z]) => gb.add(cyl(0.0055, 0.005, 0.034, 5), { m: T(x, 0.017, z), col: 0x2b2622 }));
  return gb.build(true);
}
export function rockGeometry() {
  const gb = new GB();
  gb.add(new THREE.IcosahedronGeometry(0.04, 1), { m: TRS(0, 0.012, 0, 0, 0, 0, 1.1, 0.62, 1), jitter: 0.022, col: (v, c) => c.set(0x7d7a74).lerp(new THREE.Color(0xb3aea4), Math.max(0, Math.min(1, 0.5 + v.y * 12))) });
  return gb.build(true);
}
// Grasbüschel (Dünengras, Weidegras): schmale, nach außen geneigte Halme
export function tuftGeometry() {
  const gb = new GB();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.39996, lean = 0.25 + hash3(i, 1, 2) * 0.45, h = 0.05 + hash3(i, 3, 4) * 0.045;
    const blade = new THREE.ConeGeometry(0.0045, h, 3, 1, true);
    gb.add(blade, { m: TRS(Math.cos(a) * 0.008, h / 2 - 0.004, Math.sin(a) * 0.008, Math.sin(a) * lean, 0, -Math.cos(a) * lean), col: (v, c) => c.set(0x5d7a33).lerp(new THREE.Color(0xc9c07a), Math.max(0, Math.min(1, (v.y + h / 2) / h))) });
  }
  return gb.build(true);
}
// Treibholz: ausgebleichter, krummer Ast
export function driftwoodGeometry() {
  const gb = new GB();
  gb.add(cyl(0.007, 0.011, 0.16, 6), { m: TRS(0, 0.008, 0, 0, 0, Math.PI / 2 + 0.06), jitter: 0.004, col: 0xa39784 });
  gb.add(cyl(0.004, 0.006, 0.06, 5), { m: TRS(0.035, 0.012, 0.018, 0.9, 0.4, Math.PI / 2), col: 0x968a77 });
  return gb.build(true);
}
export function bricksGeometry() {
  const gb = new GB();
  gb.add(box(0.075, 0.01, 0.055), { m: T(0, 0.005, 0), reg: 'plank', col: 0x8a6440 });
  for (let l = 0; l < 3; l++) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    if (l === 2 && i === 2) continue;
    gb.add(box(0.022, 0.012, 0.024), { m: T(-0.024 + i * 0.024, 0.016 + l * 0.0125, -0.013 + j * 0.026), reg: 'stone', col: new THREE.Color(0xc0562e).offsetHSL(0, 0, (Math.sin(i * 7 + j * 3 + l) * 0.04)) });
  }
  return gb.build();
}
export function hayGeometry() {
  const gb = new GB();
  gb.add(cyl(0.026, 0.026, 0.036, 14), { m: TRS(0, 0.026, 0, Math.PI / 2, 0, 0), reg: 'thatch', col: 0xffffff });
  return gb.build();
}
export function boatGeometry() {
  const gb = new GB();
  gb.add(new THREE.SphereGeometry(0.05, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), { m: TRS(0, 0.018, 0, 0, 0, 0, 2.3, 0.75, 0.95), reg: 'plank', col: 0x7a5232 });
  gb.add(new THREE.CircleGeometry(0.05, 12).rotateX(-Math.PI / 2), { m: TRS(0, 0.016, 0, 0, 0, 0, 2.2, 1, 0.9), reg: 'plank', col: 0x9c7046 });
  gb.add(box(0.012, 0.006, 0.08), { m: T(0.02, 0.02, 0), reg: 'plank', col: 0x6b4626 });
  gb.add(cyl(0.003, 0.004, 0.16, 6), { m: T(-0.01, 0.095, 0), col: 0x5a3a1e });
  const sail = new THREE.PlaneGeometry(0.09, 0.11, 4, 1); { const P = sail.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, Math.sin((P.getX(i) + 0.045) / 0.09 * Math.PI) * 0.012); sail.computeVertexNormals(); }
  const [s1, s2] = twoSided(sail);
  gb.add(s1, { m: T(0.038, 0.105, 0), reg: 'cloth', col: 0xf2ead8 });
  gb.add(s2, { m: T(0.038, 0.105, 0), reg: 'cloth', col: 0xd8ceb8 });
  return gb.build();
}
export function bladesGeometry() {
  const gb = new GB();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const m = new THREE.Matrix4().makeRotationZ(a);
    gb.add(box(0.006, 0.15, 0.006), { m: m.clone().multiply(T(0, 0.075, 0)), reg: 'plank', col: 0x5a3a1e });
    const [p1, p2] = twoSided(plane(0.034, 0.11));
    gb.add(p1, { m: m.clone().multiply(T(0.02, 0.09, 0.004)), reg: 'cloth', col: 0xf0e6cf });
    gb.add(p2, { m: m.clone().multiply(T(0.02, 0.09, 0.004)), reg: 'cloth', col: 0xd8cdb4 });
  }
  gb.add(cyl(0.01, 0.01, 0.02, 8), { m: TRS(0, 0, -0.005, Math.PI / 2, 0, 0), col: 0x3b2a1a });
  return gb.build();
}

// Statische Requisiten werden in einen gemeinsamen GB geschrieben (ein Draw-Call)
export const props = {
  windmill(gb, x, y, z, rot) {
    const m = TRS(x, y, z, 0, rot, 0), add = (g, o) => gb.add(g, { ...o, m: m.clone().multiply(o.m || M()) });
    add(cyl(0.042, 0.058, 0.2, 14), { m: T(0, 0.1, 0), reg: 'stone', col: 0xf1ebe0 });
    add(new THREE.ConeGeometry(0.056, 0.08, 14), { m: T(0, 0.24, 0), reg: 'thatch' });
    add(plane(0.026, 0.045), { m: T(0, 0.023, 0.056), reg: 'door' });
    add(plane(0.016, 0.022), { m: TRS(0, 0.13, 0.05, -0.08, 0, 0), reg: 'window' });
    add(box(0.02, 0.02, 0.05), { m: T(0, 0.215, 0.04), reg: 'plank', col: 0x6b4626 });
    return new THREE.Vector3(0, 0.215, 0.07).applyMatrix4(m);
  },
  kiln(gb, x, y, z) {
    gb.add(new THREE.SphereGeometry(0.042, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), { m: T(x, y, z), reg: 'stone', col: 0xc87a52 });
    gb.add(box(0.016, 0.05, 0.016), { m: T(x + 0.02, y + 0.05, z - 0.01), reg: 'stone', col: 0x9a4a2a });
    gb.add(plane(0.02, 0.018), { m: T(x, y + 0.01, z + 0.041), reg: 'plain', col: 0x2a1408 });
  },
  logs(gb, x, y, z, rot) {
    const m = TRS(x, y, z, 0, rot, 0);
    [[-0.012, 0.008], [0, 0.008], [0.012, 0.008], [-0.006, 0.019], [0.006, 0.019], [0, 0.03]].forEach(([px, py]) =>
      gb.add(cyl(0.0065, 0.0065, 0.07, 7), { m: m.clone().multiply(TRS(px, py, 0, Math.PI / 2, 0, 0)), reg: 'plank', col: 0x8a5a30 }));
  },
  ruin(gb, x, y, z, rot, R) {
    const m = TRS(x, y, z, 0, rot, 0), add = (g, o) => gb.add(g, { ...o, m: m.clone().multiply(o.m) });
    add(box(0.12, 0.05 + R() * 0.03, 0.02), { m: T(0, 0.03, 0), reg: 'stone', col: 0xe2cfa6 });
    add(box(0.02, 0.09, 0.07), { m: T(0.06, 0.045, 0.03), reg: 'stone', col: 0xd6c39a });
    [[-0.04, 0.07], [0.02, 0.09], [-0.08, 0.05]].forEach(([px, pz], i) => add(cyl(0.013, 0.015, 0.05 + i * 0.03, 10), { m: T(px, 0.025 + i * 0.015, pz), reg: 'stone', col: 0xefdfba }));
    add(box(0.03, 0.018, 0.03), { m: TRS(-0.02, 0.009, 0.12, 0, 0.5, 0.1), reg: 'stone', col: 0xd9c8a0 });
  },
  fence(gb, pts, y) {
    for (let i = 0; i < pts.length; i++) {
      const [x, z, h] = pts[i];
      gb.add(box(0.008, 0.045, 0.008), { m: T(x, (h || 0) + y + 0.022, z), reg: 'plank', col: 0x6b4a2a });
      if (i > 0) {
        const [x0, z0, h0] = pts[i - 1], dx = x - x0, dz = z - z0, len = Math.hypot(dx, dz), a = Math.atan2(-dz, dx);
        [0.02, 0.036].forEach((yy) => gb.add(box(len, 0.005, 0.004), { m: TRS((x + x0) / 2, ((h || 0) + (h0 || 0)) / 2 + y + yy, (z + z0) / 2, 0, a, 0), reg: 'plank', col: 0x8a6440 }));
      }
    }
  },
  well(gb, x, y, z) {
    gb.add(cyl(0.03, 0.032, 0.03, 12), { m: T(x, y + 0.015, z), reg: 'stone', col: 0xd0c8b8 });
    gb.add(new THREE.CircleGeometry(0.026, 12).rotateX(-Math.PI / 2), { m: T(x, y + 0.031, z), col: 0x1d3a4a });
    [1, -1].forEach((s) => gb.add(box(0.006, 0.06, 0.006), { m: T(x + s * 0.026, y + 0.055, z), reg: 'plank', col: 0x5a3a1e }));
    gb.add(new THREE.ConeGeometry(0.04, 0.03, 4), { m: TRS(x, y + 0.098, z, 0, Math.PI / 4, 0), reg: 'thatch' });
  },
  pier(gb, a, b, y) {
    // Holzsteg von a nach b (Vector3), mit Pfählen
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz), ang = Math.atan2(-dz, dx);
    gb.add(box(len, 0.014, 0.07), { m: TRS((a.x + b.x) / 2, y, (a.z + b.z) / 2, 0, ang, 0), reg: 'plank', col: 0x8a6440 });
    const n = Math.max(2, Math.round(len / 0.16));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = a.x + dx * t, z = a.z + dz * t;
      [1, -1].forEach((s) => {
        const ox = Math.sin(ang) * 0.038 * s, oz = Math.cos(ang) * 0.038 * s;
        gb.add(cyl(0.008, 0.008, 0.3, 6), { m: T(x + ox, y - 0.13, z + oz), reg: 'plank', col: 0x5a3a1e });
      });
    }
  },
  plinth(gb, x, y, z) {
    gb.add(cyl(0.27, 0.28, 0.05, 32), { m: T(x, y + 0.025, z), reg: 'stone', col: 0xd8cdb8 });
  },
  harborDeck(gb, x, y, z) {
    gb.add(cyl(0.225, 0.225, 0.03, 20), { m: T(x, y, z), reg: 'plank', col: 0x9a7048 });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; gb.add(cyl(0.012, 0.012, 0.32, 6), { m: T(x + Math.cos(a) * 0.215, y - 0.12, z + Math.sin(a) * 0.19), reg: 'plank', col: 0x5a3a1e }); }
  },
};
export { TRS, T };
