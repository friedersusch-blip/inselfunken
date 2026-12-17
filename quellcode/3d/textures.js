// Prozedurale Texturen, auf Canvas gezeichnet (keine Bilddateien nötig)
import * as THREE from 'three';
import { makeNoise, rng, smooth, clamp01 } from './noise.js';

let ANISO = 4;
export function setAniso(a) { ANISO = a; }

function makeCanvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const ctx2d = (c) => c.getContext('2d', { willReadFrequently: true });
function toTex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = ANISO;
  return t;
}
// Pixel-für-Pixel-Textur; fn(u, v, out) schreibt RGB (0..255) in out
function pixelCanvas(size, fn) {
  const c = makeCanvas(size), g = ctx2d(c);
  const img = g.createImageData(size, size), d = img.data, out = [0, 0, 0];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    fn(x / size, y / size, out);
    const i = (y * size + x) * 4;
    d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
const mix3 = (a, b, t, o) => { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; };

// ---------------- Bodentexturen ----------------
export function groundTextures(small) {
  const S = small ? 192 : 256;
  const N = makeNoise(11), N2 = makeNoise(29);
  const P = 6; // Periode
  const T = {};

  // Waldboden: Moos, Nadeln, Erde
  T.wald = toTex(pixelCanvas(S, (u, v, o) => {
    const a = N.fbm(u * P, v * P, 4, P), b = N2.fbm(u * P * 4, v * P * 4, 2, P * 4);
    const moss = [70, 104, 44], earth = [86, 66, 40], needles = [122, 92, 52];
    mix3(moss, earth, clamp01(0.5 + a * 1.4), o);
    if (b > 0.25) mix3(o, needles, 0.5, o);
    const k = 0.85 + 0.3 * N.noise(u * 64, v * 64, 64);
    o[0] *= k; o[1] *= k; o[2] *= k;
  }));

  // Lehm: rötliche Erde mit Schichten, Rissen und Grasbüscheln
  T.huegel = toTex(pixelCanvas(S, (u, v, o) => {
    const a = N.fbm(u * P, v * P, 4, P);
    const strata = Math.sin((v + a * 0.25) * Math.PI * 2 * 9) * 0.5 + 0.5;
    const crack = 1 - Math.abs(N2.noise(u * 24, v * 24, 24));
    mix3([172, 108, 70], [128, 78, 50], strata * 0.5 + a * 0.5, o);
    mix3(o, [150, 118, 82], clamp01(N2.fbm(u * P, v * P + 5, 3, P) * 1.5), o); // trockene, hellere Stellen
    if (crack > 0.965) mix3(o, [92, 54, 36], (crack - 0.965) * 10, o);
    const gr = N2.fbm(u * P * 2, v * P * 2, 3, P * 2);
    if (gr > 0.24) mix3(o, [98, 112, 60], clamp01((gr - 0.24) * 3) * 0.85, o);
    const k = 0.9 + 0.2 * N.noise(u * 96, v * 96, 96);
    o[0] *= k; o[1] *= k; o[2] *= k;
  }));

  // Wiese: Gras mit Blumen
  {
    const c = pixelCanvas(S, (u, v, o) => {
      const a = N.fbm(u * P, v * P, 4, P), b = N2.noise(u * 80, v * 80, 80), c2 = N2.fbm(u * P * 3, v * P * 3, 3, P * 3);
      mix3([78, 128, 50], [132, 168, 72], clamp01(0.5 + a * 1.3), o);
      if (c2 > 0.18) mix3(o, [158, 160, 88], clamp01((c2 - 0.18) * 3) * 0.55, o); // trockenes Gras
      if (c2 < -0.25) mix3(o, [60, 102, 42], clamp01((-0.25 - c2) * 3) * 0.6, o); // Klee, dunkler
      const blade = N.noise(u * 160, v * 160, 160) * 0.5 + 0.5;
      const k = (0.86 + 0.24 * (b * 0.5 + 0.5)) * (0.94 + blade * 0.1);
      o[0] *= k; o[1] *= k; o[2] *= k;
    });
    const g = c.getContext('2d'), R = rng(5);
    const cols = ['#ffffff', '#f7e04a', '#d9a3f0', '#ffffff', '#f5f0c8'];
    for (let i = 0; i < S * 1.2; i++) { g.fillStyle = cols[i % cols.length]; g.globalAlpha = 0.85; const x = R() * S, y = R() * S; g.fillRect(x, y, 1.6, 1.6); }
    g.globalAlpha = 1;
    T.weide = toTex(c);
  }

  // Felder: Flickenteppich aus Getreidefeldern mit Furchen und Hecken
  {
    const FS = small ? 384 : 512;
    const R = rng(77), K = 11, pts = [];
    const crops = [[226, 184, 82], [238, 206, 118], [214, 160, 64], [168, 178, 82], [232, 196, 96], [150, 112, 70]];
    for (let i = 0; i < K; i++) pts.push({ x: R(), y: R(), c: crops[Math.floor(R() * crops.length)], a: R() * Math.PI, f: 70 + R() * 40 });
    const td = (a, b) => { let d = Math.abs(a - b); return d > 0.5 ? 1 - d : d; };
    T.feld = toTex(pixelCanvas(FS, (u, v, o) => {
      let d1 = 9, d2 = 9, best = null;
      const wu = u + N.noise(u * 8, v * 8, 8) * 0.02, wv = v + N.noise(v * 8 + 3, u * 8, 8) * 0.02;
      for (const p of pts) { const dx = td(wu, p.x), dy = td(wv, p.y), d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; best = p; } else if (d < d2) d2 = d; }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      const rows = Math.sin((u * Math.cos(best.a) + v * Math.sin(best.a)) * best.f * Math.PI * 2) * 0.5 + 0.5;
      const k = 0.82 + rows * 0.22 + N2.noise(u * 140, v * 140, 140) * 0.06;
      o[0] = best.c[0] * k; o[1] = best.c[1] * k; o[2] = best.c[2] * k;
      if (edge < 0.012) mix3(o, [84, 108, 52], 1 - edge / 0.012, o);
    }));
  }

  // Fels: helles, neutrales Gestein mit Rissen (Farbe kommt von den Eckpunkten)
  T.gebirge = toTex(pixelCanvas(S, (u, v, o) => {
    const a = N.fbm(u * P, v * P, 5, P);
    const crack = 1 - Math.abs(N2.noise(u * 12 + a, v * 12, 12));
    const strata = Math.sin((v * 7 + a * 1.5) * Math.PI * 2) * 0.5 + 0.5;
    const fine = N2.fbm(u * P * 6, v * P * 6, 3, P * 6);
    let l = 190 + a * 50 + strata * 18 + fine * 34;
    if (crack > 0.972) l -= (crack - 0.972) * 1400;
    const warm = N.fbm(u * P * 2 + 7, v * P * 2, 3, P * 2); // stellenweise wärmerer, bräunlicher Fels
    o[0] = l * (1 + warm * 0.06); o[1] = l * (0.99 + warm * 0.02); o[2] = l * (0.97 - warm * 0.05);
  }));

  // Sand mit Rippeln
  const sandFn = (base) => (u, v, o) => {
    const a = N.fbm(u * P, v * P, 3, P);
    const rip = Math.sin((v * 34 + a * 2 + u * 3) * Math.PI * 2) * 0.5 + 0.5;
    const k = 0.93 + rip * 0.05 + a * 0.06 + N2.noise(u * 120, v * 120, 120) * 0.05;
    o[0] = base[0] * k; o[1] = base[1] * k; o[2] = base[2] * k;
  };
  T.wueste = toTex(pixelCanvas(S, sandFn([236, 212, 150])));
  T.sand = toTex(pixelCanvas(S, sandFn([240, 226, 190])));

  // Erdkante der Felder
  T.cliff = toTex(pixelCanvas(S, (u, v, o) => {
    const a = N.fbm(u * P, v * P * 2, 4, P);
    const strata = Math.sin((v * 10 + a) * Math.PI * 2) * 0.5 + 0.5;
    const l = 0.75 + strata * 0.15 + a * 0.25;
    o[0] = 255 * l; o[1] = 236 * l; o[2] = 210 * l;
  }));
  return T;
}

