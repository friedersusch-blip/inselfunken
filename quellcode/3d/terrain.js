// Landschaft: Felder mit Höhenrelief, Insel, Strand, Meer, Häfen, Zahlenchips, Deko
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeNoise, rng, smooth } from './noise.js';
import { tokenTexture, harborTexture } from './textures.js';
import * as MD from './models.js';

export const SCALE = 1 / 50;     // SVG-Koordinaten -> Welt
export const TILE_R = 1;         // Felder stoßen ohne Fuge aneinander
export const WATER_Y = -0.3;
export const ROBBER_SPOT = [0.42, 0.27];
const SQ3 = Math.sqrt(3);

const N1 = makeNoise(101), N2 = makeNoise(202), N3 = makeNoise(303);
// Hex-Abstand: 0 in der Mitte, 1 an den Kanten (Radius 1)
const CORNERS = [0, 1, 2, 3, 4, 5].map((i) => { const a = (Math.PI / 180) * (60 * i - 30); return [Math.cos(a), Math.sin(a)]; });
export const hexD = (x, z) => Math.max(Math.abs(x), Math.abs(0.5 * x + 0.866025 * z), Math.abs(-0.5 * x + 0.866025 * z)) / 0.866025;

// ---------- Höhenfunktion je Gelände ----------
function tileInfo(h, seed) {
  const R = rng(seed * 7919 + 13);
  const info = { R, cx: h.x * SCALE, cz: h.y * SCALE, terrain: h.terrain };
  const ang = () => R() * Math.PI * 2;
  // besondere Stellen im Ring (nicht am Räuberplatz, Berge lieber hinten)
  const ringSpot = (rMin, rMax, back) => {
    for (let k = 0; k < 60; k++) {
      const a = ang(), r = rMin + R() * (rMax - rMin), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (back && z > -0.15) continue;
      if (Math.hypot(x - ROBBER_SPOT[0], z - ROBBER_SPOT[1]) < 0.3) continue;
      if (hexD(x, z) > 0.75) continue;
      return [x, z];
    }
    return [-0.3, -0.45];
  };
  info.spot = ringSpot(0.45, 0.6, h.terrain === 'gebirge' || h.terrain === 'feld');
  info.spot2 = ringSpot(0.45, 0.62, false);
  return info;
}
function rawHeight(t, wx, wz, lx, lz) {
  switch (t.terrain) {
    case 'wald': return 0.045 + 0.06 * (N1.fbm(wx * 2.2, wz * 2.2, 3) + 0.4);
    case 'huegel': {
      const base = 0.24 * (0.5 + 0.7 * N2.fbm(wx * 1.9 + 3, wz * 1.9, 4));
      const terr = Math.round(base * 40) / 40;
      const pit = Math.exp(-((lx - t.spot[0]) ** 2 + (lz - t.spot[1]) ** 2) / 0.014);
      return (base * 0.5 + terr * 0.5) - pit * 0.15;
    }
    case 'weide': return 0.075 * (0.55 + 0.7 * N1.fbm(wx * 1.6 + 9, wz * 1.6, 3));
    case 'feld': return 0.018 * (0.5 + N3.fbm(wx * 2, wz * 2, 2));
    case 'gebirge': {
      const back = 0.5 + 0.5 * smooth(0.35, -0.45, lz);
      const ridge = N2.ridged(wx * 1.35 + 7, wz * 1.35 + 3, 5);
      const peak = Math.exp(-((lx - t.spot[0]) ** 2 + (lz - t.spot[1]) ** 2) / 0.07);
      return (0.1 + 0.62 * Math.pow(ridge, 1.35) + 0.42 * peak) * back;
    }
    case 'wueste': {
      const f = N3.fbm(wx * 1.3, wz * 1.3, 3);
      const dune = Math.pow(0.5 + 0.5 * Math.sin(wx * 4.4 + wz * 1.7 + f * 3), 2);
      return 0.035 + 0.1 * dune;
    }
  }
  return 0;
}
function weight(t, lx, lz) {
  const d = hexD(lx, lz), r = Math.hypot(lx, lz);
  const wEdge = 1 - smooth(0.6, 0.93, d);
  const wTok = t.terrain === 'wueste' ? 1 : smooth(0.25, 0.42, r);
  const wRob = smooth(0.1, 0.24, Math.hypot(lx - ROBBER_SPOT[0], lz - ROBBER_SPOT[1]));
  let dc = 9; for (const [cx, cz] of CORNERS) { const v = Math.hypot(lx - cx, lz - cz); if (v < dc) dc = v; }
  const wCorner = smooth(0.2, 0.36, dc);
  return wEdge * wTok * wRob * wCorner;
}
export function heightAt(t, lx, lz) {
  const wx = t.cx + lx, wz = t.cz + lz;
  const d = hexD(lx, lz), r = Math.hypot(lx, lz);
  const micro = 0.012 * N3.noise(wx * 9, wz * 9) * (1 - smooth(0.84, 0.96, d)) * smooth(0.2, 0.3, r);
  return rawHeight(t, wx, wz, lx, lz) * weight(t, lx, lz) + micro;
}

