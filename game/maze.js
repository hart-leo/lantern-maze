'use strict';
/* Lantern Maze — original maze game.
   Core (maze generation + BFS shortest path) is environment-free so test.js
   can require() it under Node; the browser game boots only when a DOM exists. */

// ---------- deterministic RNG (mulberry32) ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Directions: 0=N, 1=E, 2=S, 3=W
const DIRS = [
  { dx: 0, dy: -1, opp: 2 },
  { dx: 1, dy: 0, opp: 3 },
  { dx: 0, dy: 1, opp: 0 },
  { dx: -1, dy: 0, opp: 1 },
];

// ---------- maze generation: iterative recursive backtracker ----------
// Returns { cols, rows, walls } where walls[y][x] = [N,E,S,W] booleans.
// A spanning tree over all cells, so every cell is reachable: always solvable.
function generateMaze(cols, rows, rng) {
  rng = rng || Math.random;
  const walls = [];
  const visited = [];
  for (let y = 0; y < rows; y++) {
    walls.push([]);
    visited.push([]);
    for (let x = 0; x < cols; x++) {
      walls[y].push([true, true, true, true]);
      visited[y].push(false);
    }
  }
  const stack = [{ x: 0, y: 0 }];
  visited[0][0] = true;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (let d = 0; d < 4; d++) {
      const nx = cur.x + DIRS[d].dx;
      const ny = cur.y + DIRS[d].dy;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && !visited[ny][nx]) {
        options.push(d);
      }
    }
    if (options.length === 0) { stack.pop(); continue; }
    const d = options[Math.floor(rng() * options.length)];
    const nx = cur.x + DIRS[d].dx;
    const ny = cur.y + DIRS[d].dy;
    walls[cur.y][cur.x][d] = false;
    walls[ny][nx][DIRS[d].opp] = false;
    visited[ny][nx] = true;
    stack.push({ x: nx, y: ny });
  }
  return { cols, rows, walls };
}

function canMove(maze, x, y, d) {
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return false;
  if (maze.walls[y][x][d]) return false;
  const nx = x + DIRS[d].dx;
  const ny = y + DIRS[d].dy;
  return nx >= 0 && ny >= 0 && nx < maze.cols && ny < maze.rows;
}

// ---------- BFS shortest path; returns array of {x,y} incl. both ends, or null ----------
function shortestPath(maze, sx, sy, gx, gy) {
  const key = (x, y) => y * maze.cols + x;
  const prev = new Map();
  const seen = new Set([key(sx, sy)]);
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur.x === gx && cur.y === gy) {
      const path = [cur];
      let k = key(cur.x, cur.y);
      while (prev.has(k)) {
        const p = prev.get(k);
        path.push(p);
        k = key(p.x, p.y);
      }
      return path.reverse();
    }
    for (let d = 0; d < 4; d++) {
      if (!canMove(maze, cur.x, cur.y, d)) continue;
      const nx = cur.x + DIRS[d].dx;
      const ny = cur.y + DIRS[d].dy;
      if (seen.has(key(nx, ny))) continue;
      seen.add(key(nx, ny));
      prev.set(key(nx, ny), cur);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { mulberry32, DIRS, generateMaze, canMove, shortestPath };
}

