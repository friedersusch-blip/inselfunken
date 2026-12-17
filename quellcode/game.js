// Inselfunken – Spiellogik (läuft beim Host, reine Funktionen auf einem State-Objekt)
const Game = (() => {
  const RES = ['holz', 'lehm', 'wolle', 'getreide', 'erz'];
  const RES_INFO = {
    holz: { name: 'Holz', icon: '🪵' },
    lehm: { name: 'Lehm', icon: '🧱' },
    wolle: { name: 'Wolle', icon: '🐑' },
    getreide: { name: 'Getreide', icon: '🌾' },
    erz: { name: 'Erz', icon: '🪨' },
  };
  const TERRAIN = {
    wald: { name: 'Wald', res: 'holz', color: '#2f6b34' },
    huegel: { name: 'Lehmhügel', res: 'lehm', color: '#c0643a' },
    weide: { name: 'Weide', res: 'wolle', color: '#8cc65a' },
    feld: { name: 'Feld', res: 'getreide', color: '#e9c44c' },
    gebirge: { name: 'Gebirge', res: 'erz', color: '#8a8f98' },
    wueste: { name: 'Wüste', res: null, color: '#e3cf98' },
  };
  const COST = {
    pfad: { holz: 1, lehm: 1 },
    huette: { holz: 1, lehm: 1, wolle: 1, getreide: 1 },
    turm: { getreide: 2, erz: 3 },
    karte: { wolle: 1, getreide: 1, erz: 1 },
  };
  const DEV = {
    jaeger: { name: 'Ritter', text: 'Versetze den Räuber und klaue 1 Karte.' },
    ruhm: { name: 'Ruhmesblatt', text: '+1 Ruhmpunkt (zählt automatisch).' },
    pfadbau: { name: 'Pfadfinder', text: 'Baue 2 Pfade kostenlos.' },
    fund: { name: 'Schatzfund', text: 'Nimm 2 Rohstoffe deiner Wahl.' },
    monopol: { name: 'Marktschreier', text: 'Alle geben dir einen Rohstoff deiner Wahl.' },
  };
  const COLORS = ['#e0483e', '#3b7dd8', '#2f9e4f', '#f08c1a'];
  const COLOR_NAMES = ['Rot', 'Blau', 'Grün', 'Orange'];
  const WIN = 10;
  const LIMITS = { pfad: 15, huette: 5, turm: 4 };
  const TURN_SECONDS = 90; // so lange dauert ein Zug höchstens, danach endet er automatisch

  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const emptyHand = () => ({ holz: 0, lehm: 0, wolle: 0, getreide: 0, erz: 0 });
  const handSize = (h) => RES.reduce((s, r) => s + h[r], 0);
  const canPay = (h, cost) => Object.keys(cost).every((r) => (h[r] || 0) >= cost[r]);
  const pay = (h, cost) => { for (const r in cost) h[r] -= cost[r]; };
  const gain = (h, cost) => { for (const r in cost) h[r] += cost[r]; };
  const fmtRes = (c) => Object.keys(c).filter((r) => c[r] > 0).map((r) => c[r] + RES_INFO[r].icon).join(' ') || 'nichts';

  // ---------- Brett ----------
  // Jeder Rohstoff bekommt mindestens eine gute Zahl (5, 6, 8, 9) und höchstens zwei schlechte (2, 3, 11, 12)
  const GOOD = [5, 6, 8, 9], BAD = [2, 3, 11, 12];
  function numbersFair(hexes) {
    const by = {};
    hexes.forEach((h) => { if (h.num) (by[h.terrain] = by[h.terrain] || []).push(h.num); });
    return Object.values(by).every((ns) => ns.some((n) => GOOD.includes(n)) && ns.filter((n) => BAD.includes(n)).length <= 2 && ns.filter((n) => n === 6 || n === 8).length <= 1);
  }
  function maxCluster(hexes) {
    const seen = new Set(); let best = 0;
    for (const h of hexes) {
      if (seen.has(h.id)) continue;
      let size = 0; const stack = [h.id]; seen.add(h.id);
      while (stack.length) { const c = hexes[stack.pop()]; size++; for (const n of c.nb) if (!seen.has(n) && hexes[n].terrain === h.terrain) { seen.add(n); stack.push(n); } }
      best = Math.max(best, size);
    }
    return best;
  }
  function makeBoard() {
    const S = 50, SQ3 = Math.sqrt(3);
    const coords = [];
    for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) if (Math.abs(q + r) <= 2) coords.push([q, r]);
    const terrains = shuffle([].concat(Array(4).fill('wald'), Array(4).fill('weide'), Array(4).fill('feld'), Array(3).fill('huegel'), Array(3).fill('gebirge'), ['wueste']));
    const hexes = coords.map(([q, r], i) => ({ id: i, q, r, x: S * SQ3 * (q + r / 2), y: S * 1.5 * r, terrain: terrains[i], num: null, verts: [] }));
    const idx = {}; hexes.forEach((h) => (idx[h.q + ',' + h.r] = h.id));
    const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
    hexes.forEach((h) => (h.nb = DIRS.map(([dq, dr]) => idx[(h.q + dq) + ',' + (h.r + dr)]).filter((x) => x !== undefined)));
    // Nie mehr als 2 gleiche Felder zusammenhängend: neu mischen, bis jede Gruppe höchstens 2 Felder hat
    for (let tries = 0; tries < 5000 && maxCluster(hexes) > 2; tries++) {
      const tt = shuffle(hexes.map((h) => h.terrain));
      hexes.forEach((h, i) => (h.terrain = tt[i]));
    }
    // Zahlen verteilen, 6 und 8 nicht nebeneinander
    const nums = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
    for (let tries = 0; tries < 20000; tries++) {
      const n = shuffle(nums.slice());
      hexes.forEach((h) => (h.num = h.terrain === 'wueste' ? null : n.pop()));
      const hot = (h) => h.num === 6 || h.num === 8;
      if (hexes.some((h) => hot(h) && h.nb.some((j) => hot(hexes[j])))) continue;
      if (numbersFair(hexes)) break;
    }
    const vertices = [], vkey = {}, edges = [], ekey = {};
    hexes.forEach((h) => {
      const ids = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 30);
        const x = h.x + S * Math.cos(a), y = h.y + S * Math.sin(a);
        const k = Math.round(x) + ':' + Math.round(y);
        if (vkey[k] === undefined) { vkey[k] = vertices.length; vertices.push({ id: vertices.length, x, y, hexes: [], adj: [], edges: [] }); }
        const v = vertices[vkey[k]]; v.hexes.push(h.id); ids.push(v.id);
      }
      h.verts = ids;
      for (let i = 0; i < 6; i++) {
        const a = ids[i], b = ids[(i + 1) % 6];
        const k = Math.min(a, b) + '-' + Math.max(a, b);
        if (ekey[k] === undefined) {
          ekey[k] = edges.length; edges.push({ id: edges.length, v: [a, b] });
          vertices[a].adj.push(b); vertices[b].adj.push(a);
          vertices[a].edges.push(ekey[k]); vertices[b].edges.push(ekey[k]);
        }
      }
    });
    // Meeresring
    const sea = [];
    for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) {
      const d = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
      if (d === 3) sea.push({ q, r, x: S * SQ3 * (q + r / 2), y: S * 1.5 * r });
    }
    // Küstenkanten (gehören zu genau einem Landfeld), im Uhrzeigersinn sortiert
    const edgeHexCount = {};
    hexes.forEach((h) => { for (let i = 0; i < 6; i++) { const a = h.verts[i], b = h.verts[(i + 1) % 6]; const k = Math.min(a, b) + '-' + Math.max(a, b); edgeHexCount[ekey[k]] = (edgeHexCount[ekey[k]] || 0) + 1; } });
    const coast = edges.filter((e) => edgeHexCount[e.id] === 1).map((e) => {
      const A = vertices[e.v[0]], B = vertices[e.v[1]];
      const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
      return { e, mx, my, ang: Math.atan2(my, mx) };
    }).sort((a, b) => a.ang - b.ang);
    const portTypes = shuffle(['any', 'any', 'any', 'any', 'holz', 'lehm', 'wolle', 'getreide', 'erz']);
    const off = Math.floor(Math.random() * coast.length);
    const harbors = [];
    for (let i = 0; i < 9; i++) {
      const c = coast[(off + Math.round(i * coast.length / 9)) % coast.length];
      // zugehöriges Meeresfeld: das nächstgelegene zum Kantenmittelpunkt (nach außen versetzt)
      const len = Math.hypot(c.mx, c.my);
      const px = c.mx + (c.mx / len) * 40, py = c.my + (c.my / len) * 40;
      let best = null, bd = 1e9;
      sea.forEach((s, si) => { const d = Math.hypot(s.x - px, s.y - py); if (d < bd) { bd = d; best = si; } });
      const type = portTypes[i];
      harbors.push({ edge: c.e.id, type, sea: best });
      c.e.v.forEach((v) => (vertices[v].port = type));
    }
    return { hexes, vertices, edges, sea, harbors };
  }

  function tradeRate(s, pi, res) {
    let rate = 4;
    for (const [v, b] of Object.entries(s.buildings)) {
      if (b.owner !== pi) continue;
      const port = s.board.vertices[v].port;
      if (port === 'any') rate = Math.min(rate, 3);
      else if (port === res) rate = Math.min(rate, 2);
    }
    return rate;
  }

  // ---------- State ----------
  function newGame(names) {
    const board = makeBoard();
    const n = names.length;
    const order = []; for (let i = 0; i < n; i++) order.push(i); for (let i = n - 1; i >= 0; i--) order.push(i);
    const devDeck = shuffle([].concat(Array(14).fill('jaeger'), Array(5).fill('ruhm'), Array(2).fill('pfadbau'), Array(2).fill('fund'), Array(2).fill('monopol')));
    return {
      phase: 'setup', board,
      players: names.map((name, i) => ({ name, color: COLORS[i], colorName: COLOR_NAMES[i], hand: emptyHand(), dev: [], jaeger: 0, playedDevThisTurn: false })),
      buildings: {}, roads: {},
      ghost: board.hexes.find((h) => h.terrain === 'wueste').id, ghostOwner: null,
      current: 0, turnNo: 0, rolled: false, dice: null,
      setup: { order, idx: 0, step: 'huette', lastVertex: null },
      pending: null, trade: null, devDeck,
      longest: { owner: null, len: 0 }, army: { owner: null, size: 0 },
      log: [], winner: null, version: 0,
    };
  }

  const log = (s, msg) => { s.log.push(msg); if (s.log.length > 80) s.log.shift(); };
  const P = (s, i) => s.players[i].name;

  function countOf(s, pi, type) { return Object.values(s.buildings).filter((b) => b.owner === pi && b.type === type).length; }
  function roadCount(s, pi) { return Object.values(s.roads).filter((o) => o === pi).length; }

  function publicVP(s, pi) {
    let vp = 0;
    for (const b of Object.values(s.buildings)) if (b.owner === pi) vp += b.type === 'turm' ? 2 : 1;
    if (s.longest.owner === pi) vp += 2;
    if (s.army.owner === pi) vp += 2;
    return vp;
  }
  function totalVP(s, pi) { return publicVP(s, pi) + s.players[pi].dev.filter((d) => d.type === 'ruhm').length; }

  // ---------- Gültige Bauplätze ----------
  function vertexFree(s, v) {
    if (s.buildings[v]) return false;
    return !s.board.vertices[v].adj.some((a) => s.buildings[a]);
  }
  function validHuette(s, pi) {
    const out = [];
    for (const v of s.board.vertices) {
      if (!vertexFree(s, v.id)) continue;
      if (s.phase === 'setup' || v.edges.some((e) => s.roads[e] === pi)) out.push(v.id);
    }
    return out;
  }
  function validTurm(s, pi) {
    return Object.keys(s.buildings).filter((v) => s.buildings[v].owner === pi && s.buildings[v].type === 'huette').map(Number);
  }
  function validPfad(s, pi) {
    const out = [];
    for (const e of s.board.edges) {
      if (s.roads[e.id] !== undefined) continue;
      if (s.phase === 'setup') { if (e.v.includes(s.setup.lastVertex)) out.push(e.id); continue; }
      const ok = e.v.some((v) => {
        const b = s.buildings[v];
        if (b && b.owner === pi) return true;
        if (b && b.owner !== pi) return false;
        return s.board.vertices[v].edges.some((e2) => e2 !== e.id && s.roads[e2] === pi);
      });
      if (ok) out.push(e.id);
    }
    return out;
  }

  // ---------- Längster Pfad ----------
  function roadLength(s, pi) {
    const mine = Object.keys(s.roads).filter((e) => s.roads[e] === pi).map(Number);
    if (!mine.length) return 0;
    const E = s.board.edges, V = s.board.vertices;
    const blocked = (v) => s.buildings[v] && s.buildings[v].owner !== pi;
    let best = 0;
    const dfs = (v, used, len) => {
      if (len > best) best = len;
      if (len > 0 && blocked(v)) return;
      for (const e of V[v].edges) {
        if (s.roads[e] !== pi || used.has(e)) continue;
        used.add(e);
        const o = E[e].v[0] === v ? E[e].v[1] : E[e].v[0];
        dfs(o, used, len + 1);
        used.delete(e);
      }
    };
    const starts = new Set(); mine.forEach((e) => E[e].v.forEach((v) => starts.add(v)));
    starts.forEach((v) => dfs(v, new Set(), 0));
    return best;
  }
  function updateLongest(s) {
    const lens = s.players.map((_, i) => roadLength(s, i));
    const cur = s.longest.owner;
    const max = Math.max(...lens);
    if (cur !== null && lens[cur] === max && max >= 5) { s.longest.len = max; return; }
    const leaders = lens.map((l, i) => (l === max ? i : -1)).filter((i) => i >= 0);
    let nw = null;
    if (max >= 5 && leaders.length === 1) nw = leaders[0];
    if (nw !== cur) {
      s.longest = { owner: nw, len: nw === null ? 0 : max };
      if (nw !== null) log(s, `🛤️ ${P(s, nw)} hat jetzt den längsten Pfad (${max}).`);
      else log(s, '🛤️ Niemand hat mehr den längsten Pfad.');
    }
  }

  function checkWin(s) {
    const pi = s.current;
    if (s.phase === 'play' && totalVP(s, pi) >= WIN) {
      s.phase = 'ended'; s.winner = pi;
      log(s, `🏆 ${P(s, pi)} gewinnt mit ${totalVP(s, pi)} Ruhmpunkten!`);
    }
  }

  // ---------- Würfeln / Ertrag ----------
  function distribute(s, n) {
    const got = s.players.map(() => emptyHand());
    const loot = emptyHand(); // Ertrag des Räuber-Feldes: geht an den, der den Räuber gesetzt hat
    for (const h of s.board.hexes) {
      if (h.num !== n) continue;
      const r = TERRAIN[h.terrain].res;
      const robbed = h.id === s.ghost;
      if (robbed && s.ghostOwner == null) continue; // Räuber steht noch am Start: Feld nur blockiert
      for (const v of h.verts) { const b = s.buildings[v]; if (b) (robbed ? loot : got[b.owner])[r] += b.type === 'turm' ? 2 : 1; }
    }
    got.forEach((g, i) => { if (handSize(g)) { gain(s.players[i].hand, g); log(s, `${P(s, i)} erhält ${fmtRes(g)}`); } });
    if (handSize(loot)) {
      gain(s.players[s.ghostOwner].hand, loot);
      log(s, `🦹 ${P(s, s.ghostOwner)} kassiert über den Räuber ${fmtRes(loot)}`);
    }
  }

  function startGhost(s) { s.pending = { type: 'ghost' }; }

  function afterGhostMove(s) {
    const h = s.board.hexes[s.ghost];
    s.ghostOwner = s.current;
    if (h.num) log(s, `🦹 Wird die ${h.num} gewürfelt, bekommt ${P(s, s.current)} den Ertrag dieses Feldes (Hütte 1, Turm 2).`);
    const cands = [...new Set(h.verts.map((v) => s.buildings[v]).filter((b) => b && b.owner !== s.current).map((b) => b.owner))]
      .filter((o) => handSize(s.players[o].hand) > 0);
    if (cands.length === 0) s.pending = null;
    else if (cands.length === 1) { steal(s, cands[0]); s.pending = null; }
    else s.pending = { type: 'steal', candidates: cands };
  }
  function steal(s, victim) {
    const h = s.players[victim].hand;
    const pool = []; RES.forEach((r) => { for (let i = 0; i < h[r]; i++) pool.push(r); });
    if (!pool.length) return;
    const r = pool[Math.floor(Math.random() * pool.length)];
    h[r]--; s.players[s.current].hand[r]++;
    log(s, `🦹 ${P(s, s.current)} klaut ${P(s, victim)} eine Karte.`);
    s.lastSteal = { thief: s.current, victim, res: r, v: s.version + 1 };
  }

  // ---------- Zeit abgelaufen ----------
  // Beendet den Zug des aktuellen Spielers automatisch. Offene Pflichtschritte werden zufällig erledigt:
  // abwerfen, Räuber versetzen, klauen, würfeln (falls noch nicht geschehen). Gratis-Pfade verfallen.
  function randomCards(hand, n) {
    const pool = []; RES.forEach((r) => { for (let i = 0; i < hand[r]; i++) pool.push(r); });
    shuffle(pool);
    const c = emptyHand(); pool.slice(0, n).forEach((r) => c[r]++);
    return c;
  }
  // Abwerfen nach einer 7 dauert zu lange: fehlende Karten zufällig abwerfen, dann geht es mit dem Räuber weiter
  function autoDiscard(s) {
    const pd = s.pending;
    if (!pd || pd.type !== 'discard') return;
    Object.keys(pd.need).forEach((k) => {
      const i = Number(k), c = randomCards(s.players[i].hand, pd.need[k]);
      pay(s.players[i].hand, c);
      log(s, `${P(s, i)} wirft automatisch ${handSize(c)} Karten ab.`);
    });
    startGhost(s);
  }
  function timeoutDiscard(s) {
    if (s.phase !== 'play' || !s.pending || s.pending.type !== 'discard') return false;
    log(s, '⏱ Zeit zum Abwerfen ist um.');
    autoDiscard(s);
    s.version++;
    return true;
  }
  function timeoutTurn(s) {
    if (s.phase !== 'play') return false;
    const pi = s.current, turn = s.turnNo;
    log(s, `⏱ Zeit um! Der Zug von ${P(s, pi)} endet automatisch.`);
    s.trade = null;
    for (let guard = 0; guard < 30 && s.phase === 'play' && s.turnNo === turn; guard++) {
      const pd = s.pending;
      if (pd && pd.type === 'discard') autoDiscard(s);
      else if (pd && pd.type === 'ghost') {
        // Bevorzugt ein Feld mit fremden, ohne eigene Gebäude
        const scored = s.board.hexes.filter((h) => h.id !== s.ghost).map((h) => {
          const owners = h.verts.map((v) => s.buildings[v]).filter(Boolean).map((b) => b.owner);
          return { id: h.id, sc: (owners.includes(pi) ? -10 : 0) + owners.length + Math.random() };
        }).sort((a, b) => b.sc - a.sc);
        s.ghost = scored[0].id;
        log(s, '🦹 Der Räuber wird automatisch versetzt.');
        afterGhostMove(s);
      } else if (pd && pd.type === 'steal') {
        steal(s, pd.candidates[Math.floor(Math.random() * pd.candidates.length)]); s.pending = null;
      } else if (pd) s.pending = null;
      else if (!s.rolled) doApply(s, pi, { type: 'roll' });
      else doApply(s, pi, { type: 'end_turn' });
    }
    s.version++;
    return true;
  }

  // ---------- Aktionen ----------
  function apply(s, pi, a) {
    const err = doApply(s, pi, a);
    if (!err) s.version++;
    return err;
  }

  function sanitizeCounts(c) {
    const out = emptyHand();
    if (!c || typeof c !== 'object') return out;
    RES.forEach((r) => { const n = Math.floor(Number(c[r]) || 0); out[r] = Math.max(0, Math.min(n, 99)); });
    return out;
  }

  function doApply(s, pi, a) {
    if (!a || typeof a.type !== 'string') return 'Ungültige Aktion';
    if (s.phase === 'ended') return 'Das Spiel ist vorbei.';
    const me = s.players[pi];
    if (!me) return 'Unbekannter Spieler';

    // Abwerfen darf jeder, der muss
    if (a.type === 'discard') {
      if (!s.pending || s.pending.type !== 'discard' || !s.pending.need[pi]) return 'Du musst nichts abwerfen.';
      const c = sanitizeCounts(a.cards);
      if (handSize(c) !== s.pending.need[pi]) return `Du musst genau ${s.pending.need[pi]} Karten abwerfen.`;
      if (!canPay(me.hand, c)) return 'So viele Karten hast du nicht.';
      pay(me.hand, c);
      log(s, `${me.name} wirft ${handSize(c)} Karten ab.`);
      delete s.pending.need[pi];
      if (!Object.keys(s.pending.need).length) startGhost(s);
      return null;
    }
    // Handelsantwort darf jeder andere
    if (a.type === 'trade_respond') {
      if (!s.trade || pi === s.trade.from) return 'Kein Angebot offen.';
      s.trade.responses[pi] = a.accept ? 'accept' : 'decline';
      if (a.accept && !canPay(me.hand, s.trade.want)) { s.trade.responses[pi] = 'decline'; return 'Dafür fehlen dir Rohstoffe.'; }
      return null;
    }

    if (pi !== s.current) return 'Du bist nicht am Zug.';

    // ---- Aufbauphase ----
    if (s.phase === 'setup') {
      const su = s.setup;
      if (a.type === 'build_huette') {
        if (su.step !== 'huette') return 'Setze jetzt einen Pfad.';
        if (!validHuette(s, pi).includes(a.vertex)) return 'Hier geht keine Hütte.';
        s.buildings[a.vertex] = { owner: pi, type: 'huette' };
        su.lastVertex = a.vertex; su.step = 'pfad';
        log(s, `${me.name} setzt eine Hütte.`);
        {
          const g = emptyHand();
          s.board.vertices[a.vertex].hexes.forEach((h) => { const r = TERRAIN[s.board.hexes[h].terrain].res; if (r) g[r]++; });
          gain(me.hand, g);
          if (handSize(g)) log(s, `${me.name} erhält Startrohstoffe: ${fmtRes(g)}`);
        }
        return null;
      }
      if (a.type === 'build_road') {
        if (su.step !== 'pfad') return 'Setze zuerst eine Hütte.';
        if (!validPfad(s, pi).includes(a.edge)) return 'Der Pfad muss an deiner neuen Hütte liegen.';
        s.roads[a.edge] = pi;
        su.idx++; su.step = 'huette'; su.lastVertex = null;
        if (su.idx >= su.order.length) {
          s.phase = 'play'; s.current = 0; s.turnNo = 1; s.rolled = false;
          log(s, `🎲 Das Spiel beginnt! ${P(s, 0)} ist am Zug.`);
        } else s.current = su.order[su.idx];
        return null;
      }
      return 'In der Aufbauphase kannst du nur Hütten und Pfade setzen.';
    }

    // ---- Offene Pflichtschritte ----
    if (s.pending) {
      const pd = s.pending;
      if (pd.type === 'discard') return 'Warte, bis alle abgeworfen haben.';
      if (pd.type === 'ghost') {
        if (a.type !== 'move_ghost') return 'Versetze zuerst den Räuber.';
        const h = s.board.hexes[a.hex];
        if (!h || a.hex === s.ghost) return 'Wähle ein anderes Feld.';
        s.ghost = a.hex;
        log(s, `🦹 ${me.name} versetzt den Räuber.`);
        afterGhostMove(s);
        return null;
      }
      if (pd.type === 'steal') {
        if (a.type !== 'steal' || !pd.candidates.includes(a.target)) return 'Wähle, wen du beklaust.';
        steal(s, a.target); s.pending = null; return null;
      }
      if (pd.type === 'freeRoads') {
        if (a.type === 'skip_free') { s.pending = null; return null; }
        if (a.type !== 'build_road') return 'Baue zuerst deine kostenlosen Pfade (oder überspringe).';
        if (roadCount(s, pi) >= LIMITS.pfad) { s.pending = null; return 'Du hast keine Pfade mehr.'; }
        if (!validPfad(s, pi).includes(a.edge)) return 'Hier kannst du keinen Pfad bauen.';
        s.roads[a.edge] = pi; pd.left--;
        log(s, `${me.name} baut einen kostenlosen Pfad.`);
        if (pd.left <= 0 || validPfad(s, pi).length === 0) s.pending = null;
        updateLongest(s); checkWin(s);
        return null;
      }
    }

    switch (a.type) {
      case 'roll': {
        if (s.rolled) return 'Du hast schon gewürfelt.';
        const d1 = 1 + Math.floor(Math.random() * 6), d2 = 1 + Math.floor(Math.random() * 6);
        s.dice = [d1, d2]; s.rolled = true; s.diceV = (s.diceV || 0) + 1;
        log(s, `🎲 ${me.name} würfelt ${d1 + d2}.`);
        if (d1 + d2 === 7) {
          const need = {};
          s.players.forEach((p, i) => { const n = handSize(p.hand); if (n > 7) need[i] = Math.floor(n / 2); });
          log(s, '🦹 Der Räuber schlägt zu!');
          if (Object.keys(need).length) s.pending = { type: 'discard', need };
          else startGhost(s);
        } else distribute(s, d1 + d2);
        return null;
      }
      case 'build_road': {
        if (!s.rolled) return 'Erst würfeln.';
        if (roadCount(s, pi) >= LIMITS.pfad) return 'Du hast keine Pfade mehr.';
        if (!canPay(me.hand, COST.pfad)) return 'Dafür fehlen dir Rohstoffe.';
        if (!validPfad(s, pi).includes(a.edge)) return 'Hier kannst du keinen Pfad bauen.';
        pay(me.hand, COST.pfad); s.roads[a.edge] = pi;
        log(s, `${me.name} baut einen Pfad.`);
        updateLongest(s); checkWin(s); return null;
      }
      case 'build_huette': {
        if (!s.rolled) return 'Erst würfeln.';
        if (countOf(s, pi, 'huette') >= LIMITS.huette) return `Du darfst höchstens ${LIMITS.huette} Hütten gleichzeitig haben. Baue eine zum Turm aus, dann ist wieder Platz.`;
        if (!canPay(me.hand, COST.huette)) return 'Dafür fehlen dir Rohstoffe.';
        if (!validHuette(s, pi).includes(a.vertex)) return 'Hier geht keine Hütte.';
        pay(me.hand, COST.huette); s.buildings[a.vertex] = { owner: pi, type: 'huette' };
        log(s, `${me.name} baut eine Hütte.`);
        updateLongest(s); checkWin(s); return null;
      }
      case 'build_turm': {
        if (!s.rolled) return 'Erst würfeln.';
        if (countOf(s, pi, 'turm') >= LIMITS.turm) return 'Du hast keine Türme mehr.';
        if (!canPay(me.hand, COST.turm)) return 'Dafür fehlen dir Rohstoffe.';
        if (!validTurm(s, pi).includes(a.vertex)) return 'Nur eigene Hütten können zum Turm werden.';
        pay(me.hand, COST.turm); s.buildings[a.vertex] = { owner: pi, type: 'turm' };
        log(s, `${me.name} baut einen Turm.`);
        checkWin(s); return null;
      }
      case 'buy_dev': {
        if (!s.rolled) return 'Erst würfeln.';
        if (!s.devDeck.length) return 'Keine Ereigniskarten mehr.';
        if (!canPay(me.hand, COST.karte)) return 'Dafür fehlen dir Rohstoffe.';
        pay(me.hand, COST.karte);
        me.dev.push({ type: s.devDeck.pop(), turn: s.turnNo });
        log(s, `${me.name} kauft eine Ereigniskarte.`);
        checkWin(s); return null;
      }
      case 'play_dev': {
        const t = a.card;
        if (!DEV[t] || t === 'ruhm') return 'Diese Karte kann man nicht ausspielen.';
        if (me.playedDevThisTurn) return 'Nur eine Ereigniskarte pro Zug.';
        const i = me.dev.findIndex((d) => d.type === t && d.turn < s.turnNo);
        if (i < 0) return 'Diese Karte hast du nicht (frisch gekaufte erst nächste Runde).';
        if (t !== 'jaeger' && !s.rolled) return 'Erst würfeln.';
        if (t === 'fund') { if (!RES.includes(a.res1) || !RES.includes(a.res2)) return 'Wähle zwei Rohstoffe.'; }
        if (t === 'monopol') { if (!RES.includes(a.res1)) return 'Wähle einen Rohstoff.'; }
        if (t === 'pfadbau' && validPfad(s, pi).length === 0) return 'Du hast gerade keinen Platz für Pfade.';
        me.dev.splice(i, 1); me.playedDevThisTurn = true;
        log(s, `✨ ${me.name} spielt ${DEV[t].name}.`);
        if (t === 'jaeger') {
          me.jaeger++;
          if (me.jaeger >= 3 && me.jaeger > s.army.size && s.army.owner !== pi) { s.army = { owner: pi, size: me.jaeger }; log(s, `⚔️ ${me.name} hat jetzt die größte Rittermacht.`); }
          else if (s.army.owner === pi) s.army.size = me.jaeger;
          startGhost(s);
        } else if (t === 'pfadbau') s.pending = { type: 'freeRoads', left: 2 };
        else if (t === 'fund') { me.hand[a.res1]++; me.hand[a.res2]++; log(s, `${me.name} nimmt ${RES_INFO[a.res1].icon} ${RES_INFO[a.res2].icon}`); }
        else if (t === 'monopol') {
          let n = 0; s.players.forEach((p, j) => { if (j !== pi) { n += p.hand[a.res1]; p.hand[a.res1] = 0; } });
          me.hand[a.res1] += n; log(s, `${me.name} sammelt ${n}× ${RES_INFO[a.res1].icon} ein.`);
        }
        checkWin(s); return null;
      }
      case 'bank_trade': {
        if (!s.rolled) return 'Erst würfeln.';
        if (!RES.includes(a.give) || !RES.includes(a.get) || a.give === a.get) return 'Ungültiger Tausch.';
        const rate = tradeRate(s, pi, a.give);
        if (me.hand[a.give] < rate) return `Du brauchst ${rate} gleiche Karten.`;
        me.hand[a.give] -= rate; me.hand[a.get]++;
        log(s, `⚓ ${me.name} tauscht ${rate}${RES_INFO[a.give].icon} gegen 1${RES_INFO[a.get].icon}.`);
        return null;
      }
      case 'trade_propose': {
        if (!s.rolled) return 'Erst würfeln.';
        const give = sanitizeCounts(a.give), want = sanitizeCounts(a.want);
        if (!handSize(give) || !handSize(want)) return 'Gib an, was du gibst und was du willst.';
        if (!canPay(me.hand, give)) return 'So viel hast du nicht.';
        s.trade = { from: pi, give, want, responses: {}, id: (s.trade ? s.trade.id : 0) + 1 };
        log(s, `🤝 ${me.name} bietet ${fmtRes(give)} für ${fmtRes(want)}.`);
        return null;
      }
      case 'trade_cancel': { s.trade = null; return null; }
      case 'trade_confirm': {
        const t = s.trade; if (!t) return 'Kein Angebot offen.';
        const o = a.with;
        if (t.responses[o] !== 'accept') return 'Dieser Spieler hat nicht angenommen.';
        const other = s.players[o];
        if (!canPay(me.hand, t.give)) return 'Du hast die angebotenen Karten nicht mehr.';
        if (!canPay(other.hand, t.want)) { t.responses[o] = 'decline'; return `${other.name} hat die Karten nicht mehr.`; }
        pay(me.hand, t.give); gain(other.hand, t.give); pay(other.hand, t.want); gain(me.hand, t.want);
        log(s, `🤝 ${me.name} und ${other.name} handeln: ${fmtRes(t.give)} ↔ ${fmtRes(t.want)}`);
        s.trade = null; return null;
      }
      case 'end_turn': {
        if (!s.rolled) return 'Erst würfeln.';
        s.trade = null; me.playedDevThisTurn = false;
        s.current = (s.current + 1) % s.players.length; s.turnNo++; s.rolled = false; s.dice = null;
        log(s, `➡️ ${P(s, s.current)} ist am Zug.`);
        return null;
      }
    }
    return 'Das geht gerade nicht.';
  }

  return { numbersFair, maxCluster, tradeRate, RES, RES_INFO, TERRAIN, COST, DEV, WIN, LIMITS, TURN_SECONDS, timeoutTurn, timeoutDiscard, newGame, apply, validHuette, validTurm, validPfad, publicVP, totalVP, handSize, canPay, roadLength, fmtRes, emptyHand };
})();
if (typeof module !== 'undefined') module.exports = Game;