// ---------- Sechseck-Raster ----------
function hexGrid(N, R) {
  const xs = [0], zs = [0], ring = [0], start = [0];
  const C = []; for (let i = 0; i < 6; i++) { const a = (Math.PI / 180) * (60 * i - 30); C.push([Math.cos(a), Math.sin(a)]); }
  for (let k = 1; k <= N; k++) {
    start.push(xs.length); const t = (k / N) * R;
    for (let s = 0; s < 6; s++) { const c0 = C[s], c1 = C[(s + 1) % 6]; for (let j = 0; j < k; j++) { const f = j / k; xs.push((c0[0] + (c1[0] - c0[0]) * f) * t); zs.push((c0[1] + (c1[1] - c0[1]) * f) * t); ring.push(k); } }
  }
  const idx = [];
  for (let k = 1; k <= N; k++) {
    const I0 = start[k - 1], ci = k === 1 ? 1 : 6 * (k - 1), O0 = start[k], co = 6 * k;
    for (let s = 0; s < 6; s++) for (let j = 0; j < k; j++) {
      const o1 = O0 + ((s * k + j) % co), o2 = O0 + ((s * k + j + 1) % co);
      const i1 = k === 1 ? 0 : I0 + ((s * (k - 1) + j) % ci);
      idx.push(o1, i1, o2);
      if (j < k - 1) { const i2 = I0 + ((s * (k - 1) + j + 1) % ci); idx.push(i1, i2, o2); }
    }
  }
  return { xs, zs, ring, start, idx, N };
}

// Farben (Multiplikator für die Textur) je Gelände
const tmpC = new THREE.Color();
function vertexColor(t, h, slope, wx, wz, lx, lz, out) {
  const n = N1.noise(wx * 3.1, wz * 3.1) * 0.5 + 0.5;
  switch (t.terrain) {
    case 'wald': out.setRGB(0.78 + n * 0.2, 0.82 + n * 0.18, 0.75 + n * 0.15); break;
    case 'huegel': {
      const pit = Math.exp(-((lx - t.spot[0]) ** 2 + (lz - t.spot[1]) ** 2) / 0.01);
      out.setRGB(0.92 + n * 0.08, 0.86 + n * 0.1, 0.84 + n * 0.08);
      out.lerp(tmpC.setRGB(0.55, 0.36, 0.3), pit * 0.85);
      break;
    }
    case 'weide': out.setRGB(0.86 + n * 0.14, 0.9 + n * 0.1, 0.8 + n * 0.12); break;
    case 'feld': out.setRGB(0.93 + n * 0.07, 0.93 + n * 0.07, 0.9 + n * 0.08); break;
    case 'gebirge': {
      const low = new THREE.Color(0.5, 0.6, 0.34), rock = new THREE.Color(0.44 + n * 0.08, 0.42 + n * 0.07, 0.4 + n * 0.06), snow = new THREE.Color(1.3, 1.33, 1.38);
      out.copy(low).lerp(rock, smooth(0.04, 0.17, h + slope * 0.1));
      // Almwiesen an flachen, tieferen Stellen
      out.lerp(tmpC.setRGB(0.5, 0.62, 0.3), (1 - smooth(0.12, 0.4, slope)) * (1 - smooth(0.16, 0.34, h)) * 0.7);
      out.multiplyScalar(1 - 0.24 * smooth(0.35, 0.75, slope)); // steile Flanken dunkler
      out.lerp(tmpC.setRGB(0.56, 0.5, 0.42), 0.25 * smooth(0.3, 0.7, N2.noise(wx * 4, wz * 4) * 0.5 + 0.5)); // bräunliche Flecken
      out.lerp(snow, smooth(0.42, 0.56, h + (1 - slope) * 0.12 - slope * 0.12 + n * 0.06));
      break;
    }
    case 'wueste': out.setRGB(0.9 + n * 0.1, 0.88 + n * 0.1, 0.84 + n * 0.1); out.multiplyScalar(0.85 + 0.15 * smooth(0.02, 0.1, h)); break;
    default: out.setRGB(1, 1, 1);
  }
  return out;
}

