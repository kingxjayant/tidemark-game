// Browser-side rendering + feel. The physics come from the shared sim so what
// you see is exactly what the server will verify.
import {
  COLS, MAX_H, POUR_RATE, BUILD_SECONDS, TICK_MS, TIDE_TICKS,
  applyPour, buildSand, emptySand, relax, scoreRun, shapeMetrics, shelterField, tideCurve,
  type DayConfig, type Pour, type Score,
} from '../shared/sim';

export type DayLite = Omit<DayConfig, 'tide' | 'par' | 'twoStar' | 'oneStar'> & {
  par: number;
  twoStar: number;
  oneStar: number;
};

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  hue: number;
  wet: boolean;
};

export type Ripple = { x: number; y: number; r: number; life: number };

export type Game = {
  cfg: DayConfig;
  sand: number[];
  pours: Pour[];
  poured: number;
  budget: number;
  timeLeft: number;
  phase: 'build' | 'tide' | 'done';
  tick: number;
  held: boolean;
  pointerCol: number;
  pourAccum: number;
  particles: Particle[];
  ripples: Ripple[];
  shake: number;
  flash: number;
  result: Score | null;
  shelter: number[];
};

export function makeGame(cfg: DayConfig): Game {
  return {
    cfg,
    sand: emptySand(),
    pours: [],
    poured: 0,
    budget: cfg.budget,
    timeLeft: BUILD_SECONDS,
    phase: 'build',
    tick: 0,
    held: false,
    pointerCol: -1,
    pourAccum: 0,
    particles: [],
    ripples: [],
    shake: 0,
    flash: 0,
    result: null,
    shelter: shelterField(cfg),
  };
}

/** Pour sand for `dt` seconds at the current pointer column. */
export function pourStep(g: Game, dt: number): void {
  if (g.phase !== 'build' || !g.held || g.pointerCol < 0) return;
  const remaining = g.budget - g.poured;
  if (remaining <= 0) return;
  g.pourAccum += POUR_RATE * dt;
  const amount = Math.min(remaining, Math.floor(g.pourAccum));
  if (amount < 1) return;
  g.pourAccum -= amount;
  const before = g.sand[g.pointerCol]!;
  applyPour(g.sand, g.cfg.rocks, g.pointerCol, amount);
  const after = g.sand[g.pointerCol]!;
  // record as a single pour event per column-run for compact, replayable input
  const last = g.pours[g.pours.length - 1];
  if (last && last.c === g.pointerCol) last.a += amount;
  else g.pours.push({ c: g.pointerCol, a: amount });
  g.poured += amount;
  g.shake = Math.min(3.2, g.shake + 0.35);
  spawnSand(g, g.pointerCol, Math.max(1, Math.round((after - before) * 0.4)));
}

export function callTide(g: Game): void {
  if (g.phase !== 'build') return;
  g.phase = 'tide';
  g.tick = 0;
  g.held = false;
  g.flash = 1;
}

/** Advance the incoming tide one tick. Returns true when the tide has turned. */
export function tideStep(g: Game): boolean {
  if (g.phase !== 'tide') return true;
  g.tick++;
  const wl = g.cfg.tide[g.tick] ?? 0;
  if (wl > 0.05) {
    for (let i = 0; i < COLS; i++) {
      if (g.sand[i]! <= 0) continue;
      const local = wl - g.shelter[i]!;
      if (local <= 0.05) continue;
      const h = g.cfg.rocks[i]! + g.sand[i]!;
      const depth = local - h;
      if (depth > 0) {
        const loss = 0.01 * depth * (1 + depth * 0.02);
        g.sand[i] = Math.max(0, g.sand[i]! - loss);
        if (Math.random() < Math.min(0.5, loss * 0.25)) spawnFoam(g, i, h);
      } else if (depth > -1.5) {
        g.sand[i] = Math.max(0, g.sand[i]! - 0.004);
      }
    }
    if (g.tick % 3 === 0) relax(g.sand, g.cfg.rocks, 40);
    if (g.tick % 6 === 0) {
      const x = g.cfg.dir === -1 ? 0 : COLS - 1;
      g.ripples.push({ x, y: wl, r: 1, life: 1 });
    }
  }
  if (g.tick >= TIDE_TICKS) {
    relax(g.sand, g.cfg.rocks, 80);
    g.phase = 'done';
    g.result = scoreRun(g.cfg, { pours: g.pours, callAt: BUILD_SECONDS - g.timeLeft });
    return true;
  }
  return false;
}

// --- juice ------------------------------------------------------------------
function spawnSand(g: Game, col: number, n: number): void {
  const h = g.cfg.rocks[col]! + g.sand[col]!;
  for (let i = 0; i < Math.min(n, 26); i++) {
    g.particles.push({
      x: col + (Math.random() - 0.5) * 0.9,
      y: h + Math.random() * 1.5,
      vx: (Math.random() - 0.5) * 3.2,
      vy: 1 + Math.random() * 3.4,
      life: 1,
      max: 0.5 + Math.random() * 0.5,
      size: 0.12 + Math.random() * 0.22,
      hue: 36 + Math.random() * 12,
      wet: false,
    });
  }
  if (g.particles.length > 700) g.particles.splice(0, g.particles.length - 700);
}