// ---------------- Atlas für Gebäude, Räuber, Stege ----------------
// Bereiche in Pixeln (x0, y0, x1, y1) auf einem 512er-Canvas
export const REG = {
  wall: [0, 0, 256, 128], roof: [256, 0, 512, 128], stone: [0, 128, 256, 256], plank: [256, 128, 512, 256],
  plain: [0, 256, 64, 320], window: [64, 256, 128, 320], door: [128, 256, 192, 320], cloth: [192, 256, 256, 320],
  cobble: [256, 256, 384, 384], thatch: [384, 256, 512, 384], wallside: [0, 384, 128, 448], gable: [128, 384, 256, 448],
};
export function regionUV(name) {
  const [x0, y0, x1, y1] = REG[name], p = 2;
  return { u0: (x0 + p) / 512, u1: (x1 - p) / 512, v0: 1 - (y1 - p) / 512, v1: 1 - (y0 + p) / 512 };
}

export function atlasTexture() {
  const c = makeCanvas(512), g = ctx2d(c);
  const N = makeNoise(3), R = rng(9);
  const noiseFill = (x0, y0, w, h, base, amt, freq = 0.08) => {
    const img = g.getImageData(x0, y0, w, h), d = img.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, k = 1 + N.fbm((x0 + x) * freq, (y0 + y) * freq, 3) * amt;
      d[i] = base[0] * k; d[i + 1] = base[1] * k; d[i + 2] = base[2] * k; d[i + 3] = 255;
    }
    g.putImageData(img, x0, y0);
  };
  const beam = '#4a2e17';
  // Fachwerkwand (Längsseite)
  const timber = (x0, y0, w, h, studs) => {
    noiseFill(x0, y0, w, h, [238, 226, 198], 0.12);
    g.strokeStyle = beam; g.lineCap = 'square';
    const lw = Math.max(7, h / 13);
    g.lineWidth = lw;
    g.strokeRect(x0 + lw / 2, y0 + lw / 2, w - lw, h - lw);
    g.beginPath(); g.moveTo(x0, y0 + h * 0.5); g.lineTo(x0 + w, y0 + h * 0.5); g.stroke();
    for (let i = 1; i < studs; i++) { const x = x0 + (w * i) / studs; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke(); }
    g.lineWidth = lw * 0.8;
    const pw = w / studs;
    [[0, 0], [studs - 1, 1]].forEach(([k, dir]) => { const x = x0 + k * pw; g.beginPath(); if (dir) { g.moveTo(x, y0 + h * 0.5); g.lineTo(x + pw, y0); } else { g.moveTo(x, y0); g.lineTo(x + pw, y0 + h * 0.5); } g.stroke(); });
    for (let k = 0; k < studs; k++) { const x = x0 + k * pw; g.beginPath(); if (k % 2) { g.moveTo(x, y0 + h); g.lineTo(x + pw, y0 + h * 0.5); } else { g.moveTo(x, y0 + h * 0.5); g.lineTo(x + pw, y0 + h); } g.stroke(); }
    // Fenster in der oberen Reihe
    g.lineWidth = 3;
    for (let k = 0; k < studs; k++) {
      if (k % 2 === 0) continue;
      const x = x0 + k * pw + pw * 0.3, y = y0 + h * 0.14, ww = pw * 0.4, hh = h * 0.26;
      g.fillStyle = '#2a2016'; g.fillRect(x - 2, y - 2, ww + 4, hh + 4);
      const gr = g.createLinearGradient(x, y, x, y + hh); gr.addColorStop(0, '#ffe7a6'); gr.addColorStop(1, '#d99a3c');
      g.fillStyle = gr; g.fillRect(x, y, ww, hh);
      g.strokeStyle = '#3a2412'; g.beginPath(); g.moveTo(x + ww / 2, y); g.lineTo(x + ww / 2, y + hh); g.moveTo(x, y + hh / 2); g.lineTo(x + ww, y + hh / 2); g.stroke();
      g.strokeStyle = beam; g.lineWidth = lw;
    }
  };
  timber(0, 0, 256, 128, 4);
  timber(0, 384, 128, 64, 2);
  // Giebel: nur Putz mit Balken
  noiseFill(128, 384, 128, 64, [238, 226, 198], 0.12);
  g.strokeStyle = beam; g.lineWidth = 6;
  g.beginPath(); g.moveTo(192, 384); g.lineTo(192, 448); g.moveTo(150, 448); g.lineTo(192, 404); g.lineTo(234, 448); g.stroke();
  // Dachziegel (hell, wird mit der Spielerfarbe eingefärbt)
  {
    const [x0, y0] = REG.roof;
    g.fillStyle = '#d9d9d9'; g.fillRect(x0, y0, 256, 128);
    const rh = 16;
    for (let r = 0; r < 128 / rh; r++) {
      const y = y0 + r * rh, off = (r % 2) * 8;
      for (let x = x0 - 16 + off; x < x0 + 256; x += 16) {
        const l = 205 + Math.floor(R() * 45);
        g.fillStyle = `rgb(${l},${l},${l})`;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + 16, y); g.lineTo(x + 16, y + rh - 4); g.quadraticCurveTo(x + 8, y + rh + 2, x, y + rh - 4); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(60,60,60,.55)'; g.lineWidth = 1.4; g.stroke();
      }
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x0, y + rh - 3, 256, 2);
    }
  }
  // Mauerwerk
  const masonry = (x0, y0, w, h, rowH, base) => {
    g.fillStyle = '#6f675c'; g.fillRect(x0, y0, w, h);
    for (let y = y0; y < y0 + h; y += rowH) {
      let x = x0 - Math.floor(R() * 20);
      while (x < x0 + w) {
        const bw = 16 + Math.floor(R() * 22), l = base + Math.floor(R() * 40) - 20;
        g.fillStyle = `rgb(${l + 6},${l},${l - 10})`;
        g.fillRect(x + 1.5, y + 1.5, bw - 3, rowH - 3);
        g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x + 1.5, y + 1.5, bw - 3, 2);
        x += bw;
      }
    }
  };
  masonry(0, 128, 256, 128, 14, 168);
  // Holzplanken (hell, werden eingefärbt)
  {
    const [x0, y0] = REG.plank;
    noiseFill(x0, y0, 256, 128, [222, 212, 196], 0.18, 0.05);
    for (let x = x0; x < x0 + 256; x += 21) {
      g.fillStyle = 'rgba(60,45,30,.7)'; g.fillRect(x, y0, 2, 128);
      g.fillStyle = 'rgba(40,30,20,.6)'; g.beginPath(); g.arc(x + 10, y0 + 14, 1.6, 0, 7); g.arc(x + 10, y0 + 114, 1.6, 0, 7); g.fill();
    }
    for (let i = 0; i < 60; i++) { g.strokeStyle = 'rgba(90,70,50,.18)'; g.lineWidth = 1; const x = x0 + R() * 256, y = y0 + R() * 128; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 4, y + 20 + R() * 30); g.stroke(); }
  }
  // Weiß (für einfarbige Teile)
  noiseFill(0, 256, 64, 64, [250, 250, 250], 0.04);
  // Fenster
  {
    const [x0, y0] = REG.window;
    g.fillStyle = '#3a2412'; g.fillRect(x0, y0, 64, 64);
    const gr = g.createRadialGradient(x0 + 32, y0 + 32, 4, x0 + 32, y0 + 32, 34); gr.addColorStop(0, '#ffe9a8'); gr.addColorStop(1, '#c98a30');
    g.fillStyle = gr; g.fillRect(x0 + 8, y0 + 8, 48, 48);
    g.fillStyle = '#3a2412'; g.fillRect(x0 + 29, y0 + 8, 6, 48); g.fillRect(x0 + 8, y0 + 29, 48, 6);
  }
  // Tür
  {
    const [x0, y0] = REG.door;
    noiseFill(x0, y0, 64, 64, [112, 72, 40], 0.25, 0.1);
    g.fillStyle = 'rgba(30,18,8,.7)'; for (let x = x0 + 12; x < x0 + 64; x += 13) g.fillRect(x, y0, 2, 64);
    g.fillStyle = '#2b2b2b'; g.fillRect(x0, y0 + 14, 64, 5); g.fillRect(x0, y0 + 46, 64, 5);
    g.fillStyle = '#c9a24a'; g.beginPath(); g.arc(x0 + 50, y0 + 34, 3, 0, 7); g.fill();
  }
  // Stoff
  noiseFill(192, 256, 64, 64, [235, 235, 235], 0.25, 0.15);
  // Kopfsteinpflaster (hell, wird eingefärbt)
  {
    const [x0, y0] = REG.cobble;
    g.fillStyle = '#8a8a8a'; g.fillRect(x0, y0, 128, 128);
    for (let i = 0; i < 170; i++) {
      const x = x0 + R() * 128, y = y0 + R() * 128, r = 5 + R() * 4, l = 200 + Math.floor(R() * 55);
      g.fillStyle = `rgb(${l},${l},${l})`; g.beginPath(); g.ellipse(x, y, r, r * 0.8, R() * 3, 0, 7); g.fill();
    }
  }
  // Stroh
  noiseFill(384, 256, 128, 128, [214, 178, 104], 0.3, 0.2);
  for (let i = 0; i < 400; i++) { g.strokeStyle = R() < 0.5 ? 'rgba(120,90,40,.35)' : 'rgba(255,230,160,.35)'; g.lineWidth = 1; const x = 384 + R() * 128, y = 256 + R() * 128; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 3, y + 10 + R() * 10); g.stroke(); }

  const t = toTex(c, false);
  return t;
}

