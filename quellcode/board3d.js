// Inselfunken – 3D-Spielbrett (three.js). Zeigt den Spielstand, Eingaben laufen über onPick.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as TX from './3d/textures.js';
import * as MD from './3d/models.js';
import { buildWorld, SCALE, patchCloud } from './3d/terrain.js';
import { createDice } from './3d/dice.js';

export function supported() {
  try {
    if (!window.WebGL2RenderingContext) return false;
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext();
    return true;
  } catch (e) { return false; }
}

const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function create(container, opts = {}) {
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const mobile = coarse || Math.min(window.screen.width, window.screen.height) < 700;
  const cores = navigator.hardwareConcurrency || 4;
  const quality = { mobile, low: mobile && cores <= 4 };
  const dpr = window.devicePixelRatio || 1;

  const renderer = new THREE.WebGLRenderer({ antialias: dpr < 1.5 || !mobile, powerPreference: 'high-performance', stencil: false });
  let pixelRatio = Math.min(dpr, mobile ? 1.6 : 2);
  const minPR = Math.min(dpr, 1);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
  container.appendChild(canvas);
  TX.setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

  // ---------- Szene ----------
  const scene = new THREE.Scene();
  scene.background = TX.skyTexture(quality.low);
  scene.backgroundRotation.y = 0.6;
  scene.fog = new THREE.Fog(0xcfe6ee, 26, 70);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  const hemi = new THREE.HemisphereLight(0xd6ebff, 0x6a5638, 1.25);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
  sun.position.set(-6, 11, 7);
  sun.castShadow = true;
  const sm = quality.low ? 1024 : mobile ? 1536 : 2048;
  sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -6.5, right: 6.5, top: 6.5, bottom: -6.5, near: 2, far: 32 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);
  const sunDir = sun.position.clone().normalize();

  // ---------- gemeinsame Ressourcen ----------
  const tex = TX.groundTextures(quality.low);
  const atlas = TX.atlasTexture();
  const shared = { tileState: { value: new Array(19).fill(0) }, time: { value: 0 }, macro: { value: TX.macroTexture() } };
  const natureMat = patchCloud(new THREE.MeshLambertMaterial({ vertexColors: true }), shared, 0.24);
  const atlasMat = patchCloud(new THREE.MeshLambertMaterial({ map: atlas, vertexColors: true }), shared, 0.24);
  const buildMat = patchCloud(new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.8, metalness: 0 }), shared, 0.24);
  const geos = {
    conifer: MD.coniferGeometry(), leaf: MD.leafTreeGeometry(), bush: MD.bushGeometry(), sheep: MD.sheepGeometry(), rock: MD.rockGeometry(),
    bricks: MD.bricksGeometry(), hay: MD.hayGeometry(), boat: MD.boatGeometry(), blades: MD.bladesGeometry(), tuft: MD.tuftGeometry(), driftwood: MD.driftwoodGeometry(),
  };
  const playerGeo = {};
  const pGeo = (kind, color) => { const k = kind + color; if (!playerGeo[k]) playerGeo[k] = kind === 'huette' ? MD.hutGeometry(color) : kind === 'turm' ? MD.towerGeometry(color) : MD.roadGeometry(color); return playerGeo[k]; };

  // ---------- Kamera-Steuerung ----------
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.12;
  controls.screenSpacePanning = false;
  controls.minDistance = 2.6; controls.maxDistance = 26;
  controls.maxPolarAngle = 1.2; controls.minPolarAngle = 0;
  controls.rotateSpeed = mobile ? 0.7 : 0.8; controls.zoomSpeed = 1.0; controls.panSpeed = 0.9;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  let activeUntil = 0, dragging = false, userMoved = false;
  const wake = (ms = 800) => { activeUntil = Math.max(activeUntil, performance.now() + ms); };
  controls.addEventListener('start', () => { dragging = true; userMoved = true; });
  controls.addEventListener('end', () => { dragging = false; wake(1200); });
  controls.addEventListener('change', () => {
    const t = controls.target;
    const r = Math.hypot(t.x, t.z), lim = 4.2;
    if (r > lim) { t.x *= lim / r; t.z *= lim / r; }
    t.y = 0;
    wake(400);
  });

  let W = 1, H = 1;
  function fitDistance(polar) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const aspect = W / H;
    const rx = 4.95, rz = 4.5 * Math.cos(polar) + 0.5;
    return Math.max(rz / tanV, rx / (tanV * aspect)) * 0.97;
  }
  function setView(polar, az, dist, target = new THREE.Vector3(0, 0, 0.1 + 0.45 * Math.sin(polar))) {
    controls.target.copy(target);
    const d = dist || fitDistance(polar);
    camera.position.set(target.x + d * Math.sin(polar) * Math.sin(az), target.y + d * Math.cos(polar), target.z + d * Math.sin(polar) * Math.cos(az));
    camera.lookAt(target);
    controls.update();
    wake(500);
  }
  const DEFAULT_POLAR = 0.66;
  function resetView() { userMoved = false; setView(W / H < 1 ? DEFAULT_POLAR * 0.78 : DEFAULT_POLAR, 0); }
  function topView() { userMoved = true; setView(0.02, 0, fitDistance(0) * 0.92); }

  function resize() {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    if (w === W && h === H) return;
    W = w; H = h;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    dice.layout(W / H, W);
    if (!userMoved) resetView();
    wake(300);
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
  if (ro) ro.observe(container); else window.addEventListener('resize', resize);

  // ---------- Würfel ----------
  const dice = createDice();

  // ---------- Dynamische Objekte ----------
  let world = null, boardKey = null, board = null;
  const dynGroup = new THREE.Group(); scene.add(dynGroup);
  // Gebäude und Pfade: ein InstancedMesh je Art und Farbe
  const sets = new Map();
  function getSet(kind, color, cap) {
    const k = kind + color;
    let s = sets.get(k);
    if (!s) {
      const mesh = new THREE.InstancedMesh(pGeo(kind, color), buildMat, cap);
      mesh.count = 0; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      dynGroup.add(mesh);
      s = { mesh, items: [] };
      sets.set(k, s);
    }
    return s;
  }
  const known = new Set();
  const prevBorn = new Map();
  let initialized = false;
  let pops = []; // laufende Bau-Animationen
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
  function writeSet(s, now) {
    let anim = false;
    s.items.forEach((it, i) => {
      let k = 1, dy = 0;
      if (it.born) { const t = Math.max(0, Math.min(1, (now - it.born) / 520)); if (t < 1) anim = true; k = Math.max(0.001, easeOutBack(t)); dy = (1 - Math.min(1, t * 1.6)) * 0.5; }
      _p.set(it.x, it.y + dy, it.z); _q.setFromEuler(_e.set(0, it.ry, 0)); _s.set(it.sx * k * it.sc, k * it.sc, k * it.sc);
      s.mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    s.mesh.count = s.items.length;
    s.mesh.instanceMatrix.needsUpdate = true;
    return anim;
  }
  // Ring-Welle beim Bauen
  const waveGeo = new THREE.RingGeometry(0.16, 0.2, 40).rotateX(-Math.PI / 2);
  const waves = [];
  function spawnWave(x, z, color) {
    const m = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
    m.position.set(x, 0.03, z); m.renderOrder = 5; dynGroup.add(m);
    waves.push({ m, born: performance.now() });
  }

  function syncPieces(state, now) {
    const vtx = board.vertices, edges = board.edges;
    sets.forEach((s) => (s.items = []));
    const seen = new Set();
    for (const [v, b] of Object.entries(state.buildings)) {
      const V = vtx[v], color = state.players[b.owner].color;
      const key = 'b' + v + b.type;
      seen.add(key);
      const s = getSet(b.type, color, 12);
      const born = known.has(key) || !initialized ? 0 : now;
      if (born) { spawnWave(V.x * SCALE, V.y * SCALE, color); prevBorn.set(key, born); }
      const ry = (((Number(v) * 37) % 7) - 3) * 0.12;
      s.items.push({ x: V.x * SCALE, y: 0, z: V.y * SCALE, ry, sx: 1, sc: b.type === 'turm' ? 1.22 : 1.3, born: born || prevBorn.get(key) || 0 });
    }
    for (const [e, o] of Object.entries(state.roads)) {
      const [a, c] = edges[e].v, A = vtx[a], C = vtx[c], color = state.players[o].color;
      const key = 'r' + e;
      seen.add(key);
      const s = getSet('pfad', color, 16);
      const born = known.has(key) || !initialized ? 0 : now;
      if (born) prevBorn.set(key, born);
      const dx = (C.x - A.x) * SCALE, dz = (C.y - A.y) * SCALE;
      s.items.push({ x: (A.x + C.x) / 2 * SCALE, y: 0, z: (A.y + C.y) / 2 * SCALE, ry: Math.atan2(-dz, dx), sx: Math.hypot(dx, dz) * 0.6 / 1, sc: 1, born: born || prevBorn.get(key) || 0 });
    }
    known.clear(); seen.forEach((k) => known.add(k));
    let anim = false;
    sets.forEach((s) => { if (writeSet(s, now)) { anim = true; s.dirty = true; } });
    return anim;
  }

  // ---------- Räuber ----------
  const robber = new THREE.Group();
  {
    const parts = MD.robberParts();
    const body = new THREE.Mesh(parts.body, patchCloud(new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.92 }), shared));
    body.castShadow = true; body.receiveShadow = true;
    const eyes = new THREE.Mesh(parts.eyes, new THREE.MeshBasicMaterial({ color: 0xffd34d }));
    const inner = new THREE.Group(); inner.add(body, eyes); inner.scale.setScalar(1.12);
    robber.add(inner); robber.userData.inner = inner; robber.userData.eyes = eyes;
    dynGroup.add(robber);
  }
  let robberHex = null, robberAnim = null;
  function syncRobber(hex, now) {
    if (!world) return;
    const to = world.robberPos[hex];
    if (robberHex === null || !initialized) { robber.position.copy(to); robberHex = hex; return; }
    if (hex !== robberHex) {
      robberAnim = { from: robber.position.clone(), to: to.clone(), start: now, dur: 900 };
      robberHex = hex;
    }
  }

  // ---------- Ziele (wo man bauen / hinziehen kann) ----------
  const markerMat = new THREE.MeshBasicMaterial({ color: 0xf2fdff, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false });
  const vMarkGeo = (() => { const gb = new MD.GB(); gb.add(new THREE.TorusGeometry(0.11, 0.022, 8, 32).rotateX(Math.PI / 2)); gb.add(new THREE.SphereGeometry(0.055, 16, 10)); return gb.build(); })();
  const tMarkGeo = new THREE.TorusGeometry(0.27, 0.026, 8, 40).rotateX(Math.PI / 2);
  const eMarkGeo = new THREE.CapsuleGeometry(0.042, 0.44, 4, 10).rotateZ(Math.PI / 2);
  const vMarks = new THREE.InstancedMesh(vMarkGeo, markerMat, 60);
  const tMarks = new THREE.InstancedMesh(tMarkGeo, markerMat, 12);
  const eMarks = new THREE.InstancedMesh(eMarkGeo, markerMat, 80);
  [vMarks, tMarks, eMarks].forEach((m) => { m.count = 0; m.frustumCulled = false; m.renderOrder = 10; dynGroup.add(m); });
  let targets = { kind: null, list: [], pos: [] };
  let hover = -1;
  function writeTargets(now) {
    const pulse = 1 + Math.sin(now / 180) * 0.12;
    markerMat.opacity = 0.62 + 0.3 * (0.5 + 0.5 * Math.sin(now / 180));
    const mark = targets.kind === 'vertex' ? (targets.turm ? tMarks : vMarks) : targets.kind === 'edge' ? eMarks : null;
    [vMarks, tMarks, eMarks].forEach((m) => { if (m !== mark) m.count = 0; });
    if (!mark) return;
    targets.pos.forEach((p, i) => {
      const k = (i === hover ? 1.45 : 1) * pulse;
      _p.copy(p); _q.setFromEuler(_e.set(0, p.ry || 0, 0)); _s.set(k, k, k);
      mark.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    mark.count = targets.pos.length;
    mark.instanceMatrix.needsUpdate = true;
  }

  // ---------- Spielstand übernehmen ----------
  function update(state, ctx) {
    const b = state.board;
    const key = b.hexes.map((h) => h.terrain + h.num).join() + '|' + b.harbors.map((x) => x.edge + x.type).join();
    const now = performance.now();
    if (key !== boardKey) {
      if (world) { scene.remove(world.group); world.dispose(); }
      board = b; boardKey = key;
      world = buildWorld(b, { tex, atlas, natureMat, atlasMat, buildMat, shared, quality, geos, sunDir, harborInfo: opts.harborInfo || ((t) => ({ icon: '⚓', name: t })) });
      scene.add(world.group);
      initialized = false; robberHex = null; known.clear(); prevBorn.clear();
      if (!userMoved) resetView();
    }
    board = b;
    const anim = syncPieces(state, now);
    syncRobber(state.ghost, now);
    initialized = true;
    // Feldzustände: 1 = Räuber, 2 = gewürfelte Zahl, 3 = wählbar
    const ts = shared.tileState.value; ts.fill(0);
    if (ctx.rolledNum) b.hexes.forEach((h) => { if (h.num === ctx.rolledNum && h.id !== state.ghost) ts[h.id] = 2; });
    ts[state.ghost] = 1;
    // Ziele
    targets = { kind: null, list: [], pos: [] };
    const t = ctx.targets || {};
    if (t.vertices && t.vertices.length) {
      targets = { kind: 'vertex', turm: !!t.turm, list: t.vertices.slice(), pos: t.vertices.map((v) => { const V = b.vertices[v]; return Object.assign(new THREE.Vector3(V.x * SCALE, t.turm ? 0.04 : 0.07, V.y * SCALE), { ry: 0 }); }) };
    } else if (t.edges && t.edges.length) {
      targets = { kind: 'edge', list: t.edges.slice(), pos: t.edges.map((e) => { const [a, c] = b.edges[e].v, A = b.vertices[a], C = b.vertices[c]; const dx = (C.x - A.x) * SCALE, dz = (C.y - A.y) * SCALE; return Object.assign(new THREE.Vector3((A.x + C.x) / 2 * SCALE, 0.06, (A.y + C.y) / 2 * SCALE), { ry: Math.atan2(-dz, dx) }); }) };
    } else if (t.hexes && t.hexes.length) {
      targets = { kind: 'hex', list: t.hexes.slice(), pos: t.hexes.map((h) => world.hexCenters[h].clone()) };
      t.hexes.forEach((h) => { ts[h] = 3; });
    }
    hover = -1;
    canvas.style.cursor = '';
    shadowsDirty = true;
    wake(anim ? 900 : 400);
  }

  // ---------- Antippen / Klicken ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), tmpV = new THREE.Vector3();
  function nearestTarget(x, y) {
    if (!targets.pos.length || targets.kind === 'hex') return -1;
    let best = -1, bd = Math.max(28, Math.min(W, H) * 0.06);
    targets.pos.forEach((p, i) => {
      tmpV.copy(p).project(camera);
      if (tmpV.z > 1) return;
      const sx = (tmpV.x + 1) / 2 * W, sy = (1 - tmpV.y) / 2 * H, d = Math.hypot(sx - x, sy - y);
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }
  function hexAt(x, y) {
    if (!world) return null;
    ndc.set((x / W) * 2 - 1, -(y / H) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(world.terrainMeshes, false);
    if (hits.length) { const h = hits[0], id = h.object.geometry.attributes.tileId.getX(h.face.a); return Math.round(id); }
    return null;
  }
  function pick(x, y) {
    if (!targets.kind || !opts.onPick) return;
    if (targets.kind === 'hex') {
      let h = hexAt(x, y);
      if (h === null || !targets.list.includes(h)) {
        let best = null, bd = Math.max(40, Math.min(W, H) * 0.09);
        targets.list.forEach((id) => { tmpV.copy(world.hexCenters[id]).project(camera); const sx = (tmpV.x + 1) / 2 * W, sy = (1 - tmpV.y) / 2 * H, d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; best = id; } });
        h = best;
      }
      if (h !== null && targets.list.includes(h)) opts.onPick('hex', h);
      return;
    }
    const i = nearestTarget(x, y);
    if (i >= 0) opts.onPick(targets.kind, targets.list[i]);
  }
  let down = null;
  const rel = (ev) => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  canvas.addEventListener('pointerdown', (ev) => { const [x, y] = rel(ev); down = { x, y, t: performance.now(), id: ev.pointerId, multi: !ev.isPrimary }; wake(500); });
  canvas.addEventListener('pointerup', (ev) => {
    if (!down || !ev.isPrimary) { down = null; return; }
    const [x, y] = rel(ev);
    const moved = Math.hypot(x - down.x, y - down.y), dt = performance.now() - down.t;
    if (moved < 10 && dt < 700) pick(x, y);
    down = null;
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse' || ev.buttons) return;
    const [x, y] = rel(ev);
    let h = -1;
    if (targets.kind === 'vertex' || targets.kind === 'edge') h = nearestTarget(x, y);
    const cur = targets.kind === 'hex' ? (targets.list.includes(hexAt(x, y)) ? 'pointer' : '') : h >= 0 ? 'pointer' : '';
    if (h !== hover) { hover = h; wake(200); }
    canvas.style.cursor = cur;
  });
  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
  canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); if (!disposed && opts.onLost) opts.onLost(); });

  // ---------- Würfeln ----------
  function rollDice(values, onSettled) {
    let fired = false;
    const once = () => { if (!fired) { fired = true; if (onSettled) onSettled(); } };
    // Im Hintergrund läuft keine Animation: Ergebnis sofort melden, nichts nachträglich abspielen
    if (document.visibilityState === 'hidden') { once(); return; }
    dice.layout(W / H, W); dice.roll(values, once); wake(4000);
    setTimeout(once, 2800); // falls der Tab während des Wurfs in den Hintergrund geht
  }
  // Zurück aus dem Hintergrund: sofort neu zeichnen (fertige Animationen springen auf ihr Ende)
  const onVis = () => { if (document.visibilityState === 'visible') { lastRender = 0; wake(600); } };
  document.addEventListener('visibilitychange', onVis);

  // ---------- Schleife ----------
  let running = true, lastRender = 0, shadowsDirty = true, lastAz = null, lastBusy = 0;
  const perf = { t0: 0, frames: 0, sum: 0, lastFrame: 0 };
  function frame(now) {
    if (!running) return;
    requestAnimationFrame(frame);
    if (!world) return;
    const busy = dragging || now < activeUntil || pops.length || robberAnim || dice.active || waves.length;
    if (busy) lastBusy = now;
    // Ruhezustand: seltener zeichnen (Akku), bei leuchtenden Zielen etwas öfter
    const minGap = busy ? 0 : targets.kind ? 1000 / 30 : now - lastBusy > 8000 ? 1000 / 15 : 1000 / 24;
    if (now - lastRender < minGap - 2) return;
    // Leistung messen und bei Bedarf die Auflösung senken
    if (busy && perf.lastFrame && document.visibilityState === 'visible') {
      const dt = now - perf.lastFrame;
      if (dt < 250) { perf.sum += dt; perf.frames++; }
      if (perf.frames >= 45) {
        const avg = perf.sum / perf.frames;
        if (avg > 26 && pixelRatio > minPR + 0.01) { pixelRatio = Math.max(minPR, pixelRatio - 0.25); renderer.setPixelRatio(pixelRatio); renderer.setSize(W, H, false); }
        perf.sum = 0; perf.frames = 0;
      }
    }
    perf.lastFrame = busy ? now : 0;
    lastRender = now;
    const ts = now / 1000;
    shared.time.value = ts;
    world.water.material.uniforms.uTime.value = ts;
    controls.update();
    // Zahlenchips und Hafenschilder zur Kamera drehen
    const az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
    if (lastAz === null || Math.abs(az - lastAz) > 0.002) {
      lastAz = az;
      world.tokens.forEach((m) => (m.rotation.y = az));
      world.signs.forEach((m) => (m.rotation.y = az));
    }
    // Windmühlen und Boote
    const A = world.animated;
    if (A.windmills) {
      A.windmills.list.forEach((w, i) => { _q.setFromEuler(_e.set(0, w.rot, ts * 0.9 + w.phase, 'YXZ')); A.windmills.mesh.setMatrixAt(i, _m.compose(w.hub, _q, _s.set(1, 1, 1))); });
      A.windmills.mesh.instanceMatrix.needsUpdate = true;
    }
    if (A.boats) {
      A.boats.base.forEach((bm, i) => {
        bm.decompose(_p, _q, _s);
        _p.y += Math.sin(ts * 1.3 + i * 1.7) * 0.008;
        const roll = new THREE.Quaternion().setFromEuler(_e.set(Math.sin(ts * 1.1 + i) * 0.06, 0, Math.sin(ts * 0.9 + i * 2) * 0.04));
        _q.multiply(roll);
        A.boats.mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
      });
      A.boats.mesh.instanceMatrix.needsUpdate = true;
    }
    // Bau-Animationen
    let animating = false;
    // So lange schreiben, bis jedes Teil seine volle Größe hat – auch wenn der Tab zwischendurch im Hintergrund war
    sets.forEach((s) => { if (s.dirty) { if (!writeSet(s, now)) s.dirty = false; animating = true; } });
    if (animating) shadowsDirty = true;
    pops = animating ? [1] : [];
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i], t = Math.max(0, (now - w.born) / 900);
      if (t >= 1) { dynGroup.remove(w.m); w.m.material.dispose(); waves.splice(i, 1); continue; }
      const s = 1 + t * 2.6; w.m.scale.set(s, 1, s); w.m.material.opacity = 0.9 * (1 - t);
    }
    // Räuber
    const inner = robber.userData.inner;
    if (robberAnim) {
      const t = Math.max(0, Math.min(1, (now - robberAnim.start) / robberAnim.dur)), e = easeInOut(t);
      robber.position.lerpVectors(robberAnim.from, robberAnim.to, e);
      robber.position.y += Math.sin(t * Math.PI) * 0.9;
      inner.rotation.y = e * Math.PI * 2;
      if (t >= 1) { robberAnim = null; inner.rotation.y = 0; }
      shadowsDirty = true;
    } else {
      inner.scale.y = 1.12 * (1 + Math.sin(ts * 2.2) * 0.012);
      let dr = az - robber.rotation.y;
      dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      if (Math.abs(dr) > 0.01) { robber.rotation.y += dr * 0.06; if (Math.abs(dr) > 0.03) shadowsDirty = true; }
    }
    robber.userData.eyes.visible = Math.sin(ts * 0.7) > -0.97;
    writeTargets(now);
    if (shadowsDirty) { renderer.shadowMap.needsUpdate = true; shadowsDirty = false; }
    renderer.render(scene, camera);
    if (dice.update(now)) dice.render(renderer);
  }
  requestAnimationFrame(frame);
  resize();

  let disposed = false;
  function dispose() {
    disposed = true;
    running = false;
    document.removeEventListener('visibilitychange', onVis);
    if (ro) ro.disconnect();
    controls.dispose();
    if (world) world.dispose();
    renderer.dispose();
    if (renderer.forceContextLoss) try { renderer.forceContextLoss(); } catch (e) {}
    canvas.remove();
  }
  return { update, rollDice, resetView, topView, resize, dispose, get canvas() { return canvas; }, _debug: { camera, controls, scene, wake }, screenPos(kind, id) {
    let v;
    if (kind === 'vertex') { const V = board.vertices[id]; v = new THREE.Vector3(V.x * SCALE, 0.07, V.y * SCALE); }
    else if (kind === 'edge') { const [a, c] = board.edges[id].v, A = board.vertices[a], C = board.vertices[c]; v = new THREE.Vector3((A.x + C.x) / 2 * SCALE, 0.06, (A.y + C.y) / 2 * SCALE); }
    else v = world.hexCenters[id].clone().setY(0.05);
    v.project(camera);
    return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H };
  }, info: () => ({ pixelRatio, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, quality }) };
}