// ---------- Gelände-Material mit Hervorhebung einzelner Felder ----------
export function patchTerrainMaterial(mat, shared, sandTex) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTileState = shared.tileState;
    sh.uniforms.uTime = shared.time;
    sh.uniforms.uSand = { value: sandTex };
    sh.uniforms.uMacro = shared.macro;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float tileId;\nattribute float hexd;\nattribute float shore;\nuniform float uTileState[19];\nvarying float vTS;\nvarying float vHexd;\nvarying float vShore;\nvarying vec2 vWXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTS = uTileState[int(tileId + 0.5)];\nvHexd = hexd;\nvShore = shore;\nvWXZ = position.xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform sampler2D uSand;\nuniform sampler2D uMacro;\nvarying float vTS;\nvarying float vHexd;\nvarying float vShore;\nvarying vec2 vWXZ;\n' + CLOUD_GLSL)
      // großflächige Farbunterschiede (nicht überall gleich grün), Außenränder gehen in den Sand über
      .replace('#include <color_fragment>', `#include <color_fragment>
        float mac = texture2D(uMacro, vWXZ * 0.085).r * 0.6 + texture2D(uMacro, vWXZ * 0.29 + 0.37).g * 0.4;
        diffuseColor.rgb *= 0.8 + 0.4 * mac;
        if (vShore > 0.001) diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uSand, vWXZ * 0.9).rgb * vec3(1.0, 0.97, 0.9), vShore);`)
      .replace('#include <opaque_fragment>', `
        outgoingLight *= 1.0 - 0.24 * cloudShadow(vWXZ, uTime);
        if (vTS > 0.5 && vTS < 1.5) {
          float l = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
          outgoingLight = mix(outgoingLight, vec3(l) * vec3(0.7, 0.7, 0.9), 0.4) * 0.5;
        } else if (vTS > 1.5) {
          float pulse = 0.5 + 0.5 * sin(uTime * 4.0);
          float rim = smoothstep(0.84, 0.975, vHexd);
          vec3 gc = vTS < 2.5 ? vec3(1.0, 0.82, 0.3) : vec3(0.85, 0.95, 1.0);
          outgoingLight += gc * rim * (0.45 + 0.55 * pulse) + gc * (vTS < 2.5 ? 0.07 : 0.04) * pulse;
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'terrainTS3';
  return mat;
}

// ---------- Wolkenschatten ----------
// Weiche Schatten großer Wolken ziehen langsam über die Insel
export const CLOUD_GLSL = `
  float cloudShadow(vec2 p, float t) {
    float c = texture2D(uMacro, p * 0.05 + vec2(t * 0.0055, t * 0.0023)).g * 0.75 + texture2D(uMacro, p * 0.13 - vec2(t * 0.004, -t * 0.006)).r * 0.25;
    return smoothstep(0.5, 0.68, c);
  }`;
export function patchCloud(mat, shared, k = 0.2) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev(sh, r);
    sh.uniforms.uMacro = shared.macro; sh.uniforms.uTime = shared.time;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vCloudXZ;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 cwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cwp = instanceMatrix * cwp;
        #endif
        vCloudXZ = (modelMatrix * cwp).xz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMacro;\nuniform float uTime;\nvarying vec2 vCloudXZ;\n' + CLOUD_GLSL)
      .replace('#include <opaque_fragment>', `outgoingLight *= 1.0 - ${k.toFixed(3)} * cloudShadow(vCloudXZ, uTime);\n#include <opaque_fragment>`);
  };
  const key = 'cloud' + k.toFixed(3);
  mat.customProgramCacheKey = () => key;
  return mat;
}

