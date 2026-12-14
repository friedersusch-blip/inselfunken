// Echte 3D-Würfel: kleine Physik-Simulation (Stöße, Reibung), danach wird die Augenzahl
// so gedreht, dass oben genau der Wert vom Gastgeber liegt.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { diceFace, blobTexture } from './textures.js';

// Seitenreihenfolge der Box: +x, -x, +y, -y, +z, -z (Gegenseiten ergeben 7)
const FACE_VAL = [3, 4, 1, 6, 2, 5];
const VAL_N = { 1: [0, 1, 0], 6: [0, -1, 0], 3: [1, 0, 0], 4: [-1, 0, 0], 2: [0, 0, 1], 5: [0, 0, -1] };
const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((a) => new THREE.Vector3(...a));
const CORNERS = [];
for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) CORNERS.push(new THREE.Vector3(x, y, z));

// ---------- Simulation ----------
export function simulate(bounds, seedRand = Math.random) {
  const R = seedRand, G = 32, DT = 1 / 240, E = 0.38, MU = 0.45, INV_I = 6; // Würfel Kantenlänge 1, Masse 1
  const { hx, hz } = bounds;
  const from = Math.floor(R() * 3); // 0 unten, 1 links, 2 rechts
  const dice = [0, 1].map((k) => {
    const b = { p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), w: new THREE.Vector3(), inside: false, rest: 0 };
    const off = (k - 0.5) * 1.5;
    if (from === 0) { b.p.set(off + (R() - 0.5), 2.2 + R(), hz + 1.4); b.v.set((R() - 0.5) * 3 - off * 0.8, 1.5 + R() * 2, -(hz * 1.15 + 5 + R() * 3)); }
    else { const s = from === 1 ? -1 : 1; b.p.set(s * (hx + 1.4), 2.2 + R(), off + (R() - 0.5)); b.v.set(-s * (hx * 1.1 + 5 + R() * 3), 1.5 + R() * 2, (R() - 0.5) * 3 - off * 0.8); }
    b.q.setFromEuler(new THREE.Euler(R() * 6.3, R() * 6.3, R() * 6.3));
    b.w.set((R() - 0.5) * 30, (R() - 0.5) * 20, (R() - 0.5) * 30);
    return b;
  });
  const frames = [];
  const r = new THREE.Vector3(), p = new THREE.Vector3(), vr = new THREE.Vector3(), n = new THREE.Vector3(), rn = new THREE.Vector3(), t = new THREE.Vector3(), tmp = new THREE.Vector3();
  const dq = new THREE.Quaternion();
  const walls = [[0, 1, 0, 0], [1, 0, 0, hx], [-1, 0, 0, hx], [0, 0, 1, hz], [0, 0, -1, hz]]; // n·p + d >= 0
  let time = 0, restAt = null;
  const maxT = 2.6;
  for (let step = 0; time < maxT; step++) {
    time += DT;
    for (const b of dice) {
      if (b.done) continue;
      b.v.y -= G * DT;
      b.p.addScaledVector(b.v, DT);
      dq.set(b.w.x * DT * 0.5, b.w.y * DT * 0.5, b.w.z * DT * 0.5, 0).multiply(b.q);
      b.q.set(b.q.x + dq.x, b.q.y + dq.y, b.q.z + dq.z, b.q.w + dq.w).normalize();
      if (!b.inside && Math.abs(b.p.x) < hx - 0.6 && Math.abs(b.p.z) < hz - 0.6) b.inside = true;
      let contact = false;
      for (let it = 0; it < 2; it++) {
        for (let wi = 0; wi < walls.length; wi++) {
          if (wi > 0 && !b.inside) continue;
          const [nx, ny, nz, d] = walls[wi]; n.set(nx, ny, nz);
          let maxPen = 0;
          for (const c of CORNERS) {
            r.copy(c).applyQuaternion(b.q); p.copy(b.p).add(r);
            const depth = -(n.dot(p) + d);
            if (depth <= 0) continue;
            if (wi === 0) contact = true;
            maxPen = Math.max(maxPen, depth);
            vr.copy(b.w).cross(r).add(b.v);
            const vn = vr.dot(n);
            if (vn >= 0) continue;
            rn.copy(r).cross(n);
            const k = 1 + INV_I * rn.lengthSq();
            const e = Math.abs(vn) < 1.2 ? 0 : E;
            const j = (-(1 + e) * vn) / k;
            b.v.addScaledVector(n, j);
            b.w.addScaledVector(rn, INV_I * j);
            // Reibung
            vr.copy(b.w).cross(r).add(b.v);
            t.copy(vr).addScaledVector(n, -vr.dot(n));
            const vt = t.length();
            if (vt > 1e-5) {
              t.divideScalar(vt);
              tmp.copy(r).cross(t);
              const kt = 1 + INV_I * tmp.lengthSq();
              const jt = Math.max(-MU * j, -vt / kt);
              b.v.addScaledVector(t, jt);
              b.w.addScaledVector(tmp, INV_I * jt);
            }
          }
          if (maxPen > 0) b.p.addScaledVector(n, maxPen * 0.9);
        }
      }
      if (contact) { b.w.multiplyScalar(0.992); b.v.x *= 0.995; b.v.z *= 0.995; }
      else b.w.multiplyScalar(0.9995);
      const still = contact && b.v.length() < 0.12 && b.w.length() < 0.25;
      b.rest = still ? b.rest + 1 : 0;
    }
    // Würfel untereinander (als Kugeln)
    {
      const a = dice[0], c = dice[1];
      tmp.copy(c.p).sub(a.p); const dist = tmp.length(), minD = 1.12;
      if (dist < minD && dist > 1e-4) {
        n.copy(tmp).divideScalar(dist);
        const push = (minD - dist) / 2;
        a.p.addScaledVector(n, -push); c.p.addScaledVector(n, push);
        const rel = vr.copy(c.v).sub(a.v).dot(n);
        if (rel < 0) { const j = -(1 + 0.4) * rel / 2; a.v.addScaledVector(n, -j); c.v.addScaledVector(n, j); a.w.addScaledVector(tmp.set(n.z, 0, -n.x), j * 2); c.w.addScaledVector(tmp.set(-n.z, 0, n.x), j * 2); }
      }
    }
    if (step % 4 === 0) frames.push(dice.map((b) => [b.p.x, b.p.y, b.p.z, b.q.x, b.q.y, b.q.z, b.q.w]));
    if (dice.every((b) => b.rest > 30)) { restAt = time; break; }
  }
  // Am Ende sauber auf eine Seite legen
  const finals = dice.map((b) => {
    let best = 0, bi = 2;
    AXES.forEach((ax, i) => { const y = ax.clone().applyQuaternion(b.q).y; if (y > best) { best = y; bi = i; } });
    const up = AXES[bi].clone().applyQuaternion(b.q);
    const fix = new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3(0, 1, 0));
    const q = fix.multiply(b.q.clone());
    return { topLocal: AXES[bi].clone(), q, p: b.p.clone().setY(0.5) };
  });
  const settle = 10;
  const last = frames[frames.length - 1];
  for (let i = 1; i <= settle; i++) {
    const f = i / settle;
    frames.push(dice.map((b, k) => {
      const q0 = new THREE.Quaternion(last[k][3], last[k][4], last[k][5], last[k][6]);
      const q = q0.slerp(finals[k].q, f);
      return [last[k][0], last[k][1] + (0.5 - last[k][1]) * f, last[k][2], q.x, q.y, q.z, q.w];
    }));
  }
  return { frames, finals, dt: DT * 4, restAt };
}