// ---------------- Zahlenchips ----------------
export function tokenTexture(n) {
  const S = 256, c = makeCanvas(S), g = c.getContext('2d');
  const hot = n === 6 || n === 8;
  const gr = g.createRadialGradient(S * 0.42, S * 0.38, 10, S / 2, S / 2, S / 2);
  gr.addColorStop(0, '#fffaf0'); gr.addColorStop(0.75, '#f0e2c0'); gr.addColorStop(1, '#d9c393');
  g.fillStyle = gr; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, 7); g.fill();
  g.lineWidth = 9; g.strokeStyle = '#7a5f36'; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 7, 0, 7); g.stroke();
  g.lineWidth = 2; g.strokeStyle = '#b89c66'; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 18, 0, 7); g.stroke();
  g.fillStyle = hot ? '#b3261e' : '#2b2118';
  g.font = `bold ${hot ? 140 : 128}px Georgia, "Times New Roman", serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(n), S / 2, S * 0.46);
  const pips = 6 - Math.abs(7 - n);
  for (let i = 0; i < pips; i++) { g.beginPath(); g.arc(S / 2 + (i - (pips - 1) / 2) * 22, S * 0.77, 8, 0, 7); g.fill(); }
  const t = toTex(c, false);
  return t;
}

// ---------------- Hafenschilder ----------------
const RES_COL = { holz: '#3f7a35', lehm: '#c0643a', wolle: '#8cc65a', getreide: '#e9c44c', erz: '#8a8f98', any: '#2f6f9e' };
export function harborTexture(type, icon, name) {
  const S = 256, c = makeCanvas(S), g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 20, S / 2, S / 2, S / 2);
  gr.addColorStop(0, '#fbf1d8'); gr.addColorStop(1, '#e6d3a6');
  g.fillStyle = '#6b4626'; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, 7); g.fill();
  g.fillStyle = gr; g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 16, 0, 7); g.fill();
  g.fillStyle = RES_COL[type]; g.globalAlpha = 0.9; g.beginPath(); g.arc(S / 2, S * 0.36, 52, 0, 7); g.fill(); g.globalAlpha = 1;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '64px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.fillText(icon, S / 2, S * 0.37);
  g.fillStyle = '#3d2914';
  g.font = 'bold 58px Georgia, serif';
  g.fillText(type === 'any' ? '3:1' : '2:1', S / 2, S * 0.68);
  g.font = 'bold 26px system-ui, sans-serif';
  g.fillText(name, S / 2, S * 0.84);
  return toTex(c, false);
}

// ---------------- Würfelseiten ----------------
const PIPS = { 1: [[0.5, 0.5]], 2: [[0.27, 0.27], [0.73, 0.73]], 3: [[0.25, 0.25], [0.5, 0.5], [0.75, 0.75]], 4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]], 5: [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75]], 6: [[0.27, 0.23], [0.73, 0.23], [0.27, 0.5], [0.73, 0.5], [0.27, 0.77], [0.73, 0.77]] };
export function diceFace(v) {
  const S = 128, c = makeCanvas(S), g = c.getContext('2d');
  const gr = g.createRadialGradient(S * 0.4, S * 0.35, 5, S / 2, S / 2, S * 0.75);
  gr.addColorStop(0, '#fffdf6'); gr.addColorStop(1, '#efe6cf');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  for (const [x, y] of PIPS[v]) {
    const r = v === 1 ? 15 : 11;
    const pg = g.createRadialGradient(x * S - 2, y * S - 2, 1, x * S, y * S, r);
    pg.addColorStop(0, v === 1 ? '#7a1010' : '#000'); pg.addColorStop(1, v === 1 ? '#c62828' : '#2b2b2b');
    g.fillStyle = pg; g.beginPath(); g.arc(x * S, y * S, r, 0, 7); g.fill();
  }
  return toTex(c, false);
}

// ---------------- Himmel ----------------
// Himmel als Rundum-Bild (bleibt beim Drehen an seinem Platz) mit Wolken über dem Horizont
export function skyTexture(small) {
  const W = small ? 1024 : 2048, H = W / 2, c = makeCanvas(W, H), g = ctx2d(c);
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#4f8fc0'); gr.addColorStop(0.32, '#7fb3d8'); gr.addColorStop(0.47, '#bcd9e8'); gr.addColorStop(0.5, '#d4e7ee'); gr.addColorStop(1, '#d4e7ee');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // Wolken in kleiner Auflösung berechnen und weich hochskalieren (spart Rechenzeit)
  const cw = 384, ch = 64, cc = makeCanvas(cw, ch), cg = ctx2d(cc), img = cg.createImageData(cw, ch), d = img.data;
  const N = makeNoise(57), N2 = makeNoise(91), per = 8;
  for (let y = 0; y < ch; y++) {
    const hgt = 1 - (y + 0.5) / ch; // 0 = Horizont, 1 = oberer Rand des Wolkenbands
    const band = smooth(0.0, 0.12, hgt) * (1 - smooth(0.45, 1.0, hgt));
    for (let x = 0; x < cw; x++) {
      const u = x / cw, v = y / ch;
      const n = N.fbm(u * per, v * 2.2, 5, per) * 0.5 + 0.5, m = N2.fbm(u * per * 2, v * 4.4, 3, per * 2) * 0.5 + 0.5;
      const cov = smooth(0.5, 0.7, n * 0.85 + m * 0.25) * band;
      const shade = 0.8 + 0.2 * smooth(0.45, 0.8, n) * (0.7 + 0.3 * hgt);
      const i = (y * cw + x) * 4;
      d[i] = 250 * shade; d[i + 1] = 252 * shade; d[i + 2] = 255 * shade; d[i + 3] = Math.round(cov * 255);
    }
  }
  cg.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  // Wolkenband liegt zwischen Horizont (H/2) und etwa 30° Höhe
  const top = H / 2 - H * 0.17;
  g.drawImage(cc, 0, top, W, H / 2 - top);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}
// Weiches, kachelbares Rauschen für großflächige Farbunterschiede und Wolkenschatten
export function macroTexture() {
  const S = 128, N = makeNoise(73), N2 = makeNoise(17), data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = (y * S + x) * 4;
    data[i] = Math.round(clamp01(0.5 + N.fbm(u * 4, v * 4, 4, 4) * 0.9) * 255);
    data[i + 1] = Math.round(clamp01(0.5 + N2.fbm(u * 3, v * 3, 4, 3) * 0.9) * 255);
    data[i + 2] = 0; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

// weicher, runder Schatten (für Würfel)
export function blobTexture() {
  const S = 64, c = makeCanvas(S), g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}
export { smooth };