function spawnFoam(g: Game, col: number, h: number): void {
  for (let i = 0; i < 4; i++) {
    g.particles.push({
      x: col + (Math.random() - 0.5) * 1.4,
      y: h + Math.random(),
      vx: -g.cfg.dir * (0.5 + Math.random() * 2.4),
      vy: 1.5 + Math.random() * 3.2,
      life: 1,
      max: 0.6 + Math.random() * 0.7,
      size: 0.14 + Math.random() * 0.26,
      hue: 190 + Math.random() * 18,
      wet: true,
    });
  }
}

export function stepParticles(g: Game, dt: number): void {
  const next: Particle[] = [];
  for (const p of g.particles) {
    p.life -= dt / p.max;
    if (p.life <= 0) continue;
    p.vy -= 9.8 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const col = Math.floor(p.x);
    if (col >= 0 && col < COLS) {
      const floor = g.cfg.rocks[col]! + g.sand[col]!;
      if (p.y <= floor) {
        p.y = floor;
        p.vy = Math.abs(p.vy) * 0.28;
        p.vx *= 0.6;
        if (Math.abs(p.vy) < 0.5) p.life -= 0.25;
      }
    }
    if (p.y < -2) continue;
    next.push(p);
  }
  g.particles = next;
  for (const r of g.ripples) {
    r.r += dt * 7;
    r.life -= dt * 0.7;
  }
  g.ripples = g.ripples.filter((r) => r.life > 0);
  g.shake = Math.max(0, g.shake - dt * 6);
  g.flash = Math.max(0, g.flash - dt * 1.6);
}

export function starsForScore(cfg: DayLite, score: number): number {
  if (score >= cfg.par) return 3;
  if (score >= cfg.twoStar) return 2;
  if (score >= cfg.oneStar) return 1;
  return 0;
}

// --- rendering --------------------------------------------------------------
export type View = {
  scale: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
  groundY: number;
};

export function makeView(w: number, h: number): View {
  const scale = Math.min(w / (COLS + 4), h / 46);
  return {
    scale,
    ox: (w - COLS * scale) / 2,
    oy: 0,
    w,
    h,
    groundY: h - scale * 6,
  };
}

export function colFromX(v: View, x: number): number {
  const c = Math.floor((x - v.ox) / v.scale);
  return Math.max(0, Math.min(COLS - 1, c));
}

const SAND = ['#f7d794', '#f3c969', '#eec25f', '#f8e0a0'];
const ROCK = ['#7d8590', '#6b727c', '#8b939d'];

