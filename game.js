// Call Home
// A small bat, a very dark cave, and the only light is your own voice coming back.

(() => {
  "use strict";

  const CREDIT = "made by Naman and Abhinav";
  const VW = 960, VH = 540, T = 24;
  const WAVE = 520;          // how fast a call travels, px/s
  const R = 7;               // bat radius

  // ---------- canvas ----------
  const cv = document.getElementById("game");
  const ctx = cv.getContext("2d");
  let scale = 1, offX = 0, offY = 0, dpr = 1;
  function resize() {
    dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth, h = window.innerHeight;
    cv.width = Math.floor(w * dpr); cv.height = Math.floor(h * dpr);
    cv.style.width = w + "px"; cv.style.height = h + "px";
    scale = Math.min(w / VW, h / VH);
    offX = (w - VW * scale) / 2 * dpr; offY = (h - VH * scale) / 2 * dpr;
  }
  window.addEventListener("resize", resize); resize();

  // ---------- small helpers ----------
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  function store(k, v) { try { localStorage.setItem("callhome." + k, JSON.stringify(v)); } catch (e) {} }
  function load(k, d) { try { const v = localStorage.getItem("callhome." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }

  // glow sprites, tinted once
  function makeGlow(r, g, b, size) {
    const c = document.createElement("canvas"); c.width = c.height = size;
    const x = c.getContext("2d");
    const gr = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gr.addColorStop(0, `rgba(${r},${g},${b},1)`);
    gr.addColorStop(0.18, `rgba(${r},${g},${b},0.55)`);
    gr.addColorStop(0.5, `rgba(${r},${g},${b},0.12)`);
    gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr; x.fillRect(0, 0, size, size);
    return c;
  }
  const GLOW = {
    cold: makeGlow(190, 224, 255, 64),
    deep: makeGlow(120, 160, 235, 64),
    warm: makeGlow(255, 214, 150, 64),
    red: makeGlow(255, 86, 64, 64),
    bat: makeGlow(255, 236, 210, 128)
  };
  const COL = {
    cold: [196, 226, 255], deep: [132, 168, 236], warm: [255, 220, 168], red: [255, 96, 72]
  };

  // film grain + vignette, made once
  const grain = document.createElement("canvas"); grain.width = grain.height = 256;
  (() => {
    const g = grain.getContext("2d"), id = g.createImageData(256, 256);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = Math.random() * 255;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255;
    }
    g.putImageData(id, 0, 0);
  })();
  const vignette = document.createElement("canvas"); vignette.width = VW; vignette.height = VH;
  (() => {
    const g = vignette.getContext("2d");
    const gr = g.createRadialGradient(VW / 2, VH / 2, VH * 0.25, VW / 2, VH / 2, VW * 0.62);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,0.78)");
    g.fillStyle = gr; g.fillRect(0, 0, VW, VH);
  })();

  // ---------- input ----------
  const keys = {}, pressed = {};
  const KEYMAP = {
    ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
    ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
    Space: "call", Enter: "ok", Escape: "pause", KeyP: "pause", KeyM: "mute", KeyN: "new", KeyC: "cont", KeyR: "restart", KeyF: "full"
  };
  window.addEventListener("keydown", e => {
    Sound.init();
    const k = KEYMAP[e.code];
    if (k) { if (!keys[k]) pressed[k] = true; keys[k] = true; e.preventDefault(); }
  });
  window.addEventListener("keyup", e => { const k = KEYMAP[e.code]; if (k) { keys[k] = false; e.preventDefault(); } });
  // inside an iframe (itch), keys only arrive once the game window has focus
  const grabFocus = () => { try { window.focus(); cv.focus({ preventScroll: true }); } catch (e) {} };
  cv.addEventListener("mousedown", e => { grabFocus(); Sound.init(); keys.call = true; pressed.call = true; e.preventDefault(); });
  document.addEventListener("pointerdown", grabFocus);
  window.addEventListener("focus", () => cv.focus({ preventScroll: true }));
  window.addEventListener("mouseup", () => { keys.call = false; });
  window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; if (state === "play") setState("pause"); });
  const hit = k => { const v = pressed[k]; pressed[k] = false; return v; };

  // ---------- world ----------
  let lvl = null, chapter = 0, grid = null, GW = 0, GH = 0, WW = 0, WH = 0;
  let player, listeners, crystals, tips, exit, echoes, spawn;
  let memories = [], motes = [], particles = [], memText = null;
  let memory = null, mctx = null;
  let cam = { x: 0, y: 0 };
  let stats = load("stats", { calls: 0, bumps: 0, deaths: 0, time: 0 });
  let memFound = load("memories", [false, false, false, false]);
  let finished = load("finished", false);
  const journeys = [];       // one small map per chapter: everything you heard, and the way you flew
  let onboard = 2, onboardT = 0;
  let tension = 0, tensionSent = 0, heartT = 0;

  const solid = (cx, cy) => cx < 0 || cy < 0 || cx >= GW || cy >= GH || grid[cy * GW + cx] === 1;

  function loadLevel(i, keepSpawn) {
    chapter = i; lvl = LEVELS[i];
    GW = Math.max(...lvl.map.map(r => r.length)); GH = lvl.map.length;
    WW = GW * T; WH = GH * T;
    grid = new Uint8Array(GW * GH);
    listeners = []; crystals = []; tips = []; echoes = []; memories = []; motes = []; particles = [];
    const patrol = (lvl.patrol || []).map(p => p.join(","));
    lvl.map.forEach((row, y) => {
      for (let x = 0; x < GW; x++) {
        const c = row[x] || "#";
        const cx = x * T + T / 2, cy = y * T + T / 2;
        if (c === "#") grid[y * GW + x] = 1;
        else if (c === "P") spawn = { x: cx, y: cy };
        else if (c === "E") exit = { x: cx, y: cy, heard: -10, call: 0 };
        else if (c === "L") listeners.push(makeListener(cx, cy, patrol.includes(x + "," + y)));
        else if (c === "C") crystals.push({ x: cx, y: cy, on: false, t: rnd() * 3 });
        else if (c === "M") { if (!memFound[i]) memories.push({ x: cx, y: cy, lit: -10, humT: 1 + rnd() * 2, got: false }); }
        else if (c >= "1" && c <= "9") tips.push({ x: cx, y: cy, text: lvl.tips[c], a: 0 });
      }
    });
    buildField();
    // dust hanging in the air. You only see it when a call passes through.
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      if (solid(x, y) || rnd() > 0.38) continue;
      const px = x * T + rnd() * T, py = y * T + rnd() * T;
      if (D(px, py) < 0.3) motes.push({ x: px, y: py, ph: rnd() * 6.28, w: 0.5 + rnd() * 0.8 });
    }
    const jc = document.createElement("canvas"); jc.width = Math.ceil(WW / 4); jc.height = Math.ceil(WH / 4);
    journeys[i] = jc.getContext("2d");
    if (!keepSpawn) checkpoint = { ...spawn };
    memory = document.createElement("canvas"); memory.width = WW; memory.height = WH;
    mctx = memory.getContext("2d");
    resetPlayer();
    cam.x = clamp(player.x - VW / 2, 0, Math.max(0, WW - VW));
    cam.y = clamp(player.y - VH / 2, 0, Math.max(0, WH - VH));
    motherTimer = 2.5; levelTime = 0; banner = 0; memText = null;
    onboard = i === 0 ? 0 : 2; onboardT = 0;
    Sound.setMood("cave");
  }
  let checkpoint = null, motherTimer = 0, levelTime = 0, banner = 0;

  function resetPlayer() {
    player = { x: checkpoint.x, y: checkpoint.y, vx: 0, vy: 0, charge: 0, charging: false, cool: 0, face: 1, flap: 0, hurt: 0, trail: 0, travel: 0 };
  }

  function makeListener(x, y, patrols) {
    return { x, y, hx: x, hy: y, state: patrols ? "patrol" : "sleep", patrols, path: [], pi: 0, tx: x, ty: y,
      timer: 0, wake: null, breathT: rnd() * 3, clickT: 0, clickAt: -10, repath: 0, eyes: 0 };
  }

  // ---------- the rock ----------
  // The level is drawn on a grid, but the cave you hear is not: rock density is blended between
  // tile centres and roughened with noise, so every wall comes out uneven and a little different.
  const FS = 4;                       // field resolution, px
  let field = null, FW = 0, FH = 0;
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263 + chapter * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
  }
  function occ(x, y) {
    const u = x / T - 0.5, v = y / T - 0.5, i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j;
    const a = solid(i, j) ? 1 : 0, b = solid(i + 1, j) ? 1 : 0, c = solid(i, j + 1) ? 1 : 0, d = solid(i + 1, j + 1) ? 1 : 0;
    return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
  }
  function buildField() {
    FW = Math.ceil(WW / FS) + 1; FH = Math.ceil(WH / FS) + 1;
    field = new Float32Array(FW * FH);
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
      const px = x * FS, py = y * FS;
      const n = vnoise(px / 38, py / 38) * 0.12 + vnoise(px / 11 + 50, py / 11) * 0.05 - 0.025;
      field[y * FW + x] = occ(px, py) + n;
    }
  }
  function D(x, y) {
    if (x < 0 || y < 0 || x >= WW || y >= WH) return 1;
    const u = x / FS, v = y / FS, i = u | 0, j = v | 0, fx = u - i, fy = v - j;
    const k = j * FW + i;
    const a = field[k], b = field[k + 1], c = field[k + FW], d = field[k + FW + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  const rock = (x, y) => D(x, y) > 0.5;
  function normalAt(x, y) {
    const gx = D(x + 2, y) - D(x - 2, y), gy = D(x, y + 2) - D(x, y - 2);
    const l = Math.hypot(gx, gy) || 1;
    return { nx: -gx / l, ny: -gy / l };
  }
  function cast(ox, oy, dx, dy, maxD) {
    const st = 3;
    let t = 0;
    if (rock(ox, oy)) return { d: 0, ...normalAt(ox, oy) };
    while (t < maxD) {
      t += st;
      if (rock(ox + dx * t, oy + dy * t)) {
        let lo = t - st, hi = t;
        for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (rock(ox + dx * m, oy + dy * m)) hi = m; else lo = m; }
        if (lo > maxD) return null;
        const hx = ox + dx * lo, hy = oy + dy * lo;
        return { d: lo, ...normalAt(hx, hy) };
      }
    }
    return null;
  }
  function clearLine(ax, ay, bx, by) {
    const d = Math.hypot(bx - ax, by - ay);
    if (d < 1) return true;
    const h = cast(ax, ay, (bx - ax) / d, (by - ay) / d, d);
    return !h;
  }
  const DIRS = Array.from({ length: 16 }, (_, i) => [Math.cos(i / 16 * Math.PI * 2), Math.sin(i / 16 * Math.PI * 2)]);

  // ---------- the call ----------
  // kind: "voice" (yours), "crystal" (quiet, wakes nothing), "bump", "final"
  function emit(ox, oy, range, strength, kind) {
    const rays = kind === "crystal" ? 56 : kind === "bump" ? 26 : kind === "final" ? 260 : 170;
    const off = rnd() * Math.PI * 2;
    const pts = new Array(rays), second = [], seen = new Map();
    const sectors = [];
    for (let s = 0; s < 8; s++) sectors.push({ angle: s / 8 * Math.PI * 2, dist: Infinity });
    for (let i = 0; i < rays; i++) {
      const a = off + i / rays * Math.PI * 2;
      const dx = Math.cos(a), dy = Math.sin(a);
      const h = cast(ox, oy, dx, dy, range);
      const wd = h ? h.d : Infinity;
      // things that are alive
      let who = null, cd = Infinity;
      if (kind === "voice" || kind === "final") {
        for (const L of listeners) {
          const fx = L.x - ox, fy = L.y - oy, t = fx * dx + fy * dy;
          if (t <= 0) continue;
          const p2 = fx * fx + fy * fy - t * t, r2 = 15 * 15;
          if (p2 < r2) { const th = t - Math.sqrt(r2 - p2); if (th < cd && th < wd && th < range) { cd = th; who = L; } }
        }
      }
      const jitter = () => (rnd() - 0.5) * 1.6;
      if (who && (!seen.has(who) || seen.get(who).d > cd)) seen.set(who, { L: who, d: cd, x: who.x, y: who.y });
      if (who) { pts[i] = { x: ox + dx * cd + jitter(), y: oy + dy * cd + jitter(), d: cd, k: "red", w: 0.8 + rnd() }; continue; }
      if (!h) { pts[i] = null; continue; }
      const hx = ox + dx * h.d, hy = oy + dy * h.d;
      pts[i] = { x: hx + jitter(), y: hy + jitter(), d: h.d, k: kind === "crystal" ? "warm" : "cold", w: 0.7 + rnd() * 1.1 };
      const sIdx = Math.floor(((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2) * 8) % 8;
      if (h.d < sectors[sIdx].dist) sectors[sIdx].dist = h.d;
      // the bounce
      const rem = (range - h.d) * 0.55;
      if (rem > 24 && kind !== "bump") {
        const dot = dx * h.nx + dy * h.ny;
        const rx = dx - 2 * dot * h.nx, ry = dy - 2 * dot * h.ny;
        const h2 = cast(hx + h.nx * 0.5, hy + h.ny * 0.5, rx, ry, rem);
        if (h2) second.push({ x: hx + rx * h2.d + jitter(), y: hy + ry * h2.d + jitter(), d: h.d + h2.d, k: kind === "crystal" ? "warm" : "deep", w: 0.5 + rnd() * 0.6 });
      }
    }
    const e = { t: time, ox, oy, range, strength, kind, pts, second, mem: [], seen: [...seen.values()], motes: [] };
    // memory: what the cave left in you
    for (const p of pts) if (p && p.k !== "red") e.mem.push(p);
    for (const p of second) e.mem.push(p);
    e.mem.sort((a, b) => a.d - b.d); e.mi = 0;
    if (kind !== "bump") {
      for (const m of motes) {
        const d = Math.hypot(m.x - ox, m.y - oy);
        if (d < range && (d < 50 || clearLine(ox, oy, m.x, m.y))) e.motes.push({ m, d });
      }
    }
    echoes.push(e);

    if (kind === "voice" || kind === "final") {
      Sound.call(strength, range, sectors);
      // who heard it
      if (kind === "voice") for (const L of listeners) {
        const d = Math.hypot(L.x - ox, L.y - oy);
        if (d < range * 1.02 && (d < 40 || clearLine(ox, oy, L.x, L.y))) L.wake = { at: time + d / WAVE, x: ox, y: oy };
      }
      for (const m of memories) {
        const d = Math.hypot(m.x - ox, m.y - oy);
        if (!m.got && d < range && clearLine(ox, oy, m.x, m.y)) m.lit = time + d / WAVE;
      }
      // the way home answers
      const de = Math.hypot(exit.x - ox, exit.y - oy);
      if (de < range && clearLine(ox, oy, exit.x, exit.y)) exit.heard = time + de / WAVE;
    }
    return e;
  }

  function noiseAt(x, y, radius) {
    for (const L of listeners) {
      const d = Math.hypot(L.x - x, L.y - y);
      if (d < radius && clearLine(x, y, L.x, L.y)) L.wake = { at: time + d / WAVE, x, y };
    }
  }

  // ---------- path finding for the listeners ----------
  let prev = null;
  function bfs(sx, sy, gx, gy) {
    const N = GW * GH;
    if (!prev || prev.length !== N) prev = new Int32Array(N);
    prev.fill(-1);
    const s = sy * GW + sx, g = gy * GW + gx;
    if (solid(gx, gy)) return [];
    const q = new Int32Array(N); let qh = 0, qt = 0;
    q[qt++] = s; prev[s] = s;
    while (qh < qt) {
      const c = q[qh++]; if (c === g) break;
      const cx = c % GW, cy = (c / GW) | 0;
      const nb = [c + 1, c - 1, c + GW, c - GW];
      const ok = [cx + 1 < GW, cx > 0, cy + 1 < GH, cy > 0];
      for (let k = 0; k < 4; k++) { const n = nb[k]; if (ok[k] && prev[n] < 0 && grid[n] === 0) { prev[n] = c; q[qt++] = n; } }
    }
    if (prev[g] < 0) return [];
    const out = []; let c = g;
    while (c !== s) { out.push({ x: (c % GW) * T + T / 2, y: ((c / GW) | 0) * T + T / 2 }); c = prev[c]; }
    return out.reverse();
  }
  function goTo(L, x, y) {
    L.path = bfs(Math.floor(L.x / T), Math.floor(L.y / T), Math.floor(x / T), Math.floor(y / T));
    L.pi = 0; L.tx = x; L.ty = y;
  }
  function randomNear(L, rad) {
    for (let n = 0; n < 20; n++) {
      const cx = Math.floor(L.hx / T) + Math.floor((rnd() - 0.5) * rad * 2);
      const cy = Math.floor(L.hy / T) + Math.floor((rnd() - 0.5) * rad * 2);
      if (!solid(cx, cy)) return { x: cx * T + T / 2, y: cy * T + T / 2 };
    }
    return { x: L.hx, y: L.hy };
  }
  function step(L, speed, dt) {
    if (L.pi >= L.path.length) return true;
    const p = L.path[L.pi];
    const dx = p.x - L.x, dy = p.y - L.y, d = Math.hypot(dx, dy);
    const mv = speed * dt;
    if (d <= mv) { L.x = p.x; L.y = p.y; L.pi++; return L.pi >= L.path.length; }
    L.x += dx / d * mv; L.y += dy / d * mv;
    return false;
  }
  function spatial(x, y, maxD) {
    const dx = x - player.x, dy = y - player.y, d = Math.hypot(dx, dy);
    return { vol: clamp(1 - d / maxD, 0, 1), pan: clamp(dx / 320, -1, 1) };
  }

  function updateListeners(dt) {
    for (const L of listeners) {
      if (L.wake && time >= L.wake.at) {
        const w = L.wake; L.wake = null;
        if (L.state === "sleep" || L.state === "patrol") { const s = spatial(L.x, L.y, 700); Sound.growl(0.35 + s.vol, s.pan); }
        L.state = "hunt"; L.timer = 0; goTo(L, w.x, w.y);
      }
      const pd = Math.hypot(player.x - L.x, player.y - L.y);
      switch (L.state) {
        case "sleep": {
          L.breathT -= dt;
          if (L.breathT <= 0) { const s = spatial(L.x, L.y, 360); Sound.breath(s.vol, s.pan); L.breathT = 3.4; }
          break;
        }
        case "patrol": {
          if (step(L, 38, dt)) { const p = randomNear(L, 4); goTo(L, p.x, p.y); }
          if (pd < 46 && clearLine(L.x, L.y, player.x, player.y)) { L.state = "hunt"; goTo(L, player.x, player.y); const s = spatial(L.x, L.y, 600); Sound.growl(0.4 + s.vol, s.pan); }
          break;
        }
        case "hunt": {
          if (pd < 64 && clearLine(L.x, L.y, player.x, player.y)) {
            L.repath -= dt;
            if (L.repath <= 0) { goTo(L, player.x, player.y); L.repath = 0.25; }
          }
          if (step(L, 96, dt)) { L.state = "search"; L.timer = 2.8; const p = randomNear({ hx: L.x, hy: L.y }, 2); goTo(L, p.x, p.y); }
          break;
        }
        case "search": {
          L.timer -= dt;
          if (pd < 64 && clearLine(L.x, L.y, player.x, player.y)) { L.state = "hunt"; goTo(L, player.x, player.y); }
          else if (step(L, 34, dt) && L.timer > 0.6) { const p = randomNear({ hx: L.x, hy: L.y }, 2); goTo(L, p.x, p.y); }
          if (L.timer <= 0) { L.state = "return"; goTo(L, L.hx, L.hy); }
          break;
        }
        case "return": {
          if (pd < 50 && clearLine(L.x, L.y, player.x, player.y)) { L.state = "hunt"; goTo(L, player.x, player.y); }
          if (step(L, 52, dt)) L.state = L.patrols ? "patrol" : "sleep";
          break;
        }
      }
      if (L.state !== "sleep") {
        L.eyes = Math.min(1, L.eyes + dt * 2);
        L.clickT -= dt;
        if (L.clickT <= 0) {
          const s = spatial(L.x, L.y, 520); Sound.click(s.vol, s.pan);
          L.clickAt = time; L.clickT = L.state === "hunt" ? 0.45 : 0.9 + rnd() * 0.5;
        }
        if (pd < 15 && state === "play") die();
      } else L.eyes = Math.max(0, L.eyes - dt);
    }
  }

  // ---------- player ----------
  function updatePlayer(dt) {
    const P = player;
    let ax = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    let ay = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    if (ax && ay) { ax *= 0.7071; ay *= 0.7071; }
    const ACC = 760, MAX = 165;
    P.vx += ax * ACC * dt; P.vy += ay * ACC * dt;
    const drag = Math.pow(0.04, dt);
    if (!ax) P.vx *= drag; if (!ay) P.vy *= drag;
    P.vy += Math.sin(time * 2.1) * 6 * dt; // hovering is never perfectly still
    const sp = Math.hypot(P.vx, P.vy);
    if (sp > MAX) { P.vx *= MAX / sp; P.vy *= MAX / sp; }
    if (ax) P.face = ax > 0 ? 1 : -1;
    const before = Math.sin(P.flap);
    P.flap += dt * (6 + sp / 14);
    if (before < 0 && Math.sin(P.flap) >= 0 && sp > 40) Sound.wing(sp / 165);

    // move + bounce off the cave
    let impact = 0, nx = 0, ny = 0;
    const steps = 2;
    for (let st = 0; st < steps; st++) {
      P.x += P.vx * dt / steps; P.y += P.vy * dt / steps;
      for (let it = 0; it < 3; it++) {
        let px = 0, py = 0, any = false;
        for (const [ux, uy] of DIRS) {
          const v = D(P.x + ux * R, P.y + uy * R) - 0.5;
          if (v > 0) { const pen = Math.min(4, v * T); px -= ux * pen; py -= uy * pen; any = true; }
        }
        if (D(P.x, P.y) > 0.5) { const n = normalAt(P.x, P.y); px += n.nx * 3; py += n.ny * 3; any = true; }
        if (!any) break;
        const l = Math.hypot(px, py) || 1;
        const ux = px / l, uy = py / l;
        P.x += px * 0.35; P.y += py * 0.35;
        const vn = P.vx * ux + P.vy * uy;
        if (vn < 0) { if (-vn > impact) { impact = -vn; nx = -ux; ny = -uy; } P.vx -= 1.55 * vn * ux; P.vy -= 1.55 * vn * uy; }
      }
    }
    if (impact > 55) {
      stats.bumps++;
      const v = clamp(impact / 170, 0.15, 1);
      Sound.bump(v, 0);
      emit(P.x + nx * (R - 2), P.y + ny * (R - 2), 30 + impact * 0.25, 0.3, "bump");
      noiseAt(P.x, P.y, 40 + impact * 0.9);
      for (let k = 0; k < 3 + v * 4; k++) {
        particles.push({ x: P.x + nx * R, y: P.y + ny * R, vx: (rnd() - 0.5) * 50 - nx * 25, vy: -rnd() * 30 - ny * 20, t: 0, life: 0.5 + rnd() * 0.6 });
      }
      P.hurt = 0.25 * v;
      shake = Math.max(shake, 2.5 * v);
    }

    // calling
    P.cool -= dt;
    if (pressed.call) P.want = true;
    if (P.want && keys.call && P.cool <= 0 && !P.charging) { P.charging = true; P.want = false; }
    if (!keys.call) P.want = false;
    if (P.charging && keys.call) P.charge = Math.min(1, P.charge + dt / 0.85);
    if (P.charging && !keys.call) {
      const s = 0.3 + 0.7 * P.charge;
      emit(P.x, P.y, lvl.voice * s, s, "voice");
      stats.calls++; P.charging = false; P.charge = 0; P.cool = 0.32;
      if (onboard === 0) { onboard = 1; onboardT = 0; }
    }
    P.hurt = Math.max(0, P.hurt - dt);
    P.travel += sp * dt;
    if (onboard === 1 && P.travel > 70) onboard = 2;

    // the way you came, for later
    P.trail -= dt;
    if (P.trail <= 0) {
      const jg = journeys[chapter];
      if (jg) { jg.fillStyle = "rgba(255,214,150,0.55)"; jg.fillRect(P.x / 4 - 0.6, P.y / 4 - 0.6, 1.2, 1.2); }
      P.trail = 0.05;
    }

    // crystals
    for (const c of crystals) {
      if (!c.on && Math.hypot(c.x - P.x, c.y - P.y) < 22) {
        c.on = true; checkpoint = { x: c.x, y: c.y }; Sound.chime(); emit(c.x, c.y, 150, 0.6, "crystal");
      }
    }
    // memories
    for (const m of memories) {
      if (m.got) continue;
      m.humT -= dt;
      if (m.humT <= 0) { const s = spatial(m.x, m.y, 330); Sound.hum(s.vol, s.pan); m.humT = 3.4; }
      if (Math.hypot(m.x - P.x, m.y - P.y) < 18) {
        m.got = true; memFound[chapter] = true; store("memories", memFound);
        Sound.lullaby(0.15);
        emit(m.x, m.y, 170, 0.8, "crystal");
        memText = { lines: lvl.memory, t: 0 };
      }
    }
    // tips
    for (const t of tips) {
      const near = Math.hypot(t.x - P.x, t.y - P.y) < 95;
      t.a = clamp(t.a + (near ? dt * 1.5 : -dt * 0.8), 0, 1);
    }
    // home
    if (Math.hypot(exit.x - P.x, exit.y - P.y) < 24) finishChapter();
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.t += dt; p.vy += 260 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.t > p.life) particles.splice(i, 1);
    }
  }

  // how close the danger is, and what your heart does about it
  function updateDanger(dt) {
    let danger = 0;
    for (const L of listeners) {
      if (L.state !== "hunt" && L.state !== "search") continue;
      const d = Math.hypot(L.x - player.x, L.y - player.y);
      danger = Math.max(danger, clamp(1 - d / 340, 0, 1) * (L.state === "hunt" ? 1 : 0.6));
    }
    tension = lerp(tension, danger, clamp(dt * 2, 0, 1));
    if (danger > 0.05) {
      heartT -= dt;
      if (heartT <= 0) { Sound.heart(0.35 + 0.65 * danger); heartT = lerp(1.05, 0.42, danger); }
    } else heartT = 0;
  }

  // ---------- state ----------
  let state = "title", stateT = 0, time = 0, shake = 0, flash = 0, lastDt = 1 / 60;
  let story = null; // { lines, after }
  let pauseSel = 0, deathMsg = "";
  const DEATH = ["Again. Softer this time.", "It heard you.", "Wait for it to fall back asleep.", "Not that way.", "Breathe. Try again."];

  function setState(s) { state = s; stateT = 0; }

  function startGame(from) {
    if (from === 0) {
      stats = { calls: 0, bumps: 0, deaths: 0, time: 0 };
      memFound = [false, false, false, false]; store("memories", memFound);
      journeys.length = 0;
    }
    chapter = from;
    showStory(LEVELS[from].intro, () => { loadLevel(from); setState("play"); banner = 0; }, LEVELS[from].name);
  }
  function showStory(lines, after, heading) {
    story = { lines, after, heading: heading || "" };
    setState("story");
  }
  function finishChapter() {
    Sound.arrive();
    const next = chapter + 1;
    store("chapter", Math.min(next, LEVELS.length - 1)); store("stats", stats);
    if (next >= LEVELS.length) { beginEnding(); return; }
    showStory(lvl.outro, () => startGame(next), "");
  }
  function die() {
    stats.deaths++;
    Sound.caught(); flash = 1; shake = 7;
    deathMsg = DEATH[stats.deaths % DEATH.length];
    setState("dying");
  }
  function respawn() {
    resetPlayer();
    echoes = []; particles = [];
    for (const L of listeners) { L.x = L.hx; L.y = L.hy; L.state = L.patrols ? "patrol" : "sleep"; L.path = []; L.wake = null; L.eyes = 0; }
    setState("play");
  }

  // ---------- ending ----------
  let ending = null;
  function beginEnding() {
    const full = memFound.every(Boolean);
    ending = { t: 0, full, lift: full ? 14 : 11.5, called: false, m1: false, m2: false, sang: false,
      mom: { x: exit.x + 16, y: exit.y + 2, flap: 1 } };
    for (const L of listeners) { L.state = "sleep"; L.wake = null; L.eyes = 0; L.x = L.hx; L.y = L.hy; }
    finished = true; store("finished", true);
    Sound.setMood("home");
    setState("ending");
  }

  // ---------- outside ----------
  // After the reunion: open sky, nothing to hit, and the stars answer your call instead of rock.
  let sky = null;
  const skyBg = document.createElement("canvas"); skyBg.width = VW; skyBg.height = VH;
  (() => {
    const g = skyBg.getContext("2d");
    const gr = g.createLinearGradient(0, 0, 0, VH);
    gr.addColorStop(0, "#03050c"); gr.addColorStop(0.7, "#080c18"); gr.addColorStop(1, "#0f1424");
    g.fillStyle = gr; g.fillRect(0, 0, VW, VH);
  })();
  const KID_SLOTS = [[-38, 16], [-64, -6], [-30, -34]];
  const COUNT = ["One.", "Two.", "Three."];

  function beginSky() {
    const full = memFound.every(Boolean);
    const W = 2600, H = 1500;
    const gy = x => H - 150 - Math.sin(x / 260) * 38 - Math.sin(x / 97 + 1) * 12 + (Math.abs(x - 420) < 70 ? Math.cos((x - 420) / 70 * Math.PI / 2) * 46 : 0);
    sky = { t: 0, W, H, gy, full, stars: [], ground: [], calls: [], kids: [], joined: 0, n: 0, lastCall: 0,
      text: null, said: {}, end: 0, final: 0, sang: false, mom: { x: 470, y: gy(420) - 70, flap: 1 } };
    for (let i = 0; i < 560; i++) sky.stars.push({ x: rnd() * W, y: rnd() * (H - 300), w: 0.4 + rnd() * 1.3, ph: rnd() * 6.28, lit: -10, k: 0 });
    for (let x = 0; x <= W; x += 10) sky.ground.push({ x, y: gy(x) + (rnd() - 0.5) * 3, lit: -10, k: 0 });
    if (full) [[1150, 560], [1760, 930], [2240, 420]].forEach(([x, y], n) =>
      sky.kids.push({ x, y, hx: x, hy: y, n, state: "wait", at: 0, flap: rnd() * 6, chirpT: 1.5 + n * 1.3, chirpAt: -10 }));
    player.x = 420; player.y = gy(420) - 50; player.vx = 30; player.vy = -70; player.face = 1;
    player.charge = 0; player.charging = false; player.want = false; player.cool = 0.5;
    cam.x = clamp(player.x - VW / 2, 0, W - VW); cam.y = clamp(player.y - VH / 2 - 40, 0, H - VH);
    Sound.setMood("home");
    setState("sky");
  }
  function say(str) { sky.text = { str, t: sky.t }; }

  function skyCall(str) {
    const s = sky, P = player, range = 640 * str;
    s.calls.push({ t: time, x: P.x, y: P.y, range });
    s.n++; s.lastCall = s.t; stats.calls++;
    const down = s.gy(P.x) - P.y;
    Sound.call(str, range, down < range ? [{ angle: Math.PI / 2, dist: down }] : []);
    const light = p => { const d = Math.hypot(p.x - P.x, p.y - P.y); if (d < range) { p.lit = time + d / WAVE; p.k = str * (1 - 0.5 * d / range); } };
    s.stars.forEach(light); s.ground.forEach(light);
    for (const k of s.kids) {
      const d = Math.hypot(k.x - P.x, k.y - P.y);
      if (k.state === "wait" && d < range) { k.state = "heard"; k.at = time + d / WAVE + 0.35; }
    }
  }

  function updateSky(dt) {
    const s = sky, P = player;
    s.t += dt;
    let ax = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    let ay = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    if (ax && ay) { ax *= 0.7071; ay *= 0.7071; }
    P.vx += ax * 760 * dt; P.vy += ay * 760 * dt;
    const drag = Math.pow(0.04, dt);
    if (!ax) P.vx *= drag; if (!ay) P.vy *= drag;
    const sp = Math.hypot(P.vx, P.vy);
    if (sp > 175) { P.vx *= 175 / sp; P.vy *= 175 / sp; }
    if (ax) P.face = ax > 0 ? 1 : -1;
    const before = Math.sin(P.flap);
    P.flap += dt * (6 + sp / 14);
    if (before < 0 && Math.sin(P.flap) >= 0 && sp > 40) Sound.wing(sp / 175);
    P.x = clamp(P.x + P.vx * dt, 30, s.W - 30);
    P.y = clamp(P.y + P.vy * dt, 30, s.gy(P.x) - 26);

    P.cool -= dt;
    if (pressed.call) P.want = true;
    if (P.want && keys.call && P.cool <= 0 && !P.charging) { P.charging = true; P.want = false; }
    if (!keys.call) P.want = false;
    if (P.charging && keys.call) P.charge = Math.min(1, P.charge + dt / 0.85);
    if (P.charging && !keys.call) { skyCall(0.3 + 0.7 * P.charge); P.charging = false; P.charge = 0; P.cool = 0.32; }

    // she stays right beside you now
    const m = s.mom;
    m.x = lerp(m.x, P.x + 30 * P.face, clamp(dt * 2.5, 0, 1));
    m.y = lerp(m.y, P.y - 18 + Math.sin(s.t * 2) * 4, clamp(dt * 2.5, 0, 1));
    m.flap += dt * 8;

    for (const k of s.kids) {
      if (k.state === "wait") {
        k.flap += dt * 4;
        k.y = k.hy + Math.sin(time * 1.3 + k.hx) * 6;
        k.chirpT -= dt;
        if (k.chirpT <= 0) { const a = spatial(k.x, k.y, 1100); Sound.kid(a.vol * 0.7, a.pan); k.chirpAt = time; k.chirpT = 3.6 + rnd() * 2; }
      } else if (k.state === "heard") {
        k.flap += dt * 6;
        if (time >= k.at) { const a = spatial(k.x, k.y, 1100); Sound.kid(0.5 + a.vol, a.pan); k.chirpAt = time; k.state = "join"; }
      } else {
        k.flap += dt * 11;
        const [ox, oy] = KID_SLOTS[k.n];
        const tx = P.x + ox * P.face, ty = P.y + oy;
        if (k.state === "join") {
          const dx = tx - k.x, dy = ty - k.y, d = Math.hypot(dx, dy), mv = 190 * dt;
          if (d > mv) { k.x += dx / d * mv; k.y += dy / d * mv; } else { k.x = tx; k.y = ty; }
          if (d < 40) {
            k.state = "home"; s.joined++;
            say(COUNT[s.joined - 1]);
            Sound.chime();
            if (s.joined === s.kids.length) s.final = s.t + 2;
          }
        } else {
          k.x = lerp(k.x, tx, clamp(dt * 3, 0, 1));
          k.y = lerp(k.y, ty + Math.sin(s.t * 3 + k.n) * 3, clamp(dt * 3, 0, 1));
        }
      }
    }

    if (!s.said.out && s.t > 2.2) { s.said.out = true; say("Outside."); }
    if (!s.said.hint && s.t > 8 && !s.lastCall) { s.said.hint = true; say(s.full ? "Somebody else is out here. Listen." : "Call out. There's nothing to be afraid of up here."); }
    if (s.full && s.final && s.t >= s.final && !s.sang) {
      s.sang = true; say("Four."); Sound.lullaby(0); s.end = s.t + 8;
      // and the whole sky answers at once
      s.calls.push({ t: time, x: P.x, y: P.y, range: 2400 });
      for (const st of s.stars) { const d = Math.hypot(st.x - P.x, st.y - P.y); st.lit = time + d / WAVE * 0.7; st.k = 0.9; }
      for (const gp of s.ground) { const d = Math.hypot(gp.x - P.x, gp.y - P.y); gp.lit = time + d / WAVE * 0.7; gp.k = 0.7; }
    }
    if (!s.full && !s.end && (s.n >= 4 || s.t > 26)) { say("You stay close to her the whole way home."); s.end = s.t + 7; }
    if ((s.end && s.t > s.end) || s.t > 110 || hit("ok")) setState("credits");
  }

  function drawSky() {
    const s = sky, P = player, g = ctx;
    const tx = clamp(P.x - VW / 2 + P.vx * 0.3, 0, s.W - VW), ty = clamp(P.y - VH / 2 - 40 + P.vy * 0.3, 0, s.H - VH);
    const k = 1 - Math.pow(0.006, lastDt);
    cam.x = lerp(cam.x, tx, k); cam.y = lerp(cam.y, ty, k);
    g.drawImage(skyBg, 0, 0);
    g.save(); g.translate(-Math.round(cam.x), -Math.round(cam.y));
    g.globalCompositeOperation = "lighter";
    glow(GLOW.warm, s.W - 420, 300, 300, 0.09);
    const x0 = cam.x - 20, x1 = cam.x + VW + 20, y0 = cam.y - 20, y1 = cam.y + VH + 20;
    const lit = p => { const a = time - p.lit; return a >= 0 && a < 2.8 ? (1 - a / 2.8) * p.k : 0; };
    for (const st of s.stars) {
      if (st.x < x0 || st.x > x1 || st.y < y0 || st.y > y1) continue;
      const l = lit(st), tw = 0.07 + 0.05 * Math.sin(time * 1.7 + st.ph);
      glow(l > 0.03 ? GLOW.warm : GLOW.cold, st.x, st.y, 5 + st.w * 5 + l * 10, tw + l * 0.9);
    }
    for (let i = s.calls.length - 1; i >= 0; i--) {
      const c = s.calls[i], r = (time - c.t) * WAVE;
      if (r > c.range) { s.calls.splice(i, 1); continue; }
      g.strokeStyle = `rgba(255,214,160,${0.1 * (1 - r / c.range)})`; g.lineWidth = 1.2;
      g.beginPath(); g.arc(c.x, c.y, r, 0, Math.PI * 2); g.stroke();
    }
    // the hills you came out of
    for (let i = 0; i < s.ground.length - 1; i++) {
      const p = s.ground[i], q = s.ground[i + 1];
      if (q.x < x0 || p.x > x1) continue;
      g.strokeStyle = `rgba(196,214,240,${0.06 + Math.min(lit(p), lit(q)) * 0.7})`; g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
    }
    const seen = kd => kd.state === "wait" ? Math.max(0, 1 - (time - kd.chirpAt) / 1.4) * 0.6 : 1;
    for (const kd of s.kids) glow(GLOW.bat, kd.x, kd.y, 50, seen(kd) * 0.3);
    glow(GLOW.bat, s.mom.x, s.mom.y, 90, 0.3);
    glow(GLOW.bat, P.x, P.y, 70, 0.22 + P.charge * 0.25);
    g.globalCompositeOperation = "source-over";
    for (const kd of s.kids) { const a = seen(kd); if (a > 0.02) drawBat(kd.x, kd.y, 0.8, kd.flap, kd.state === "wait" ? 1 : P.face, a); }
    drawBat(s.mom.x, s.mom.y, 1.6, s.mom.flap, P.face, 1);
    if (P.charging) {
      g.strokeStyle = `rgba(255,230,200,${0.15 + P.charge * 0.35})`; g.lineWidth = 1;
      g.setLineDash([2, 4]); g.beginPath(); g.arc(P.x, P.y, 12 + P.charge * 16, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    }
    drawBat(P.x, P.y, 1, P.flap, P.face, 1);
    g.restore();
    for (const kd of s.kids) if (kd.state === "wait") edgeCue(kd.x, kd.y, GLOW.warm, "255,220,170", Math.max(0, 1 - (time - kd.chirpAt) / 1.6) * 0.8);
    if (s.text) {
      const long = s.text.str === "Four." || s.text.str.startsWith("You stay");
      const a = clamp((s.t - s.text.t) / 0.9, 0, 1) * clamp((s.text.t + (long ? 8 : 4.2) - s.t) / 1, 0, 1);
      text(s.text.str, VW / 2, VH - 74, 24, a, { color: "rgb(255,226,190)" });
    }
    const f = Math.max(clamp(1 - s.t / 2, 0, 1), s.end ? clamp((s.t - (s.end - 1.8)) / 1.6, 0, 1) : 0);
    if (f > 0) { g.fillStyle = `rgba(0,0,0,${f})`; g.fillRect(0, 0, VW, VH); }
  }

  // ---------- title ----------
  let titleDots = null, titlePing = -10, titleBat = { x: VW / 2, y: 360 };
  function buildTitle() {
    const c = document.createElement("canvas"); c.width = VW; c.height = 240;
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
    g.font = "italic 118px Georgia, 'Times New Roman', serif";
    g.fillText("Call Home", VW / 2, 120);
    const d = g.getImageData(0, 0, VW, 240).data;
    titleDots = [];
    for (let y = 0; y < 240; y += 3) for (let x = 0; x < VW; x += 3) {
      if (d[(y * VW + x) * 4 + 3] > 140 && rnd() < 0.62) titleDots.push({ x: x + (rnd() - 0.5) * 1.5, y: y + 70 + (rnd() - 0.5) * 1.5, w: 0.6 + rnd() * 1.1 });
    }
  }

  // ---------- update ----------
  function update(dt) {
    time += dt; stateT += dt; lastDt = dt;
    shake = Math.max(0, shake - dt * 14); flash = Math.max(0, flash - dt * 1.6);
    Sound.tick(dt, state === "play");
    if (hit("full")) { try { if (!document.fullscreenElement) document.documentElement.requestFullscreen(); else document.exitFullscreen(); } catch (e) {} }
    if (hit("mute")) Sound.setMusic(Sound.music > 0 ? 0 : 0.7);

    switch (state) {
      case "title": {
        if (!titleDots) buildTitle();
        if (time - titlePing > 3.4) titlePing = time;
        titleBat.x = VW / 2 + Math.sin(time * 0.7) * 160; titleBat.y = 372 + Math.sin(time * 1.9) * 10;
        const saved = load("chapter", 0);
        if (stateT > 0.4) {
          if (saved > 0 && hit("cont")) { Sound.init(); startGame(saved); }
          else if (hit("call") || hit("ok") || hit("new")) { Sound.init(); store("chapter", 0); startGame(0); }
        }
        break;
      }
      case "story": {
        const shown = story.lines.length * 1.25 + 0.6;
        if (stateT > 0.5 && (hit("call") || hit("ok"))) {
          if (stateT < shown) stateT = shown; else story.after();
        }
        break;
      }
      case "play": {
        if (hit("pause")) { setState("pause"); pauseSel = 0; break; }
        if (hit("restart")) { respawn(); break; }
        levelTime += dt; stats.time += dt; banner += dt; onboardT += dt;
        updatePlayer(dt);
        if (state !== "play") break;
        updateListeners(dt);
        updateParticles(dt);
        updateDanger(dt);
        if (memText) { memText.t += dt; if (memText.t > 8) memText = null; }
        motherTimer -= dt;
        if (motherTimer <= 0) { Sound.mother(exit.x - player.x, exit.y - player.y, false); motherTimer = 5.5 + rnd() * 1.5; exit.call = time; }
        for (const c of crystals) if (c.on) { c.t -= dt; if (c.t <= 0) { emit(c.x, c.y, 120, 0.5, "crystal"); c.t = 2.6; } }
        break;
      }
      case "pause": {
        if (hit("pause")) { setState("play"); break; }
        if (hit("up")) pauseSel = (pauseSel + 4) % 5;
        if (hit("down")) pauseSel = (pauseSel + 1) % 5;
        const lr = (hit("right") ? 1 : 0) - (hit("left") ? 1 : 0);
        if (pauseSel === 1 && lr) Sound.setMusic(clamp(Math.round((Sound.music + lr * 0.1) * 10) / 10, 0, 1));
        if (pauseSel === 2 && lr) Sound.setSfx(clamp(Math.round((Sound.sfx + lr * 0.1) * 10) / 10, 0, 1));
        if (hit("ok") || hit("call")) {
          if (pauseSel === 0) setState("play");
          else if (pauseSel === 3) { checkpoint = { ...spawn }; for (const c of crystals) c.on = false; respawn(); }
          else if (pauseSel === 4) { store("stats", stats); setState("title"); }
        }
        store("vol", [Sound.music, Sound.sfx]);
        break;
      }
      case "dying": {
        updateListeners(dt * 0.3);
        updateParticles(dt);
        if (stateT > 1.6) respawn();
        break;
      }
      case "ending": {
        const e = ending; e.t += dt;
        if (!e.called && e.t > 1.2) { e.called = true; emit(player.x, player.y - 4, 900, 1, "final"); }
        if (!e.m1 && e.t > 2.1) { e.m1 = true; Sound.mother(0, -40, true); }
        if (!e.m2 && e.t > 3.8) { e.m2 = true; Sound.mother(0, -40, true); }
        if (e.full && !e.sang && e.t > 10.4) { e.sang = true; Sound.lullaby(0); }
        player.face = 1;
        if (e.t < e.lift) {
          player.flap += dt * 5; e.mom.flap += dt * 2.4;
          player.y = lerp(player.y, exit.y + 10, dt * 1.5);
          player.x = lerp(player.x, exit.x - 12, dt * 1.5);
        } else {
          // and then the two of you go
          const k = e.t - e.lift, vy = Math.min(95, 20 + k * 55);
          player.flap += dt * 12; e.mom.flap += dt * 10;
          player.y -= vy * dt; player.x += Math.sin(k * 2.2) * 16 * dt;
          e.mom.x = lerp(e.mom.x, player.x + 30 + Math.sin(k * 3.1) * 4, clamp(dt * 3, 0, 1));
          e.mom.y = lerp(e.mom.y, player.y - 8 + Math.sin(k * 2.6) * 3, clamp(dt * 3, 0, 1));
        }
        if (e.t > (e.full ? 12 : 9.5) && (hit("call") || hit("ok"))) beginSky();
        else if (e.t > e.lift + 4.6) beginSky();
        break;
      }
      case "sky": {
        updateSky(dt);
        break;
      }
      case "credits": {
        if (stateT > 1.5 && (hit("call") || hit("ok"))) { store("chapter", 0); Sound.setMood("cave"); setState("title"); }
        break;
      }
    }
    if (state !== "play" && state !== "pause") tension = lerp(tension, 0, clamp(dt * 1.5, 0, 1));
    if (tension < 0.01) tension = 0;
    if (Math.abs(tension - tensionSent) > 0.02 || (tension === 0 && tensionSent !== 0)) { Sound.setTension(tension); tensionSent = tension; }
    for (const k in pressed) pressed[k] = false;
  }

  // ---------- drawing ----------
  function glow(img, x, y, size, a) {
    if (a <= 0.003) return;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
    ctx.globalAlpha = 1;
  }

  function drawEchoes() {
    const g = ctx;
    // memory first: the shape of the cave you've already heard
    g.globalAlpha = 1;
    g.drawImage(memory, 0, 0);
    const jg = journeys[chapter];

    g.globalCompositeOperation = "lighter";
    for (let ei = echoes.length - 1; ei >= 0; ei--) {
      const e = echoes[ei];
      const age = time - e.t;
      const life = e.kind === "crystal" ? 1.6 : e.kind === "bump" ? 1.1 : e.kind === "final" ? 9 : 2.2 + 1.3 * e.strength;
      const maxAge = e.range / WAVE + life;
      if (age > maxAge + 0.2) { echoes.splice(ei, 1); continue; }

      // the wavefront
      const r = age * WAVE;
      if (r < e.range && e.kind !== "bump") {
        const a = (1 - r / e.range) * (e.kind === "crystal" ? 0.05 : 0.11);
        g.strokeStyle = e.kind === "crystal" ? `rgba(255,214,160,${a})` : `rgba(180,210,255,${a})`;
        g.lineWidth = 1.2; g.beginPath(); g.arc(e.ox, e.oy, r, 0, Math.PI * 2); g.stroke();
      }

      // burn into memory as the wave arrives
      if (jg) jg.fillStyle = "rgba(170,205,255,0.28)";
      while (e.mi < e.mem.length && e.mem[e.mi].d <= r) {
        const p = e.mem[e.mi++];
        if (e.kind === "bump") continue;
        mctx.fillStyle = p.k === "warm" ? "rgba(255,220,170,0.06)" : "rgba(170,205,255,0.055)";
        mctx.fillRect(p.x - 1, p.y - 1, 2, 2);
        if (jg && e.kind !== "crystal") jg.fillRect(p.x / 4 - 0.4, p.y / 4 - 0.4, 0.8, 0.8);
      }

      const pts = e.pts, n = pts.length;
      const fade = p => {
        const t = age - p.d / WAVE;
        if (t < 0) return 0;
        const k = 1 - p.d / (e.range + 1);
        const pop = t < 0.06 ? 1.6 : 1;
        return Math.max(0, 1 - t / life) * (0.35 + 0.65 * Math.pow(k, 0.6)) * (0.55 + 0.45 * e.strength) * pop;
      };
      // dust in the air catches the wave for a moment as it goes by
      for (const o of e.motes) {
        const t = age - o.d / WAVE;
        if (t < 0 || t > 0.8) continue;
        const m = o.m;
        const a = (1 - t / 0.8) * (e.kind === "crystal" ? 0.25 : 0.6) * (1 - 0.5 * o.d / e.range);
        glow(e.kind === "crystal" ? GLOW.warm : GLOW.cold, m.x + Math.sin(time * 0.4 + m.ph) * 3, m.y + Math.cos(time * 0.3 + m.ph) * 2, 4 + m.w * 4, a);
      }
      // sketchy contour lines between neighbouring hits
      for (let i = 0; i < n; i++) {
        const p = pts[i], q = pts[(i + 1) % n];
        if (!p || !q || p.k !== q.k) continue;
        const dd = Math.hypot(p.x - q.x, p.y - q.y);
        if (dd > 26) continue;
        const a = Math.min(fade(p), fade(q));
        if (a <= 0.01) continue;
        const c = COL[p.k];
        g.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${a * 0.7})`;
        g.lineWidth = p.w; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke();
      }
      for (const p of pts) {
        if (!p) continue;
        const a = fade(p); if (a <= 0.01) continue;
        glow(GLOW[p.k], p.x, p.y, 10 + p.w * 6, a * 0.8);
      }
      for (const p of e.second) {
        const a = fade(p) * 0.5; if (a <= 0.01) continue;
        glow(GLOW[p.k], p.x, p.y, 8 + p.w * 4, a);
      }
      for (const sh of e.seen) {
        const a = fade(sh); if (a <= 0.01) continue;
        drawListener(sh.x, sh.y, sh.L, Math.min(1, a * 1.3));
      }
    }
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    // memory slowly fades, like real memory
    if ((frame & 7) === 0) {
      mctx.globalCompositeOperation = "destination-out";
      mctx.fillStyle = "rgba(0,0,0,0.012)"; mctx.fillRect(0, 0, WW, WH);
      mctx.globalCompositeOperation = "source-over";
    }
  }

  // what the echo shows you: something long-legged, hunched, listening
  function drawListener(x, y, L, a) {
    const g = ctx;
    let sd = Math.floor(L.hx * 7 + L.hy * 13);
    const r = () => { sd = (sd * 16807) % 2147483647; return (sd % 1000) / 1000; };
    g.save(); g.translate(x, y);
    g.strokeStyle = `rgba(255,104,80,${a * 0.85})`; g.lineWidth = 1.1; g.lineJoin = "round"; g.lineCap = "round";
    // legs: jointed, uneven
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1, k = i % 3;
      const bx = side * (3 + k * 2), by = -2 + k * 3;
      const kx = side * (11 + r() * 5), ky = -9 + k * 7 + r() * 3;
      const fx = side * (16 + r() * 7), fy = 4 + k * 5 + r() * 4;
      g.beginPath(); g.moveTo(bx, by); g.lineTo(kx, ky); g.lineTo(fx, fy); g.stroke();
    }
    // body
    g.beginPath();
    g.moveTo(-7, 0);
    g.bezierCurveTo(-8, -9, 8, -10, 7, -1);
    g.bezierCurveTo(9, 6, 3, 11, 0, 10);
    g.bezierCurveTo(-4, 11, -9, 6, -7, 0);
    g.stroke();
    // the ear-things it hears you with
    g.beginPath(); g.moveTo(-4, -7); g.quadraticCurveTo(-9, -16, -5 - r() * 3, -19); g.moveTo(4, -7); g.quadraticCurveTo(9, -16, 5 + r() * 3, -19); g.stroke();
    g.restore();
    g.globalCompositeOperation = "lighter";
    glow(GLOW.red, x, y, 46, a * 0.25);
  }

  function drawBat(x, y, s, flap, face, alpha) {
    const g = ctx;
    g.save(); g.translate(x, y); g.scale(face * s, s); g.globalAlpha = alpha;
    const w = Math.sin(flap) * 0.9;
    g.strokeStyle = "rgba(240,226,206,0.95)"; g.fillStyle = "rgba(24,18,16,1)";
    g.lineWidth = 1.1; g.lineJoin = "round";
    // wings, a little uneven on purpose
    for (const side of [-1, 1]) {
      g.beginPath();
      g.moveTo(side * 2, -1);
      g.quadraticCurveTo(side * 7, -6 - w * 6, side * 13, -3 - w * 7);
      g.lineTo(side * 11, 0 - w * 3);
      g.quadraticCurveTo(side * 9, 1 - w, side * 7.5, 2 - w * 2);
      g.quadraticCurveTo(side * 5, 1, side * 2, 2.5);
      g.closePath(); g.fill(); g.stroke();
    }
    // body
    g.beginPath(); g.ellipse(0, 0.5, 3.4, 4.4, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    // ears
    g.beginPath(); g.moveTo(-2.2, -3); g.lineTo(-1.6, -6.4); g.lineTo(-0.6, -3.6); g.moveTo(2.2, -3); g.lineTo(1.6, -6.4); g.lineTo(0.6, -3.6); g.stroke();
    // eyes
    g.fillStyle = "rgba(255,240,220,1)";
    g.fillRect(0.6, -1.4, 1.1, 1.1); g.fillRect(-1.7, -1.4, 1.1, 1.1);
    g.restore(); g.globalAlpha = 1;
  }

  function drawWorld() {
    const g = ctx;
    const sx = (rnd() - 0.5) * shake, sy = (rnd() - 0.5) * shake;
    const P = player;
    g.save();
    g.translate(Math.round(-cam.x + sx), Math.round(-cam.y + sy));

    // the way out: a faint warm breath of air, brighter when your call reaches it
    const heard = time - exit.heard;
    const hb = heard >= 0 && heard < 2.5 ? (1 - heard / 2.5) : 0;
    const callPulse = exit.call ? Math.max(0, 1 - (time - exit.call) / 1.2) : 0;
    g.globalCompositeOperation = "lighter";
    glow(GLOW.warm, exit.x, exit.y, 46 + Math.sin(time * 1.6) * 6 + hb * 70 + callPulse * 18, 0.32 + hb * 0.6 + callPulse * 0.25);
    g.globalCompositeOperation = "source-over";

    drawEchoes();

    g.globalCompositeOperation = "lighter";
    // crystals
    for (const c of (state === "ending" ? [] : crystals)) {
      const p = c.on ? 0.7 + Math.sin(time * 3 + c.x) * 0.15 : 0.16 + Math.sin(time * 1.3 + c.y) * 0.06;
      glow(GLOW.warm, c.x, c.y, c.on ? 34 : 22, p);
      g.strokeStyle = `rgba(255,226,180,${c.on ? 0.9 : 0.35})`; g.lineWidth = 1;
      g.beginPath(); g.moveTo(c.x, c.y - 7); g.lineTo(c.x + 4, c.y); g.lineTo(c.x, c.y + 6); g.lineTo(c.x - 4, c.y); g.closePath(); g.stroke();
    }
    // memories: hidden until you're close, or your call finds them
    for (const m of memories) {
      if (m.got) continue;
      const prox = clamp(1 - Math.hypot(m.x - P.x, m.y - P.y) / 110, 0, 1);
      const lit = time >= m.lit ? clamp(1 - (time - m.lit) / 3, 0, 1) : 0;
      const a = Math.max(prox * 0.9, lit);
      if (a <= 0.01) continue;
      const fl = 0.8 + Math.sin(time * 5 + m.x) * 0.1 + Math.sin(time * 11.3) * 0.05;
      glow(GLOW.warm, m.x, m.y, 30 + prox * 14, a * 0.55 * fl);
      glow(GLOW.bat, m.x, m.y, 10, a * 0.9);
      const s = 5 + Math.sin(time * 2.6) * 1.2;
      g.strokeStyle = `rgba(255,232,200,${a * 0.8})`; g.lineWidth = 1;
      g.beginPath(); g.moveTo(m.x - s, m.y); g.lineTo(m.x + s, m.y); g.moveTo(m.x, m.y - s); g.lineTo(m.x, m.y + s); g.stroke();
    }
    // grit knocked loose
    for (const p of particles) {
      const a = 1 - p.t / p.life;
      glow(GLOW.warm, p.x, p.y, 6, a * 0.35);
      g.fillStyle = `rgba(230,214,196,${a * 0.7})`; g.fillRect(p.x - 0.6, p.y - 0.6, 1.2, 1.2);
    }
    // listeners: you only ever see their eyes
    for (const L of listeners) {
      if (L.eyes <= 0) continue;
      const blink = Math.sin(time * 0.9 + L.hx) > 0.97 ? 0.2 : 1;
      const a = L.eyes * blink * (L.state === "hunt" ? 1 : 0.7);
      const ox = L.path[L.pi] ? clamp((L.path[L.pi].x - L.x) * 0.1, -2, 2) : 0;
      glow(GLOW.red, L.x - 5 + ox, L.y - 2, 14, a);
      glow(GLOW.red, L.x + 5 + ox, L.y - 2, 14, a);
      g.fillStyle = `rgba(255,120,96,${a})`;
      g.fillRect(L.x - 6 + ox, L.y - 3, 2, 2); g.fillRect(L.x + 4 + ox, L.y - 3, 2, 2);
    }
    // you
    glow(GLOW.bat, P.x, P.y, 70 + (P.hurt > 0 ? 30 : 0), 0.2 + P.charge * 0.25);
    g.globalCompositeOperation = "source-over";
    if (P.charging) {
      g.strokeStyle = `rgba(220,236,255,${0.15 + P.charge * 0.35})`; g.lineWidth = 1;
      g.setLineDash([2, 4]); g.beginPath(); g.arc(P.x, P.y, 12 + P.charge * 16, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    }
    drawBat(P.x, P.y, 1, P.flap, P.face, state === "dying" ? Math.max(0, 1 - stateT) : 1);
    g.restore();
  }

  // a small mark at the edge of the screen pointing at a sound you can't see.
  // Laptop speakers are close to mono, so the ears alone can't always tell you where it came from.
  function edgeCue(wx, wy, img, rgb, a) {
    if (a <= 0.02) return;
    const sx = wx - cam.x, sy = wy - cam.y, m = 26;
    if (sx > m && sx < VW - m && sy > m && sy < VH - m) return;
    const cx = VW / 2, cy = VH / 2, dx = sx - cx, dy = sy - cy;
    const k = Math.min((VW / 2 - m) / Math.max(Math.abs(dx), 1e-6), (VH / 2 - m) / Math.max(Math.abs(dy), 1e-6));
    const ex = cx + dx * k, ey = cy + dy * k;
    ctx.globalCompositeOperation = "lighter";
    glow(img, ex, ey, 44, a * 0.5);
    ctx.globalCompositeOperation = "source-over";
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(Math.atan2(dy, dx));
    ctx.strokeStyle = `rgba(${rgb},${a * 0.8})`; ctx.lineWidth = 1.4; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(-4, -6); ctx.lineTo(2, 0); ctx.lineTo(-4, 6); ctx.stroke();
    ctx.restore();
  }

  function text(str, x, y, size, a, opts = {}) {
    const g = ctx;
    g.globalAlpha = clamp(a, 0, 1);
    g.font = `${opts.italic === false ? "" : "italic "}${size}px Georgia, 'Times New Roman', serif`;
    g.textAlign = opts.align || "center"; g.textBaseline = "middle";
    g.fillStyle = opts.color || "rgb(236,226,212)";
    if (opts.spacing) { try { g.letterSpacing = opts.spacing + "px"; } catch (e) {} }
    g.fillText(str, x, y);
    if (opts.spacing) { try { g.letterSpacing = "0px"; } catch (e) {} }
    g.globalAlpha = 1;
  }
  const small = (str, x, y, a, align) => text(str, x, y, 13, a, { italic: false, color: "rgb(150,160,176)", spacing: 2, align });

  function drawTitle() {
    const g = ctx;
    g.globalCompositeOperation = "lighter";
    const age = time - titlePing;
    const ox = titleBat.x, oy = titleBat.y;
    for (const d of titleDots) {
      const dist = Math.hypot(d.x - ox, d.y - oy);
      const t = age - dist / 380;
      const a = t >= 0 ? Math.max(0, 1 - t / 2.6) : 0;
      glow(GLOW.cold, d.x, d.y, 6 + d.w * 4, 0.07 + a * 0.85);
    }
    const r = age * 380;
    if (r < 900) {
      g.strokeStyle = `rgba(180,210,255,${0.12 * (1 - r / 900)})`; g.lineWidth = 1.2;
      g.beginPath(); g.arc(ox, oy, r, 0, Math.PI * 2); g.stroke();
    }
    glow(GLOW.bat, ox, oy, 70, 0.25);
    const face = Math.cos(time * 0.7) > 0 ? 1 : -1;
    // once you've brought it home, it isn't alone on the title any more
    if (finished) {
      const mx = VW / 2 + Math.sin(time * 0.7 - 0.42) * 160, my = 360 + Math.sin(time * 1.9 - 0.7) * 10;
      glow(GLOW.bat, mx, my, 90, 0.22);
      g.globalCompositeOperation = "source-over";
      drawBat(mx, my, 2, time * 6.5 + 1, Math.cos(time * 0.7 - 0.42) > 0 ? 1 : -1, 1);
    }
    g.globalCompositeOperation = "source-over";
    drawBat(ox, oy, finished ? 1.3 : 1.6, time * 9, face, 1);
    if (window.__cover) return;
    const saved = load("chapter", 0);
    const p = 0.55 + Math.sin(time * 2.2) * 0.25;
    if (saved > 0) {
      small("C   continue from " + LEVELS[saved].name.toUpperCase(), VW / 2, 450, p);
      small("SPACE   start over", VW / 2, 474, 0.45);
    } else small("PRESS SPACE OR CLICK", VW / 2, 458, p);
    small("ARROWS / WASD  fly       HOLD SPACE  call       ESC  pause", VW / 2, 516, 0.32);
  }

  function drawStory() {
    const s = story;
    const total = s.lines.length;
    const top = VH / 2 - (total - 1) * 19 - (s.heading ? 20 : 0);
    if (s.heading) small(s.heading.toUpperCase(), VW / 2, top - 46, clamp(stateT * 1.5, 0, 0.8));
    s.lines.forEach((line, i) => {
      const a = clamp((stateT - 0.4 - i * 1.25) / 0.9, 0, 1);
      text(line, VW / 2, top + i * 38 + (1 - ease(a)) * 6, 24, a);
    });
    if (stateT > total * 1.25 + 0.6) small("SPACE", VW / 2, VH - 70, 0.35 + Math.sin(time * 2.5) * 0.2);
    // a tiny bat in the corner of the dark, just so you're not alone
    drawBat(VW / 2, VH - 120, 1.2, time * 7, 1, clamp(stateT - 0.3, 0, 0.8));
  }

  function drawHUD() {
    if (banner < 6) small(lvl.name.toUpperCase(), 32, 34, clamp(banner, 0, 1) * clamp(6 - banner, 0, 1) * 0.8, "left");
    if (memText) {
      const a = clamp(memText.t / 1.2, 0, 1) * clamp((8 - memText.t) / 1.2, 0, 1);
      memText.lines.forEach((l, i) => text(l, VW / 2, VH - 88 + i * 31, 21, a * 0.95, { color: "rgb(255,226,190)" }));
      return;
    }
    if (onboard === 0) { text("Hold SPACE, then let go.", VW / 2, VH - 62, 20, clamp(levelTime - 0.8, 0, 1) * (0.75 + Math.sin(time * 2.4) * 0.15)); return; }
    if (onboard === 1) { text("Arrow keys or WASD to fly.", VW / 2, VH - 62, 20, clamp(onboardT * 1.5, 0, 1) * 0.9); return; }
    let best = null;
    for (const t of tips) if (t.a > 0.01 && (!best || t.a > best.a)) best = t;
    if (best) text(best.text, VW / 2, VH - 62, 20, best.a * 0.92);
  }

  function drawPause() {
    ctx.fillStyle = "rgba(4,5,8,0.72)"; ctx.fillRect(0, 0, VW, VH);
    text("paused", VW / 2, 170, 34, 0.9);
    const bar = v => "▮".repeat(Math.round(v * 10)) + "▯".repeat(10 - Math.round(v * 10));
    const items = ["resume", "music   " + bar(Sound.music), "sound   " + bar(Sound.sfx), "restart chapter", "quit to title"];
    items.forEach((it, i) => text((i === pauseSel ? "›  " : "") + it, VW / 2, 240 + i * 40, 21, i === pauseSel ? 1 : 0.45, { italic: i < 1 || i > 2 }));
    small("ARROWS  choose / adjust      SPACE  select      F  fullscreen", VW / 2, 470, 0.4);
  }

  function drawEnding() {
    const e = ending;
    const warm = clamp((e.t - 3) / 6, 0, 1);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = warm * 0.25;
    const gr = ctx.createRadialGradient(VW / 2, VH * 0.45, 10, VW / 2, VH * 0.45, VW * 0.6);
    gr.addColorStop(0, "rgba(255,200,140,1)"); gr.addColorStop(1, "rgba(255,200,140,0)");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, VW, VH);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    if (e.t > 3.5) {
      // her, waiting
      ctx.globalCompositeOperation = "lighter";
      glow(GLOW.bat, e.mom.x - cam.x, e.mom.y - cam.y, 110, warm * 0.35);
      ctx.globalCompositeOperation = "source-over";
      ctx.save(); ctx.translate(-cam.x, -cam.y);
      drawBat(e.mom.x, e.mom.y, 1.6, e.mom.flap, -1, warm);
      ctx.restore();
    }
    const keep = clamp((e.lift + 1.6 - e.t) / 1.2, 0, 1);
    const base = e.full ? VH - 140 : VH - 120;
    text("You call one more time.", VW / 2, base, 24, clamp((e.t - 4) / 1.2, 0, 1) * keep);
    text("This time, the echo comes back in her voice.", VW / 2, base + 38, 24, clamp((e.t - 7) / 1.2, 0, 1) * keep);
    if (e.full) text("One, two, three, four.", VW / 2, base + 76, 24, clamp((e.t - 10.4) / 1.4, 0, 1) * keep, { color: "rgb(255,226,190)" });
    const out = clamp((e.t - e.lift - 2.8) / 1.6, 0, 1);
    if (e.t > (e.full ? 12 : 9.5) && out === 0) small("SPACE", VW / 2, VH - 30, 0.25 + Math.sin(time * 2.5) * 0.12);
    if (out > 0) { ctx.fillStyle = `rgba(0,0,0,${out})`; ctx.fillRect(0, 0, VW, VH); }
  }

  function drawCredits() {
    const a = clamp(stateT / 1.5, 0, 1);
    text("Call Home", VW / 2, 52, 40, a);
    small("A GAME ABOUT BOUNCING BACK", VW / 2, 86, a * 0.65);

    // the way you found home: every wall you heard, and the path you flew, one panel per chapter
    const size = i => [Math.max(...LEVELS[i].map.map(r => r.length)), LEVELS[i].map.length];
    const LW = 380, gap = 9;
    const hs = [0, 1, 2].map(i => { const [w, h] = size(i); return LW * h / w; });
    const colH = hs[0] + hs[1] + hs[2] + gap * 2;
    const [w3, h3] = size(3), RW = colH * w3 / h3;
    const x0 = (VW - (LW + 20 + RW)) / 2, y0 = 108;
    const boxes = [[x0, y0, LW, hs[0]], [x0, y0 + hs[0] + gap, LW, hs[1]], [x0, y0 + hs[0] + hs[1] + gap * 2, LW, hs[2]], [x0 + LW + 20, y0, RW, colH]];
    boxes.forEach(([x, y, w, h], i) => {
      const ap = clamp((stateT - 0.6 - i * 0.5) / 1.2, 0, 1);
      const jg = journeys[i];
      if (jg) {
        ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = ap;
        ctx.drawImage(jg.canvas, x, y, w, h);
        ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
      }
      small(["I", "II", "III", "IV"][i], x + 4, y + 9, ap * 0.3, "left");
    });
    small("THE WAY YOU FOUND HOME", VW / 2, y0 + colH + 20, clamp((stateT - 2.4) / 1.2, 0, 1) * 0.5);

    const b = clamp((stateT - 2.8) / 1.5, 0, 1);
    text(CREDIT, VW / 2, 424, 20, b * 0.85);
    const m = Math.floor(stats.time / 60), s = Math.floor(stats.time % 60);
    const found = memFound.filter(Boolean).length;
    const mems = found === 4 ? "ALL FOUR MEMORIES" : `${found} OF 4 MEMORIES`;
    small(`${stats.calls} CALLS  ·  ${stats.bumps} BUMPS  ·  CAUGHT ${stats.deaths}  ·  ${m}:${String(s).padStart(2, "0")}  ·  ${mems}`, VW / 2, 455, b * 0.6);
    small("FOR HACK CLUB HARVEST 2026", VW / 2, 480, b * 0.45);
    text("thank you for playing.", VW / 2, 512, 19, clamp((stateT - 4) / 1.5, 0, 1) * 0.8);
  }

  let frame = 0;
  function render() {
    frame++;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.setTransform(scale * dpr, 0, 0, scale * dpr, offX, offY);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, VW, VH); ctx.clip();
    ctx.fillStyle = "#040507"; ctx.fillRect(0, 0, VW, VH);

    if (state === "title") drawTitle();
    else if (state === "story") drawStory();
    else if (state === "credits") drawCredits();
    else if (state === "sky") drawSky();
    else {
      // camera
      const tx = clamp(player.x - VW / 2 + player.vx * 0.35, 0, Math.max(0, WW - VW)) - (WW < VW ? (VW - WW) / 2 : 0);
      let ty = clamp(player.y - VH / 2 + player.vy * 0.35, 0, Math.max(0, WH - VH)) - (WH < VH ? (VH - WH) / 2 : 0);
      if (state === "ending") ty = exit.y - VH * 0.4;
      const k = 1 - Math.pow(0.006, lastDt);
      cam.x = lerp(cam.x, tx, k); cam.y = lerp(cam.y, ty, k);
      drawWorld();
      if (state === "play") {
        if (exit.call) edgeCue(exit.x, exit.y, GLOW.warm, "255,220,170", Math.max(0, 1 - (time - exit.call) / 1.8) * 0.9);
        for (const L of listeners) {
          if (L.state === "sleep" || Math.hypot(L.x - player.x, L.y - player.y) > 620) continue;
          edgeCue(L.x, L.y, GLOW.red, "255,110,90", Math.max(0, 1 - (time - L.clickAt) / 0.5) * 0.8);
        }
      }
      if (state === "play" || state === "pause") drawHUD();
      if (state === "dying") {
        ctx.fillStyle = `rgba(70,8,6,${flash * 0.45})`; ctx.fillRect(0, 0, VW, VH);
        ctx.fillStyle = `rgba(0,0,0,${clamp((stateT - 0.5) / 0.8, 0, 1)})`; ctx.fillRect(0, 0, VW, VH);
        text(deathMsg, VW / 2, VH / 2, 24, clamp((stateT - 0.6) / 0.4, 0, 1) * 0.9);
      }
      if (state === "ending") drawEnding();
      if (state === "pause") drawPause();
    }

    if (!document.hasFocus() && state !== "pause") {
      ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(0, VH - 92, VW, 60);
      text("Click the game to use your keyboard.", VW / 2, VH - 62, 20, 0.75 + Math.sin(time * 2.4) * 0.15);
    }

    // grain + vignette: the part that makes it feel like film instead of a screen
    ctx.globalAlpha = 0.045; ctx.globalCompositeOperation = "lighter";
    const gx = -((frame * 37) % 256), gy = -((frame * 71) % 256);
    for (let y = gy; y < VH; y += 256) for (let x = gx; x < VW; x += 256) ctx.drawImage(grain, x, y);
    ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    ctx.drawImage(vignette, 0, 0);
    ctx.restore();
  }

  // ---------- go ----------
  const vol = load("vol", null);
  if (vol) { Sound.setMusic(vol[0]); Sound.setSfx(vol[1]); }
  let last = performance.now(), frozen = false;
  function loop(t) {
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (!frozen) { update(dt); render(); }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // hooks used for capturing screenshots
  window.__callhome = {
    jump(i) { Sound.init(); loadLevel(i); setState("play"); },
    call(s) { emit(player.x, player.y, lvl.voice * s, s, "voice"); },
    freeze(v) { frozen = v; },
    key(k, on) { if (on && !keys[k]) pressed[k] = true; keys[k] = on; },
    get state() { return state; }, get player() { return player; }, get listeners() { return listeners; },
    get memories() { return memories; }, get found() { return memFound; },
    set(x, y) { player.x = x; player.y = y; },
    setFound(a) { memFound = a; },
    advance(sec, draw = true) { for (let i = 0; i < sec * 60; i++) { update(1 / 60); if (draw) render(); } if (!draw) render(); },
    ending() { loadLevel(LEVELS.length - 1); player.x = exit.x; player.y = exit.y + 30; beginEnding(); },
    goSky() { beginSky(); },
    get skyState() { return sky; },
    story(i) { chapter = i; showStory(LEVELS[i].intro, () => {}, LEVELS[i].name); }
  };
})();