// ---------- Wasser ----------
function waterMaterial(shoreTex, extent, sunDir) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uShore: { value: null }, uExtent: { value: extent }, uSun: { value: sunDir.clone() }, uMacro: { value: null },
      uDeep: { value: new THREE.Color(0x0b4f7a) }, uShallow: { value: new THREE.Color(0x3cc4c4) }, uSky: { value: new THREE.Color(0xbfe3f2) },
    }]),
    vertexShader: `
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime; uniform sampler2D uShore; uniform float uExtent; uniform vec3 uSun, uDeep, uShallow, uSky;
      uniform sampler2D uMacro;
      varying vec3 vWorld;
      ${CLOUD_GLSL}
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }
      float waves(vec2 p) { float t = uTime;
        return vnoise(p * 1.7 + vec2(t * 0.22, t * 0.1)) * 0.5 + vnoise(p * 3.9 - vec2(t * 0.17, -t * 0.27)) * 0.3 + vnoise(p * 8.7 + vec2(-t * 0.38, t * 0.33)) * 0.2; }
      void main() {
        vec2 p = vWorld.xz;
        vec2 suv = p / (2.0 * uExtent) + 0.5;
        float sd = texture2D(uShore, clamp(suv, 0.0, 1.0)).r * 2.5;
        if (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) sd = 2.5;
        float e = 0.05;
        float h0 = waves(p), hx = waves(p + vec2(e, 0.0)), hz = waves(p + vec2(0.0, e));
        vec3 n = normalize(vec3(-(hx - h0) / e * 0.07, 1.0, -(hz - h0) / e * 0.07));
        vec3 V = normalize(cameraPosition - vWorld);
        float depth = smoothstep(0.2, 1.7, sd);
        vec3 col = mix(uShallow, uDeep, depth);
        float fres = pow(1.0 - max(dot(n, V), 0.0), 3.0);
        col = mix(col, uSky, fres * 0.6);
        vec3 R = reflect(-uSun, n);
        float spec = pow(max(dot(R, V), 0.0), 110.0) * 1.8;
        float band = sin(sd * 26.0 - uTime * 1.5 + vnoise(p * 5.0) * 5.0) * 0.5 + 0.5;
        float foam = smoothstep(0.58, 0.3, sd) * smoothstep(0.62, 0.95, band * 0.75 + vnoise(p * 13.0 + uTime * 0.3) * 0.45);
        foam = max(foam, smoothstep(0.44, 0.37, sd) * (0.5 + 0.5 * vnoise(p * 22.0 - uTime * 0.8)));
        col = mix(col, vec3(0.96, 0.98, 1.0), clamp(foam, 0.0, 1.0) * 0.85);
        float cs = cloudShadow(p, uTime);
        col *= 1.0 - 0.14 * cs;
        col += vec3(1.0, 0.95, 0.85) * spec * (1.0 - cs * 0.85);
        float alpha = mix(0.3, 1.0, smoothstep(0.36, 1.3, sd)); // weit draußen deckend: Rand des Meeresbodens unsichtbar
        alpha = max(alpha, foam * 0.9);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

// ---------- Welt bauen ----------
export function buildWorld(board, ctx) {
  const { tex, atlas, natureMat, atlasMat, buildMatStd, shared, quality } = ctx;
  const group = new THREE.Group();
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };
  const infos = board.hexes.map((h) => tileInfo(h, h.id + 1 + h.terrain.length * 31));

  // ---- Feld-Geometrien ----
  const byType = {};
  const col = new THREE.Color();
  // Welche Kanten eines Feldes liegen am Meer? Richtung k zeigt auf den Nachbarn bei 60°·k
  const DIR = [0, 1, 2, 3, 4, 5].map((k) => [Math.cos(k * Math.PI / 3), Math.sin(k * Math.PI / 3)]);
  const outerEdges = infos.map((t) => DIR.filter(([dx, dz]) => !infos.some((o) => Math.hypot(o.cx - (t.cx + dx * SQ3), o.cz - (t.cz + dz * SQ3)) < 0.2)));
  board.hexes.forEach((h, hi) => {
    const t = infos[hi];
    const N = t.terrain === 'gebirge' ? (quality.low ? 16 : 22) : (quality.low ? 10 : 14);
    const grid = hexGrid(N, TILE_R);
    const n = grid.xs.length;
    const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), tid = new Float32Array(n), hd = new Float32Array(n), sh = new Float32Array(n);
    const uvS = t.terrain === 'feld' ? 0.45 : 0.85;
    for (let i = 0; i < n; i++) {
      const lx = grid.xs[i], lz = grid.zs[i];
      let y = heightAt(t, lx, lz);
      if (grid.ring[i] === N) y = -0.012;
      pos[i * 3] = t.cx + lx; pos[i * 3 + 1] = y; pos[i * 3 + 2] = t.cz + lz;
      uv[i * 2] = (t.cx + lx) * uvS; uv[i * 2 + 1] = (t.cz + lz) * uvS;
      tid[i] = h.id; hd[i] = hexD(lx, lz);
      // Übergang in den Strand an den Meeresseiten, mit unregelmäßiger Kante
      let shv = 0;
      for (const [dx, dz] of outerEdges[hi]) {
        const dist = 0.866025 * TILE_R - (lx * dx + lz * dz);
        const wob = 0.045 * N1.noise((t.cx + lx) * 5.5, (t.cz + lz) * 5.5) + 0.02 * N2.noise((t.cx + lx) * 14, (t.cz + lz) * 14);
        shv = Math.max(shv, 1 - smooth(0.0, 0.17, dist + wob));
      }
      sh[i] = shv;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('tileId', new THREE.BufferAttribute(tid, 1));
    g.setAttribute('hexd', new THREE.BufferAttribute(hd, 1));
    g.setAttribute('shore', new THREE.BufferAttribute(sh, 1));
    g.setIndex(grid.idx);
    g.computeVertexNormals();
    // Wenn die Dreiecke nach unten zeigen: Reihenfolge umdrehen
    if (g.attributes.normal.getY(0) < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const tmp = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = tmp; } g.computeVertexNormals(); }
    const cols = new Float32Array(n * 3), nrm = g.attributes.normal;
    const nSum = new Float32Array(n), nCnt = new Float32Array(n), ix = g.index.array;
    for (let k = 0; k < ix.length; k += 3) {
      const a = ix[k], b = ix[k + 1], c = ix[k + 2], ya = pos[a * 3 + 1], yb = pos[b * 3 + 1], yc = pos[c * 3 + 1];
      nSum[a] += yb + yc; nSum[b] += ya + yc; nSum[c] += ya + yb; nCnt[a] += 2; nCnt[b] += 2; nCnt[c] += 2;
    }
    const aoK = t.terrain === 'gebirge' ? 7 : 11;
    for (let i = 0; i < n; i++) {
      const slope = 1 - nrm.getY(i);
      vertexColor(t, pos[i * 3 + 1], slope, pos[i * 3], pos[i * 3 + 2], grid.xs[i], grid.zs[i], col);
      const lap = nCnt[i] ? nSum[i] / nCnt[i] - pos[i * 3 + 1] : 0;
      col.multiplyScalar(1 - Math.max(-0.07, Math.min(0.3, lap * aoK)));
      // feine dunklere Grenze zwischen zwei Feldern (wie ein Feldrain)
      if (grid.ring[i] === N) col.multiplyScalar(0.8); else if (grid.ring[i] === N - 1) col.multiplyScalar(0.93);
      cols[i * 3] = col.r; cols[i * 3 + 1] = col.g; cols[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    (byType[t.terrain] = byType[t.terrain] || []).push(g);
  });
  const terrainMeshes = [];
  for (const [type, parts] of Object.entries(byType)) {
    const geo = keep(mergeGeometries(parts));
    parts.forEach((p) => p.dispose());
    const mat = keep(patchTerrainMaterial(new THREE.MeshLambertMaterial({ map: tex[type], vertexColors: true }), shared, tex.sand));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true; mesh.castShadow = type === 'gebirge' || type === 'huegel';
    mesh.userData.terrain = type;
    group.add(mesh); terrainMeshes.push(mesh);
  }

  // ---- Insel (Strand und Meeresboden) ----
  const centers = infos.map((t) => [t.cx, t.cz]);
  // Abstand zum Rand der Felder (negativ = unter einem Feld); weiter draußen mit unregelmäßiger Küstenlinie
  const sdExact = (x, z) => { let d = 1e9; for (const [cx, cz] of centers) { const v = hexD(x - cx, z - cz) * 0.866025 - 0.866025 * TILE_R; if (v < d) d = v; } return d; };
  // Vor den Häfen eine kleine Bucht, damit die Anleger im Wasser stehen
  const bays = board.harbors.map((hb) => { const s = board.sea[hb.sea], [v1, v2] = board.edges[hb.edge].v.map((v) => board.vertices[v]); return [s.x * SCALE * 0.7 + (v1.x + v2.x) / 2 * SCALE * 0.3, s.y * SCALE * 0.7 + (v1.y + v2.y) / 2 * SCALE * 0.3]; });
  const bay = (x, z) => { let b = 0; for (const [bx, bz] of bays) b = Math.max(b, Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / 0.2)); return b * 0.22; };
  const sdIsland = (x, z) => { const d = sdExact(x, z); return d <= 0 ? d : d + (0.07 * N2.noise(x * 1.7, z * 1.7) + 0.03 * N1.noise(x * 5, z * 5) + bay(x, z)) * smooth(0.0, 0.25, d); };
  // Strandhöhe: beginnt genau auf Höhe der Feldkante und fällt sanft zum Wasser ab
  const EDGE_Y = -0.012;
  const beachY = (sd, x, z) => EDGE_Y - 0.35 * smooth(0, 0.5, sd) - 0.8 * smooth(0.42, 1.7, sd) + 0.02 * N1.fbm(x * 3, z * 3, 2) * smooth(0.05, 0.2, sd);
  ctx.beachY = beachY; ctx.sdIsland = sdIsland;
  {
    const L = 6.0, RES = quality.low ? 140 : 210;
    const g = new THREE.PlaneGeometry(L * 2, L * 2, RES, RES); g.rotateX(-Math.PI / 2);
    const P = g.attributes.position, cols = new Float32Array(P.count * 3), uvA = g.attributes.uv;
    const dry = new THREE.Color(1, 0.97, 0.9), wet = new THREE.Color(0.76, 0.68, 0.54), bed = new THREE.Color(0.55, 0.6, 0.5), deep = new THREE.Color(0.28, 0.36, 0.38);
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i), sd = sdIsland(x, z);
      // unter den Feldern knapp unter der Kante (keine Fuge), weiter innen tiefer (unsichtbar)
      const y = sd < 0 ? EDGE_Y - 0.006 - 0.14 * smooth(0.06, 0.14, -sd) : beachY(sd, x, z);
      P.setY(i, y);
      uvA.setXY(i, x * 0.9, z * 0.9);
      col.copy(dry).lerp(wet, smooth(0.27, 0.37, sd) * 0.9).lerp(bed, smooth(0.4, 0.65, sd)).lerp(deep, smooth(0.65, 1.5, sd));
      cols[i * 3] = col.r; cols[i * 3 + 1] = col.g; cols[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    keep(g);
    const mesh = new THREE.Mesh(g, keep(new THREE.MeshLambertMaterial({ map: tex.sand, vertexColors: true })));
    mesh.receiveShadow = true; group.add(mesh);
  }
  // ---- Meer ----
  let water;
  {
    const E = 8, RES = 160, data = new Uint8Array(RES * RES * 4);
    for (let j = 0; j < RES; j++) for (let i = 0; i < RES; i++) {
      const x = ((i + 0.5) / RES * 2 - 1) * E, z = ((j + 0.5) / RES * 2 - 1) * E;
      const v = Math.max(0, Math.min(255, Math.round(sdIsland(x, z) / 2.5 * 255)));
      const k = (j * RES + i) * 4; data[k] = v; data[k + 1] = v; data[k + 2] = v; data[k + 3] = 255;
    }
    const shoreTex = keep(new THREE.DataTexture(data, RES, RES, THREE.RGBAFormat));
    shoreTex.magFilter = THREE.LinearFilter; shoreTex.minFilter = THREE.LinearFilter; shoreTex.needsUpdate = true;
    const mat = keep(waterMaterial(shoreTex, E, ctx.sunDir));
    mat.uniforms.uShore.value = shoreTex;
    mat.uniforms.uMacro.value = shared.macro.value;
    const g = keep(new THREE.PlaneGeometry(160, 160)); g.rotateX(-Math.PI / 2);
    water = new THREE.Mesh(g, mat); water.position.y = WATER_Y; water.renderOrder = 2;
    group.add(water);
  }

  // ---- Deko ----
  const props = new MD.GB();
  const inst = { conifer: [], leaf: [], bush: [], sheep: [], rock: [], bricks: [], hay: [], boat: [], tuft: [], driftwood: [] };
  const mtx = (x, y, z, ry, s, sy) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, sy || s, s));
  const windmills = [];
  const density = quality.low ? 0.6 : 1;
  const groundY = (t, x, z, r = 0.035) => {
    let m = heightAt(t, x, z);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; m = Math.min(m, heightAt(t, x + Math.cos(a) * r, z + Math.sin(a) * r)); }
    return m - 0.004;
  };
  // leichte Farbabweichung je Baum (nicht alle gleich grün)
  const tint = (R, k) => [k * (0.9 + R() * 0.16), k * (0.94 + R() * 0.1), k * (0.84 + R() * 0.16)];
  board.hexes.forEach((h, hi) => {
    const t = infos[hi], R = rng(h.id * 31 + 7);
    const placed = [];
    const free = (x, z, minD, rMin = 0.42) => {
      const r = Math.hypot(x, z), d = hexD(x, z);
      if (d > 0.8 || r < rMin + (z > 0 ? 0.04 : 0)) return false;
      if (Math.hypot(x - ROBBER_SPOT[0], z - ROBBER_SPOT[1]) < 0.2) return false;
      if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < Math.max(minD, p[2]))) return false;
      return true;
    };
    const sample = (count, minD, cb, rMin) => {
      let made = 0;
      for (let k = 0; k < count * 40 && made < count; k++) {
        const x = (R() * 2 - 1) * 0.85, z = (R() * 2 - 1) * 0.85;
        if (!free(x, z, minD, rMin)) continue;
        placed.push([x, z, minD]); made++;
        cb(x, z, groundY(t, x, z));
      }
    };
    const W = (x, z) => [t.cx + x, t.cz + z];
    const reserve = (x, z, r) => placed.push([x, z, r]);
    switch (t.terrain) {
      case 'wald': {
        const [lx, lz] = t.spot2; reserve(lx, lz, 0.12);
        { const [wx, wz] = W(lx, lz); MD.props.logs(props, wx, heightAt(t, lx, lz), wz, R() * 3); }
        sample(Math.round(44 * density), 0.075, (x, z, y) => {
          const [wx, wz] = W(x, z), s = 0.95 + R() * 0.5;
          (R() < 0.66 ? inst.conifer : inst.leaf).push([mtx(wx, y - 0.003, wz, R() * 6.3, s), tint(R, 0.82 + R() * 0.3)]);
        });
        sample(Math.round(10 * density), 0.05, (x, z, y) => { const [wx, wz] = W(x, z); inst.tuft.push([mtx(wx, y, wz, R() * 6.3, 0.8 + R() * 0.4), 0.75]); }, 0.3);
        sample(3, 0.08, (x, z, y) => { const [wx, wz] = W(x, z); inst.bush.push([mtx(wx, y, wz, R() * 6.3, 0.9 + R() * 0.4), 0.9]); });
        break;
      }
      case 'huegel': {
        const [px, pz] = t.spot; reserve(px, pz, 0.16);
        const [kx, kz] = t.spot2; if (Math.hypot(kx - px, kz - pz) > 0.25) { reserve(kx, kz, 0.1); const [wx, wz] = W(kx, kz); MD.props.kiln(props, wx, heightAt(t, kx, kz) - 0.005, wz); }
        sample(3, 0.12, (x, z, y) => { const [wx, wz] = W(x, z); inst.bricks.push([mtx(wx, y, wz, R() * 6.3, 1.1 + R() * 0.3), 1]); });
        sample(4, 0.08, (x, z, y) => { const [wx, wz] = W(x, z); inst.rock.push([mtx(wx, y, wz, R() * 6.3, 0.7 + R() * 0.6), 0.95]); });
        sample(Math.round(6 * density), 0.08, (x, z, y) => { const [wx, wz] = W(x, z); inst.bush.push([mtx(wx, y, wz, R() * 6.3, 0.8 + R() * 0.5), 1]); });
        break;
      }
      case 'weide': {
        // Zaun im Bogen
        const a0 = R() * Math.PI * 2, pts = [];
        for (let i = 0; i <= 6; i++) { const a = a0 + i * 0.2, x = Math.cos(a) * 0.62, z = Math.sin(a) * 0.62; if (hexD(x, z) < 0.82 && Math.hypot(x - ROBBER_SPOT[0], z - ROBBER_SPOT[1]) > 0.2) { const [wx, wz] = W(x, z); pts.push([wx, wz, heightAt(t, x, z)]); placed.push([x, z, 0.05]); } else if (pts.length) break; }
        if (pts.length > 1) MD.props.fence(props, pts, 0);
        sample(Math.round(7 * density) + 1, 0.11, (x, z, y) => { const [wx, wz] = W(x, z); inst.sheep.push([mtx(wx, y, wz, R() * 6.3, 1.15 + R() * 0.25), R() < 0.12 ? [0.62, 0.5, 0.42] : [0.94 + R() * 0.08, 0.92 + R() * 0.08, 0.86 + R() * 0.08]]); });
        sample(Math.round(4 * density), 0.1, (x, z, y) => { const [wx, wz] = W(x, z); inst.bush.push([mtx(wx, y, wz, R() * 6.3, 0.9 + R() * 0.5), 1]); });
        sample(1, 0.15, (x, z, y) => { const [wx, wz] = W(x, z); inst.leaf.push([mtx(wx, y, wz, R() * 6.3, 1.1), tint(R, 1)]); });
        sample(Math.round(22 * density), 0.045, (x, z, y) => { const [wx, wz] = W(x, z); inst.tuft.push([mtx(wx, y, wz, R() * 6.3, 0.7 + R() * 0.5, 0.6 + R() * 0.5), [0.95, 1.05, 0.85]]); }, 0.3);
        break;
      }
      case 'feld': {
        const [mx, mz] = t.spot; reserve(mx, mz, 0.16);
        const [wx, wz] = W(mx, mz);
        const hub = MD.props.windmill(props, wx, heightAt(t, mx, mz) - 0.004, wz, 0.3 + R() * 0.6);
        windmills.push({ hub, rot: 0.3, phase: R() * 6 });
        windmills[windmills.length - 1].rot = Math.atan2(hub.x - wx, hub.z - wz);
        sample(5, 0.1, (x, z, y) => { const [ax, az] = W(x, z); inst.hay.push([mtx(ax, y, az, R() * 6.3, 1), 1]); });
        if (R() < 0.6) { const [sx, sz] = t.spot2; if (free(sx, sz, 0.12)) { reserve(sx, sz, 0.1); const [ax, az] = W(sx, sz); MD.props.well(props, ax, heightAt(t, sx, sz), az); } }
        break;
      }
      case 'gebirge': {
        sample(Math.round(9 * density), 0.09, (x, z, y) => { if (y > 0.3) return; const g = Math.min(y, groundY(t, x, z, 0.06)); const [wx, wz] = W(x, z); inst.rock.push([mtx(wx, g - 0.008, wz, R() * 6.3, 0.9 + R() * 0.9), 0.85 + R() * 0.2]); });
        sample(Math.round(10 * density), 0.07, (x, z, y) => { if (y > 0.2) return; const [wx, wz] = W(x, z); inst.conifer.push([mtx(wx, y - 0.003, wz, R() * 6.3, 0.65 + R() * 0.3), tint(R, 0.75)]); });
        break;
      }
      case 'wueste': {
        const [rx, rz] = [-0.18, -0.12]; reserve(rx, rz, 0.25);
        const [wx, wz] = W(rx, rz); MD.props.ruin(props, wx, heightAt(t, rx, rz) - 0.01, wz, R() * 6.3, R);
        sample(5, 0.08, (x, z, y) => { const [ax, az] = W(x, z); inst.rock.push([mtx(ax, y, az, R() * 6.3, 0.7 + R() * 0.7), 1.1]); }, 0.3);
        sample(3, 0.1, (x, z, y) => { const [ax, az] = W(x, z); inst.bush.push([mtx(ax, y, az, R() * 6.3, 0.7 + R() * 0.3), -1]); }, 0.3);
        break;
      }
    }
    // Zahlenchip-Sockel
    if (h.num) MD.props.plinth(props, t.cx, -0.004, t.cz);
  });
  // Strand: Felsen, Büsche, Dünengras, Treibholz, Kiesel und Felsen im flachen Wasser
  {
    const R = rng(99);
    const harborPts = board.harbors.map((hb) => { const [a, b] = board.edges[hb.edge].v.map((v) => board.vertices[v]); return [(a.x + b.x) / 2 * SCALE, (a.y + b.y) / 2 * SCALE]; });
    const nearHarbor = (x, z, d) => harborPts.some(([hx, hz]) => Math.hypot(hx - x, hz - z) < d);
    const scatter = (count, sdMin, sdMax, harborD, cb) => {
      let made = 0;
      for (let k = 0; k < count * 120 && made < count; k++) {
        const a = R() * Math.PI * 2, r = 2.6 + R() * 2.6, x = Math.cos(a) * r, z = Math.sin(a) * r;
        const sd = sdIsland(x, z);
        if (sd < sdMin || sd > sdMax || nearHarbor(x, z, harborD)) continue;
        cb(x, beachY(sd, x, z), z, sd); made++;
      }
    };
    const dens = quality.low ? 0.6 : 1;
    scatter(14, 0.08, 0.3, 0.55, (x, y, z) => inst.rock.push([mtx(x, y - 0.004, z, R() * 6, 1 + R() * 1.4), 0.9]));
    scatter(10, 0.03, 0.18, 0.5, (x, y, z) => inst.bush.push([mtx(x, y, z, R() * 6, 0.7 + R() * 0.4), [1.15, 1.12, 0.95]]));
    // Dünengras in Grüppchen nahe den Feldern
    scatter(Math.round(36 * dens), 0.015, 0.16, 0.35, (x, y, z) => {
      for (let j = 0, n = 2 + Math.floor(R() * 4); j < n; j++) {
        const gx = x + (R() - 0.5) * 0.14, gz = z + (R() - 0.5) * 0.14, sd = sdIsland(gx, gz);
        if (sd < 0.005 || sd > 0.22) continue;
        inst.tuft.push([mtx(gx, beachY(sd, gx, gz) - 0.003, gz, R() * 6.3, 0.8 + R() * 0.6, 0.9 + R() * 0.7), [1.12, 1.08, 0.86]]);
      }
    });
    scatter(Math.round(9 * dens), 0.12, 0.33, 0.4, (x, y, z) => inst.driftwood.push([mtx(x, y, z, R() * 6.3, 0.8 + R() * 0.6), 1]));
    scatter(Math.round(40 * dens), 0.2, 0.36, 0.3, (x, y, z) => inst.rock.push([mtx(x, y - 0.006, z, R() * 6, 0.25 + R() * 0.3), 0.85 + R() * 0.25]));
    scatter(Math.round(10 * dens), 0.42, 0.75, 0.6, (x, y, z) => inst.rock.push([mtx(x, y + 0.02, z, R() * 6, 1.8 + R() * 2, 1.6 + R() * 2.2), 0.72]));
  }

  // ---- Häfen ----
  const signs = [];
  const RB = rng(4242);
  board.harbors.forEach((hb, i) => {
    const s = board.sea[hb.sea];
    const [v1, v2] = board.edges[hb.edge].v.map((v) => board.vertices[v]);
    const sx = s.x * SCALE, sz = s.y * SCALE, mx = (v1.x + v2.x) / 2 * SCALE, mz = (v1.y + v2.y) / 2 * SCALE;
    const cx = sx * 0.7 + mx * 0.3, cz = sz * 0.7 + mz * 0.3;
    const deckY = -0.2;
    [v1, v2].forEach((v) => {
      const vx = v.x * SCALE, vz = v.y * SCALE;
      const dx = cx - vx, dz = cz - vz, len = Math.hypot(dx, dz);
      const a = new THREE.Vector3(vx + dx / len * 0.05, -0.03, vz + dz / len * 0.05);
      const b = new THREE.Vector3(cx - dx / len * 0.17, deckY + 0.005, cz - dz / len * 0.17);
      pier(props, a, b);
    });
    MD.props.harborDeck(props, cx, deckY, cz);
    const info = ctx.harborInfo(hb.type);
    const mat = keep(patchCloud(new THREE.MeshLambertMaterial({ map: keep(harborTexture(hb.type, info.icon, info.name)) }), shared));
    const sg = keep(new THREE.CircleGeometry(0.2, 40).rotateX(-Math.PI / 2));
    const sign = new THREE.Mesh(sg, mat); sign.position.set(cx, deckY + 0.017, cz); sign.receiveShadow = true;
    group.add(sign); signs.push(sign);
    // Boot daneben
    const ox = -(cz - mz), oz = cx - mx, ol = Math.hypot(ox, oz) || 1;
    const side = i % 2 ? 1 : -1;
    inst.boat.push([mtx(cx + ox / ol * 0.33 * side, WATER_Y - 0.012, cz + oz / ol * 0.33 * side, Math.atan2(-(cz - mz), cx - mx) + (RB() - 0.5), 1.05), 1]);
  });

  // ---- Zahlenchips ----
  const tokens = [];
  const tokTex = {};
  board.hexes.forEach((h, hi) => {
    if (!h.num) return;
    const t = infos[hi];
    if (!tokTex[h.num]) tokTex[h.num] = keep(tokenTexture(h.num));
    const mat = keep(patchCloud(new THREE.MeshLambertMaterial({ map: tokTex[h.num] }), shared));
    const g = keep(new THREE.CircleGeometry(0.25, 40).rotateX(-Math.PI / 2));
    const m = new THREE.Mesh(g, mat); m.position.set(t.cx, 0.048, t.cz); m.receiveShadow = true;
    m.userData.hex = h.id; m.userData.mat = mat;
    group.add(m); tokens.push(m);
  });

  // ---- Instanzen erzeugen ----
  const geos = ctx.geos;
  const animated = {};
  const makeInst = (name, geo, mat, list, shadow = true) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    const c = new THREE.Color();
    list.forEach(([m, k], i) => {
      im.setMatrixAt(i, m);
      if (Array.isArray(k)) c.setRGB(k[0], k[1], k[2]); else if (k < 0) c.setRGB(0.62, 0.5, 0.32); else c.setRGB(k, k, k);
      im.setColorAt(i, c);
    });
    im.castShadow = shadow; im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
    return im;
  };
  makeInst('conifer', geos.conifer, natureMat, inst.conifer);
  makeInst('leaf', geos.leaf, natureMat, inst.leaf);
  makeInst('bush', geos.bush, natureMat, inst.bush);
  makeInst('sheep', geos.sheep, natureMat, inst.sheep);
  makeInst('rock', geos.rock, natureMat, inst.rock);
  makeInst('bricks', geos.bricks, atlasMat, inst.bricks);
  makeInst('hay', geos.hay, atlasMat, inst.hay);
  makeInst('tuft', geos.tuft, natureMat, inst.tuft, false);
  makeInst('driftwood', geos.driftwood, natureMat, inst.driftwood);
  const boats = makeInst('boat', geos.boat, atlasMat, inst.boat, false);
  if (boats) animated.boats = { mesh: boats, base: inst.boat.map(([m]) => m.clone()) };
  if (windmills.length) {
    const im = new THREE.InstancedMesh(geos.blades, atlasMat, windmills.length);
    im.castShadow = false; group.add(im);
    animated.windmills = { mesh: im, list: windmills };
  }
  // ---- Requisiten ----
  {
    const g = keep(props.build());
    const mesh = new THREE.Mesh(g, atlasMat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
  }

  function pier(gb, a, b) {
    const dir = b.clone().sub(a), len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.clone().normalize());
    const mid = a.clone().add(b).multiplyScalar(0.5);
    gb.add(new THREE.BoxGeometry(len, 0.014, 0.075), { m: new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)), reg: 'plank', col: 0x9a7048 });
    const n = Math.max(2, Math.round(len / 0.15)), side = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(0.04);
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      if (p.y > -0.08 && i < n) continue;
      [1, -1].forEach((s) => { const top = p.y - 0.005, bot = -0.62; gb.add(new THREE.CylinderGeometry(0.009, 0.009, top - bot, 6), { m: MD.T(p.x + side.x * s, (top + bot) / 2, p.z + side.z * s), reg: 'plank', col: 0x5a3a1e }); });
    }
  }

  // Feldmitten und Räuberplätze für die Steuerung
  const hexCenters = infos.map((t) => new THREE.Vector3(t.cx, 0, t.cz));
  const robberPos = infos.map((t) => new THREE.Vector3(t.cx + ROBBER_SPOT[0], heightAt(t, ROBBER_SPOT[0], ROBBER_SPOT[1]), t.cz + ROBBER_SPOT[1]));

  return {
    group, terrainMeshes, tokens, signs, water, animated, hexCenters, robberPos, infos,
    dispose() {
      group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
      disposables.forEach((d) => d.dispose && d.dispose());
    },
  };
}