export function draw(
  ctx: CanvasRenderingContext2D,
  v: View,
  g: Game,
  t: number
): void {
  const { scale: s, ox, groundY } = v;
  ctx.clearRect(0, 0, v.w, v.h);

  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, v.h);
  sky.addColorStop(0, '#9ad6e8');
  sky.addColorStop(0.62, '#d8eef0');
  sky.addColorStop(1, '#fdf3d8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, v.w, v.h);

  // sun
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = '#fff6d8';
  ctx.beginPath();
  ctx.arc(v.w * 0.82, v.h * 0.16, s * 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  if (g.shake > 0.05) {
    ctx.translate((Math.random() - 0.5) * g.shake, (Math.random() - 0.5) * g.shake);
  }

  // distant sea band on the windward horizon
  const seaX = g.cfg.dir === -1 ? 0 : v.w - s * 6;
  const seaGrad = ctx.createLinearGradient(0, groundY - s * 16, 0, v.h);
  seaGrad.addColorStop(0, '#3f9ec4');
  seaGrad.addColorStop(1, '#1c6f96');
  ctx.fillStyle = seaGrad;
  ctx.fillRect(seaX, groundY - s * 16, s * 6, v.h - (groundY - s * 16));
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let k = 0; k < 4; k++) {
    const yy = groundY - s * (4 + k * 3.4) + Math.sin(t * 1.6 + k) * s * 0.3;
    ctx.fillRect(seaX, yy, s * 6, s * 0.28);
  }

  // beach base
  ctx.fillStyle = '#f2d8a0';
  ctx.fillRect(0, groundY, v.w, v.h - groundY);
  ctx.fillStyle = '#e7c684';
  ctx.fillRect(0, groundY, v.w, s * 0.5);

  // shelter shimmer: shows the player where the lee is (readable strategy)
  if (g.phase === 'build') {
    ctx.save();
    for (let i = 0; i < COLS; i++) {
      if (g.shelter[i]! < 1) continue;
      ctx.globalAlpha = Math.min(0.2, g.shelter[i]! / 40);
      ctx.fillStyle = '#2f8fb8';
      ctx.fillRect(ox + i * s, groundY - g.shelter[i]! * s, s + 0.5, g.shelter[i]! * s);
    }
    ctx.restore();
  }

  // rocks + sand columns
  for (let i = 0; i < COLS; i++) {
    const x = ox + i * s;
    const rock = g.cfg.rocks[i]!;
    if (rock > 0) {
      ctx.fillStyle = ROCK[i % ROCK.length]!;
      ctx.fillRect(x, groundY - rock * s, s + 0.6, rock * s);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(x, groundY - rock * s, s + 0.6, s * 0.5);
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(x, groundY - s * 0.5, s + 0.6, s * 0.5);
    }
    const h = g.sand[i]!;
    if (h > 0.02) {
      const yTop = groundY - (rock + h) * s;
      const grad = ctx.createLinearGradient(0, yTop, 0, groundY - rock * s);
      grad.addColorStop(0, SAND[i % SAND.length]!);
      grad.addColorStop(1, '#e0ad52');
      ctx.fillStyle = grad;
      ctx.fillRect(x, yTop, s + 0.6, h * s);
      // crest highlight
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillRect(x, yTop, s + 0.6, Math.min(s * 0.35, h * s));
      // battlements read as little notches on tall columns
      if (h > 8) {
        ctx.fillStyle = 'rgba(120,72,20,0.16)';
        ctx.fillRect(x + s * 0.42, yTop, s * 0.16, s * 0.7);
      }
    }
  }

  // water
  if (g.phase !== 'build') {
    const wl = g.cfg.tide[g.tick] ?? 0;
    if (wl > 0.05) {
      ctx.save();
      for (let i = 0; i < COLS; i++) {
        const local = wl - g.shelter[i]!;
        if (local <= 0.02) continue;
        const x = ox + i * s;
        const yTop = groundY - local * s;
        const grad = ctx.createLinearGradient(0, yTop, 0, groundY);
        grad.addColorStop(0, 'rgba(74,176,214,0.78)');
        grad.addColorStop(1, 'rgba(20,96,142,0.9)');
        ctx.fillStyle = grad;
        ctx.fillRect(x, yTop, s + 0.6, groundY - yTop);
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        const wob = Math.sin(t * 5 + i * 0.7) * s * 0.12;
        ctx.fillRect(x, yTop + wob, s + 0.6, s * 0.22);
      }
      ctx.restore();
      // surge line across the whole beach
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      const dirX = g.cfg.dir === -1 ? 0 : ox + COLS * s - s * 2;
      ctx.fillRect(dirX, groundY - wl * s - s * 0.4, s * 2, s * 0.35);
    }
  }

  // ripples
  ctx.save();
  for (const r of g.ripples) {
    ctx.globalAlpha = Math.max(0, r.life) * 0.5;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(ox + r.x * s, groundY - r.y * s, r.r * s, r.r * s * 0.3, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // particles
  for (const p of g.particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, p.life)) * 0.95;
    ctx.fillStyle = p.wet ? `hsl(${p.hue} 70% 82%)` : `hsl(${p.hue} 78% 62%)`;
    const px = ox + p.x * s;
    const py = groundY - p.y * s;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(0.6, p.size * s), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // pointer ghost
  if (g.phase === 'build' && g.pointerCol >= 0) {
    const x = ox + g.pointerCol * s;
    const rock = g.cfg.rocks[g.pointerCol]!;
    const top = groundY - (rock + g.sand[g.pointerCol]!) * s;
    ctx.save();
    ctx.globalAlpha = g.held ? 0.9 : 0.45;
    ctx.strokeStyle = '#b56a12';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(x + 1, top - s * 3, s - 2, s * 3);
    ctx.restore();
    if (!g.held) {
      ctx.fillStyle = 'rgba(90,55,10,0.75)';
      ctx.font = `700 ${Math.max(11, s * 0.9)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText('HOLD TO POUR', x + s / 2, top - s * 3.6);
    }
  }

  ctx.restore();

  // tide-call flash
  if (g.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${g.flash * 0.55})`;
    ctx.fillRect(0, 0, v.w, v.h);
  }
}

export function makeResultCard(
  cfg: DayLite,
  r: Score,
  username: string,
  streak: number
): string {
  const bar = (n: number, max: number) => {
    const filled = Math.max(0, Math.min(10, Math.round((n / max) * 10)));
    return '🟨'.repeat(filled) + '⬜'.repeat(10 - filled);
  };
  const stars = '⭐'.repeat(r.stars) + '☆'.repeat(3 - r.stars);
  const tide = cfg.dir === -1 ? '🌊←' : '→🌊';
  return [
    `🏰 TIDEMARK #${cfg.day} ${stars}`,
    `${tide} survived with ${r.kept} sand`,
    bar(r.kept, cfg.budget),
    `peak ${r.peak} · towers ${r.towers} · battlements ${r.battlements}`,
    `score ${r.score} · ${streak > 0 ? `🔥 ${streak} day streak` : 'first tide'}`,
    '',
    `u/${username} — can your castle beat mine?`,
  ].join('\n');
}

export { TICK_MS, TIDE_TICKS, COLS, MAX_H, BUILD_SECONDS, POUR_RATE, buildSand, shapeMetrics, tideCurve };