// ---------- Darstellung ----------
export function createDice() {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.5, 100);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a60, 1.3));
  const dl = new THREE.DirectionalLight(0xfff4e0, 2.2); dl.position.set(-4, 10, 5); scene.add(dl);
  const geo = new RoundedBoxGeometry(1, 1, 1, 3, 0.14);
  const mats = FACE_VAL.map((v) => new THREE.MeshStandardMaterial({ map: diceFace(v), roughness: 0.32, metalness: 0, transparent: true }));
  const blobTex = blobTexture();
  const dice = [0, 1].map(() => {
    const m = new THREE.Mesh(geo, mats);
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }));
    scene.add(m); scene.add(blob);
    return { m, blob };
  });
  let bounds = { hx: 4, hz: 3 }, anim = null;
  function layout(aspect, width = 800) {
    cam.aspect = aspect;
    const H = width < 520 ? 13.5 : 17; // auf kleinen Bildschirmen größere Würfel
    cam.position.set(0, H, H * 0.28); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    // sichtbaren Bereich auf dem Boden bestimmen
    const ray = new THREE.Raycaster(), pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
    const xs = [], zs = [];
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1], [0, -1]]) { ray.setFromCamera(new THREE.Vector2(x, y), cam); if (ray.ray.intersectPlane(pl, hit)) { xs.push(Math.abs(hit.x)); zs.push(hit.z); } }
    bounds = { hx: Math.max(2.2, Math.min(...xs) - 0.9), hz: Math.max(1.8, Math.min(-Math.min(...zs), Math.max(...zs)) - 0.9) };
  }
  layout(1);
  function roll(values, onSettled) {
    const sim = simulate(bounds);
    const fixes = sim.finals.map((f, k) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...VAL_N[values[k]]), f.topLocal));
    anim = { sim, fixes, start: performance.now(), onSettled, settledFired: false, total: sim.frames.length * sim.dt };
    dice.forEach((d) => { d.m.visible = true; d.blob.visible = true; mats.forEach((mt) => (mt.opacity = 1)); });
  }
  const q = new THREE.Quaternion();
  function update(now) {
    if (!anim) return false;
    const t = Math.max(0, (now - anim.start) / 1000);
    const { frames, dt } = anim.sim;
    const fi = Math.min(frames.length - 1, t / dt), i0 = Math.floor(fi), i1 = Math.min(frames.length - 1, i0 + 1), f = fi - i0;
    dice.forEach((d, k) => {
      const a = frames[i0][k], b = frames[i1][k];
      d.m.position.set(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
      q.set(a[3], a[4], a[5], a[6]).slerp(new THREE.Quaternion(b[3], b[4], b[5], b[6]), f);
      d.m.quaternion.copy(q).multiply(anim.fixes[k]);
      const h = Math.max(0, d.m.position.y - 0.5);
      d.blob.position.set(d.m.position.x + h * 0.15, 0.01, d.m.position.z + h * 0.1);
      const s = 1.7 + h * 0.25; d.blob.scale.set(s, 1, s);
      d.blob.material.opacity = 0.9 / (1 + h * 0.5);
    });
    if (t >= anim.total && !anim.settledFired) { anim.settledFired = true; anim.onSettled && anim.onSettled(); }
    const hold = 1.5, fade = 0.45;
    if (t > anim.total + hold) {
      const o = Math.max(0, 1 - (t - anim.total - hold) / fade);
      mats.forEach((mt) => (mt.opacity = o));
      dice.forEach((d) => { d.blob.material.opacity *= o; d.m.position.y += (1 - o) * 0.6; });
      if (o <= 0) { anim = null; dice.forEach((d) => { d.m.visible = false; d.blob.visible = false; }); return false; }
    }
    return true;
  }
  function render(renderer) {
    if (!anim) return;
    const ac = renderer.autoClear;
    renderer.autoClear = false; renderer.clearDepth(); renderer.render(scene, cam); renderer.autoClear = ac;
  }
  dice.forEach((d) => { d.m.visible = false; d.blob.visible = false; });
  return { layout, roll, update, render, get active() { return !!anim; } };
}
