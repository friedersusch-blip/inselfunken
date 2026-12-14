// Zufall und Rauschen (deterministisch, damit alle Spieler dieselbe Landschaft sehen)
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GRAD = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export function makeNoise(seed) {
  const R = rng(seed);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const g = (ix, iy, dx, dy) => { const h = GRAD[perm[(ix & 255) + perm[iy & 255]] & 7]; return h[0] * dx + h[1] * dy; };
  // periodisches Gradientenrauschen (Periode in Gitterzellen, 0 = nicht periodisch)
  function noise(x, y, per = 0) {
    const X = Math.floor(x), Y = Math.floor(y);
    const xf = x - X, yf = y - Y;
    let x0 = X, y0 = Y, x1 = X + 1, y1 = Y + 1;
    if (per) { x0 = ((x0 % per) + per) % per; y0 = ((y0 % per) + per) % per; x1 = (x0 + 1) % per; y1 = (y0 + 1) % per; }
    const u = fade(xf), v = fade(yf);
    const n00 = g(x0, y0, xf, yf), n10 = g(x1, y0, xf - 1, yf), n01 = g(x0, y1, xf, yf - 1), n11 = g(x1, y1, xf - 1, yf - 1);
    const a = n00 + (n10 - n00) * u, b = n01 + (n11 - n01) * u;
    return (a + (b - a) * v) * 1.3;
  }
  function fbm(x, y, oct = 4, per = 0) {
    let s = 0, amp = 0.5, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) { s += amp * noise(x * f, y * f, per ? per * f : 0); norm += amp; amp *= 0.5; f *= 2; }
    return s / norm;
  }
  function ridged(x, y, oct = 4) {
    let s = 0, amp = 0.5, f = 1, norm = 0, w = 1;
    for (let i = 0; i < oct; i++) {
      let n = 1 - Math.abs(noise(x * f, y * f));
      n *= n; n *= w; w = Math.min(1, n * 1.6);
      s += amp * n; norm += amp; amp *= 0.5; f *= 2.05;
    }
    return s / norm;
  }
  return { noise, fbm, ridged };
}

export const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a, b, t) => a + (b - a) * t;