// ================= browser game =================
if (typeof document !== 'undefined') {
  const LEVELS = [
    { cols: 15, rows: 11, name: '第一关 · 村口小径' },
    { cols: 21, rows: 15, name: '第二关 · 雾林深处' },
    { cols: 31, rows: 21, name: '第三关 · 无月古城' },
  ];
  const LIGHT_R = 2.6; // lantern radius, in cells
  const $ = (id) => document.getElementById(id);
  const canvas = $('board');
  const ctx = canvas.getContext('2d');

  const S = {
    level: 0, maze: null, px: 0, py: 0, explored: new Set(),
    steps: 0, hints: 0, penalty: 0, par: 0,
    startedAt: 0, bankedMs: 0, paused: false, over: false,
    score: 0, breakdown: [], hintCell: null, hintUntil: 0, trail: [],
    bumpAt: 0, sound: true, overlayMode: null,
  };

  // ----- best score (localStorage, failure-tolerant) -----
  function loadBest() {
    try {
      const v = Number(localStorage.getItem('lantern-maze-best'));
      return Number.isFinite(v) && v > 0 ? v : null;
    } catch (e) { return null; }
  }
  function saveBest(v) {
    try { localStorage.setItem('lantern-maze-best', String(v)); } catch (e) { /* private mode */ }
  }

  // ----- WebAudio blips, created lazily on first user gesture -----
  let audio = null;
  function beep(freq, dur, type, gain, delay) {
    if (!S.sound) return;
    try {
      if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const t0 = audio.currentTime + (delay || 0);
      const osc = audio.createOscillator();
      const g = audio.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(gain || 0.06, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(audio.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch (e) { /* no audio device */ }
  }
  const sfx = {
    step: () => beep(340 + Math.random() * 60, 0.07, 'triangle', 0.035),
    bump: () => beep(110, 0.12, 'square', 0.045),
    hint: () => { beep(880, 0.12, 'sine', 0.06); beep(1318, 0.18, 'sine', 0.05, 0.09); },
    win: () => [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.22, 'triangle', 0.07, i * 0.11)),
    pause: () => beep(440, 0.1, 'sine', 0.04),
  };

  // ----- level / campaign flow -----
  function goal() { return { x: S.maze.cols - 1, y: S.maze.rows - 1 }; }

  function startLevel(idx, keepMaze) {
    S.level = idx;
    const L = LEVELS[idx];
    if (!keepMaze || !S.maze || S.maze.cols !== L.cols) {
      S.maze = generateMaze(L.cols, L.rows, Math.random);
    }
    S.px = 0; S.py = 0;
    S.explored = new Set();
    S.steps = 0; S.hints = 0; S.penalty = 0;
    S.bankedMs = 0; S.startedAt = performance.now();
    S.paused = false; S.over = false; S.hintCell = null; S.trail = [{ x: 0, y: 0 }];
    const g = goal();
    const path = shortestPath(S.maze, 0, 0, g.x, g.y);
    S.par = path ? path.length - 1 : 0;
    reveal();
    hideOverlay();
    updateHud();
  }

  function newCampaign() {
    S.score = 0;
    S.breakdown = [];
    startLevel(0, false);
  }

  function elapsedSec() {
    const live = (S.paused || S.over) ? 0 : performance.now() - S.startedAt;
    return (S.bankedMs + live) / 1000 + S.penalty;
  }

  function reveal() {
    const r = Math.ceil(LIGHT_R);
    for (let y = S.py - r; y <= S.py + r; y++) {
      for (let x = S.px - r; x <= S.px + r; x++) {
        if (x < 0 || y < 0 || x >= S.maze.cols || y >= S.maze.rows) continue;
        if (Math.hypot(x - S.px, y - S.py) <= LIGHT_R) S.explored.add(y * S.maze.cols + x);
      }
    }
  }

  function tryMove(d) {
    if (S.paused || S.over) return;
    if (!canMove(S.maze, S.px, S.py, d)) {
      S.bumpAt = performance.now();
      sfx.bump();
      return;
    }
    S.px += DIRS[d].dx;
    S.py += DIRS[d].dy;
    S.steps++;
    S.trail.push({ x: S.px, y: S.py });
    if (S.hintCell && S.px === S.hintCell.x && S.py === S.hintCell.y) S.hintCell = null;
    reveal();
    sfx.step();
    const g = goal();
    if (S.px === g.x && S.py === g.y) finishLevel();
    updateHud();
  }

  function levelScore() {
    const L = LEVELS[S.level];
    const base = L.cols * L.rows * 10;
    const timeCost = Math.floor(elapsedSec()) * 5;
    const extraSteps = Math.max(0, S.steps - S.par) * 15;
    const hintCost = S.hints * 100;
    return Math.max(100, base - timeCost - extraSteps - hintCost);
  }

  function finishLevel() {
    S.over = true;
    S.bankedMs += performance.now() - S.startedAt;
    const sc = levelScore();
    S.score += sc;
    S.breakdown.push({
      name: LEVELS[S.level].name, score: sc, steps: S.steps, par: S.par,
      time: elapsedSec(), hints: S.hints,
      explore: Math.round(100 * S.explored.size / (S.maze.cols * S.maze.rows)),
    });
    sfx.win();
    const eff = S.steps ? Math.min(100, Math.round(100 * S.par / S.steps)) : 100;
    if (S.level < LEVELS.length - 1) {
      showOverlay('level', LEVELS[S.level].name + ' 通关！',
        '本关得分 ' + sc + '（累计 ' + S.score + '）\n' +
        '步数 ' + S.steps + ' / Par ' + S.par + '，效率 ' + eff + '%\n' +
        '用时 ' + elapsedSec().toFixed(1) + ' 秒（含罚时 ' + S.penalty + ' 秒），提示 ' + S.hints + ' 次',
        '进入下一关');
    } else {
      const best = loadBest();
      const isRecord = best === null || S.score > best;
      if (isRecord) saveBest(S.score);
      const lines = S.breakdown.map((b) =>
        b.name + '：' + b.score + ' 分 · ' + b.steps + '/' + b.par + ' 步 · ' +
        b.time.toFixed(1) + 's · 探索 ' + b.explore + '% · 提示 ' + b.hints).join('\n');
      showOverlay('campaign', '三关全通 · 灯笼不灭！',
        lines + '\n累计总分 ' + S.score + (isRecord ? '（新纪录！）' : '（最佳 ' + best + '）'),
        '再来一局');
    }
    updateHud();
  }

  function useHint() {
    if (S.paused || S.over) return;
    const g = goal();
    const path = shortestPath(S.maze, S.px, S.py, g.x, g.y);
    if (!path || path.length < 2) return;
    S.hintCell = path[1];
    S.hintUntil = performance.now() + 3000;
    S.hints++;
    S.penalty += 5;
    sfx.hint();
    updateHud();
  }

  function togglePause(force) {
    if (S.over) return;
    const next = force !== undefined ? force : !S.paused;
    if (next === S.paused) return;
    if (next) {
      S.bankedMs += performance.now() - S.startedAt;
      S.paused = true;
      showOverlay('pause', '已暂停', LEVELS[S.level].name + ' · 已用时 ' + elapsedSec().toFixed(1) + ' 秒', '继续 (P)');
    } else {
      S.startedAt = performance.now();
      S.paused = false;
      hideOverlay();
    }
    sfx.pause();
    updateHud();
  }

  // ----- overlay -----
  function showOverlay(mode, title, text, btn) {
    S.overlayMode = mode;
    $('ov-title').textContent = title;
    $('ov-text').textContent = text;
    $('ov-btn').textContent = btn;
    $('overlay').style.display = 'flex';
  }
  function hideOverlay() {
    S.overlayMode = null;
    $('overlay').style.display = 'none';
  }
  $('ov-btn').addEventListener('click', () => {
    if (S.overlayMode === 'pause') togglePause(false);
    else if (S.overlayMode === 'level') startLevel(S.level + 1, false);
    else if (S.overlayMode === 'campaign') newCampaign();
  });

  // ----- HUD -----
  function updateHud() {
    const total = S.maze.cols * S.maze.rows;
    $('h-level').textContent = (S.level + 1) + ' / 3 · ' + LEVELS[S.level].cols + '×' + LEVELS[S.level].rows;
    $('h-time').textContent = elapsedSec().toFixed(1) + 's' + (S.penalty ? ' (+' + S.penalty + ' 罚)' : '');
    $('h-steps').textContent = S.steps;
    $('h-par').textContent = S.par;
    $('h-eff').textContent = (S.steps ? Math.min(100, Math.round(100 * S.par / S.steps)) : 100) + '%';
    $('h-explore').textContent = Math.round(100 * S.explored.size / total) + '%';
    $('h-hints').textContent = S.hints;
    $('h-score').textContent = S.score;
    const best = loadBest();
    $('h-best').textContent = best === null ? '–' : best;
    $('btn-pause').textContent = S.paused ? '继续 (P)' : '暂停 (P)';
  }

  // ----- rendering -----
  function geometry() {
    const cell = Math.floor(Math.min(canvas.width / S.maze.cols, canvas.height / S.maze.rows));
    return {
      cell,
      ox: Math.floor((canvas.width - cell * S.maze.cols) / 2),
      oy: Math.floor((canvas.height - cell * S.maze.rows) / 2),
    };
  }

  function draw(now) {
    const { cell, ox, oy } = geometry();
    const { cols, rows, walls } = S.maze;
    ctx.fillStyle = '#070a18';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // floors: explored map fills in as you walk; unexplored stays in the dark
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const seen = S.explored.has(y * cols + x);
        const dist = Math.hypot(x - S.px, y - S.py);
        if (seen) {
          const warm = Math.max(0, 1 - dist / (LIGHT_R + 1.5));
          ctx.fillStyle = 'rgb(' + Math.round(38 + warm * 92) + ',' +
            Math.round(40 + warm * 62) + ',' + Math.round(66 - warm * 22) + ')';
        } else {
          ctx.fillStyle = '#0b0f22';
        }
        ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
      }
    }

    // start marker
    ctx.fillStyle = 'rgba(150,180,255,.75)';
    ctx.beginPath();
    ctx.arc(ox + cell / 2, oy + cell / 2, Math.max(3, cell * 0.12), 0, Math.PI * 2);
    ctx.fill();

    // EXIT: always lit, even through unexplored fog
    const g = goal();
    const pulse = 0.72 + 0.28 * Math.sin(now / 320);
    const ex = ox + g.x * cell, ey = oy + g.y * cell;
    const glow = ctx.createRadialGradient(ex + cell / 2, ey + cell / 2, 2, ex + cell / 2, ey + cell / 2, cell * 1.6);
    glow.addColorStop(0, 'rgba(90,255,170,' + (0.55 * pulse) + ')');
    glow.addColorStop(1, 'rgba(90,255,170,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(ex - cell, ey - cell, cell * 3, cell * 3);
    ctx.fillStyle = '#123f2a';
    ctx.fillRect(ex + 2, ey + 2, cell - 4, cell - 4);
    ctx.strokeStyle = 'rgba(110,255,180,' + pulse + ')';
    ctx.lineWidth = 2;
    ctx.strokeRect(ex + 2, ey + 2, cell - 4, cell - 4);
    ctx.fillStyle = '#a9ffd2';
    ctx.font = 'bold ' + Math.max(9, Math.floor(cell * 0.34)) + 'px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', ex + cell / 2, ey + cell / 2);

    // hint arrow on the next cell of the shortest path
    if (S.hintCell && now < S.hintUntil) {
      const hx = ox + S.hintCell.x * cell, hy = oy + S.hintCell.y * cell;
      ctx.fillStyle = 'rgba(255,214,90,' + (0.35 + 0.3 * Math.sin(now / 130)) + ')';
      ctx.fillRect(hx + 2, hy + 2, cell - 4, cell - 4);
      ctx.fillStyle = '#fff3c4';
      ctx.font = 'bold ' + Math.max(12, Math.floor(cell * 0.55)) + 'px sans-serif';
      const arrow = S.hintCell.x > S.px ? '→' : S.hintCell.x < S.px ? '←'
        : S.hintCell.y > S.py ? '↓' : '↑';
      ctx.fillText(arrow, hx + cell / 2, hy + cell / 2);
    }

    // footprints: the walked trail, older steps fainter
    for (let i = 0; i < S.trail.length; i++) {
      const t = S.trail[i];
      const age = S.trail.length - i;
      ctx.fillStyle = 'rgba(255,220,150,' + Math.max(0.08, 0.5 - age * 0.02) + ')';
      ctx.beginPath();
      ctx.arc(ox + (t.x + 0.5) * cell, oy + (t.y + 0.5) * cell,
        Math.max(2, cell * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }

    // walls of explored cells (plus the outer border)
    ctx.strokeStyle = '#c8d2f2';
    ctx.lineWidth = Math.max(2, cell * 0.09);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (!S.explored.has(y * cols + x)) continue;
        const px = ox + x * cell, py = oy + y * cell, w = walls[y][x];
        if (w[0]) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
        if (w[1]) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
        if (w[2]) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
        if (w[3]) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      }
    }
    ctx.stroke();
    ctx.strokeStyle = '#5a68a0';
    ctx.lineWidth = 3;
    ctx.strokeRect(ox, oy, cols * cell, rows * cell);

    // lantern light: warm radial halo with a gentle flicker
    const cx = ox + (S.px + 0.5) * cell, cy = oy + (S.py + 0.5) * cell;
    const flicker = 1 + 0.045 * Math.sin(now / 90) + 0.03 * Math.sin(now / 37);
    const halo = ctx.createRadialGradient(cx, cy, cell * 0.2, cx, cy, cell * LIGHT_R * flicker);
    halo.addColorStop(0, 'rgba(255,196,86,.42)');
    halo.addColorStop(0.55, 'rgba(255,160,60,.16)');
    halo.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - cell * LIGHT_R, cy - cell * LIGHT_R, cell * LIGHT_R * 2, cell * LIGHT_R * 2);

    // the traveller: hooded figure with a swinging lantern
    const bump = now - S.bumpAt < 140 ? Math.sin((now - S.bumpAt) / 140 * Math.PI) * 2 : 0;
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath();
    ctx.arc(cx, cy - cell * 0.14, cell * 0.17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a3b2e';
    ctx.beginPath();
    ctx.moveTo(cx - cell * 0.24, cy + cell * 0.34);
    ctx.quadraticCurveTo(cx, cy - cell * 0.30, cx + cell * 0.24, cy + cell * 0.34);
    ctx.closePath();
    ctx.fill();
    const lx = cx + cell * 0.34, ly = cy + cell * 0.10 + bump;
    ctx.strokeStyle = '#3a2c14';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx + cell * 0.16, cy + cell * 0.05); ctx.lineTo(lx, ly - cell * 0.16); ctx.stroke();
    ctx.fillStyle = '#ffca55';
    ctx.fillRect(lx - cell * 0.11, ly - cell * 0.16, cell * 0.22, cell * 0.30);
    ctx.strokeStyle = '#8a5a12';
    ctx.strokeRect(lx - cell * 0.11, ly - cell * 0.16, cell * 0.22, cell * 0.30);
  }

  function frame(now) {
    draw(now);
    if (!S.paused && !S.over) updateHud();
    requestAnimationFrame(frame);
  }

  // ----- input: keyboard + mouse on adjacent cells -----
  const KEYMAP = {
    ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1,
    ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3,
  };
  document.addEventListener('keydown', (e) => {
    if (e.code in KEYMAP) { e.preventDefault(); tryMove(KEYMAP[e.code]); }
    else if (e.code === 'KeyP') togglePause();
    else if (e.code === 'KeyH') useHint();
    else if (e.code === 'KeyR' && !S.over) startLevel(S.level, true);
    else if (e.code === 'Enter' && S.overlayMode) $('ov-btn').click();
  });

  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const { cell, ox, oy } = geometry();
    const mx = (e.clientX - rect.left) * canvas.width / rect.width;
    const my = (e.clientY - rect.top) * canvas.height / rect.height;
    const gx = Math.floor((mx - ox) / cell);
    const gy = Math.floor((my - oy) / cell);
    const dx = gx - S.px, dy = gy - S.py;
    if (Math.abs(dx) + Math.abs(dy) !== 1) return;
    tryMove(dx === 1 ? 1 : dx === -1 ? 3 : dy === 1 ? 2 : 0);
  });

  $('btn-hint').addEventListener('click', useHint);
  $('btn-pause').addEventListener('click', () => togglePause());
  $('btn-restart').addEventListener('click', () => { if (!S.over) startLevel(S.level, true); });
  $('btn-new').addEventListener('click', newCampaign);
  $('btn-sound').addEventListener('click', (e) => {
    S.sound = !S.sound;
    e.target.textContent = S.sound ? '音效：开' : '音效：关';
    if (S.sound) sfx.hint();
  });

  newCampaign();
  requestAnimationFrame(frame);
}
