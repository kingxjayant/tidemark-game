// TIDEMARK — deterministic sandcastle simulation.
// The exact same code runs in the browser (instant feedback) and on the Devvit
// server (which replays every submitted run to verify the score). No score is
// ever trusted from the client.

export const COLS = 44;
export const MAX_H = 60;
/** Sand slumps when a neighbour is more than REPOSE lower (angle of repose). */
export const REPOSE = 3;
export const POUR_RATE = 14;
export const BUILD_SECONDS = 45;
export const TICK_MS = 100;
export const TIDE_TICKS = 240;
const ERODE = 0.01;
const SHELTER_F = 1.3;
const SHELTER_DECAY = 0.78;

export type DayConfig = {
  date: string;
  day: number;
  budget: number;
  rocks: number[];
  tide: number[];
  tideMax: number;
  /** -1: the sea is on the left. +1: the sea is on the right. */
  dir: -1 | 1;
  par: number;
  twoStar: number;
  oneStar: number;
};

export type Pour = { c: number; a: number };
export type RunInput = { pours: Pour[]; callAt: number };

export type Score = {
  score: number;
  kept: number;
  peak: number;
  width: number;
  towers: number;
  battlements: number;
  poured: number;
  timeBonus: number;
  stars: number;
};

export type RunResult = Score & { timeline: number[] };

// --- deterministic rng ------------------------------------------------------
export function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LAUNCH = Date.UTC(2026, 10, 11);

export function todayUTC(now: number = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

export function dayNumber(date: string): number {
  const t = Date.parse(date + 'T00:00:00Z');
  return Math.max(1, Math.floor((t - LAUNCH) / 86400000) + 1);
}

// --- day generation ---------------------------------------------------------
/**
 * Monday is gentle, Sunday is brutal. Same calibration curve players already
 * understand from NYT-style daily games.
 */
export function buildDay(date: string): DayConfig {
  const rng = mulberry32(hashSeed('tidemark:' + date));
  const dow = new Date(date + 'T00:00:00Z').getUTCDay();
  const ramp = [6, 0, 1, 2, 3, 4, 5][dow] ?? 0;

  const budget = Math.round(430 + ramp * 16);
  const tideMax = 16.5 + ramp * 1.45;
  const dir: -1 | 1 = rng() < 0.5 ? -1 : 1;

  // Two or three rock outcrops: obstacles that also shelter the lee behind them.
  const rocks = new Array<number>(COLS).fill(0);
  const rockCount = 2 + (rng() < 0.5 ? 1 : 0);
  for (let r = 0; r < rockCount; r++) {
    const centre = 6 + Math.floor(rng() * (COLS - 12));
    const width = rng() < 0.6 ? 1 : 2;
    const height = 5 + Math.floor(rng() * (4 + ramp / 2));
    for (let i = centre - width; i <= centre + width; i++) {
      if (i > 1 && i < COLS - 2) rocks[i] = Math.max(rocks[i]!, height);
    }
  }

  const tide = tideCurve(tideMax);

  const cfg: DayConfig = {
    date,
    day: dayNumber(date),
    budget,
    rocks,
    tide,
    tideMax,
    dir,
    par: 0,
    twoStar: 0,
    oneStar: 0,
  };
  const ace = calibrate(cfg);
  // Par is calibrated against a strong reference build, not a naive one.
  // 3 stars should feel earned; 1 star should always be reachable by anyone.
  cfg.par = Math.max(60, Math.round(ace * 0.96));
  cfg.twoStar = Math.round(cfg.par * 0.62);
  cfg.oneStar = Math.round(cfg.par * 0.32);
  return cfg;
}

/** The one true tide curve. Client and server both call this. */
export function tideCurve(tideMax: number): number[] {
  const tide: number[] = [];
  for (let t = 0; t <= TIDE_TICKS; t++) {
    const p = t / TIDE_TICKS;
    const surge = Math.sin(Math.PI * Math.pow(p, 0.9));
    const chop = p > 0.03 && p < 0.97 ? 0.35 * Math.sin(t * 0.8) : 0;
    tide.push(Math.max(0, tideMax * surge + chop));
  }
  return tide;
}

// --- physics ----------------------------------------------------------------
export function relax(sand: number[], rocks: number[], maxPasses = 400): void {
  for (let pass = 0; pass < maxPasses; pass++) {
    let moved = false;
    for (let i = 0; i < COLS; i++) {
      const si = sand[i]!;
      if (si <= 0) continue;
      const hi = rocks[i]! + si;
      const order = pass % 2 === 0 ? [-1, 1] : [1, -1];
      for (const d of order) {
        const j = i + d;
        if (j < 0 || j >= COLS) continue;
        const diff = hi - (rocks[j]! + sand[j]!);
        if (diff > REPOSE) {
          const movable = Math.min(sand[i]!, Math.ceil((diff - REPOSE) / 2));
          if (movable > 0) {
            sand[i]! -= movable;
            sand[j]! += movable;
            moved = true;
          }
        }
      }
    }
    if (!moved) break;
  }
  for (let i = 0; i < COLS; i++) {
    const cap = Math.max(0, MAX_H - rocks[i]!);
    if (sand[i]! > cap) sand[i] = cap;
  }
}

export function emptySand(): number[] {
  return new Array<number>(COLS).fill(0);
}

export function applyPour(
  sand: number[],
  rocks: number[],
  c: number,
  amount: number
): number {
  if (c < 0 || c >= COLS || amount <= 0) return 0;
  sand[c]! += amount;
  relax(sand, rocks);
  return amount;
}

export function buildSand(
  cfg: DayConfig,
  pours: Pour[]
): { sand: number[]; poured: number } {
  const sand = emptySand();
  let poured = 0;
  for (const p of pours) {
    poured += applyPour(sand, cfg.rocks, p.c | 0, Math.max(0, p.a | 0));
  }
  return { sand, poured };
}

export function peakOf(sand: number[], rocks: number[]): number {
  let peak = 0;
  for (let i = 0; i < COLS; i++) peak = Math.max(peak, rocks[i]! + sand[i]!);
  return peak;
}

/**
 * Rocks cast a "shadow" down-tide: the sea is calmer behind them, so a castle
 * tucked in the lee survives a tide that would flatten the same castle in the
 * open. This is what makes every daily beach a real puzzle.
 */
export function shelterField(cfg: DayConfig): number[] {
  const s = new Array<number>(COLS).fill(0);
  for (let i = 0; i < COLS; i++) {
    const rock = cfg.rocks[i]!;
    if (rock <= 0) continue;
    for (let k = 1; k < COLS; k++) {
      const j = i + cfg.dir * k;
      if (j < 0 || j >= COLS) break;
      s[j] = Math.max(s[j]!, rock * SHELTER_F * Math.pow(SHELTER_DECAY, k - 1));
    }
  }
  return s;
}

export function localWater(cfg: DayConfig, shelter: number[], col: number, tick: number): number {
  return Math.max(0, cfg.tide[tick]! - shelter[col]!);
}

export function runTide(
  cfg: DayConfig,
  startSand: number[]
): { kept: number; peak: number; sand: number[]; timeline: number[] } {
  const sand = startSand.slice();
  const rocks = cfg.rocks;
  const shelter = shelterField(cfg);
  const peak = peakOf(sand, rocks);
  for (let t = 0; t <= TIDE_TICKS; t++) {
    const wl = cfg.tide[t]!;
    if (wl > 0.05) {
      for (let i = 0; i < COLS; i++) {
        if (sand[i]! <= 0) continue;
        const local = wl - shelter[i]!;
        if (local <= 0.05) continue;
        const h = rocks[i]! + sand[i]!;
        const depth = local - h;
        if (depth > 0) {
          sand[i] = Math.max(0, sand[i]! - ERODE * depth * (1 + depth * 0.02));
        } else if (depth > -1.5) {
          sand[i] = Math.max(0, sand[i]! - ERODE * 0.4);
        }
      }
      if (t % 3 === 0) relax(sand, rocks, 40);
    }
  }
  relax(sand, rocks, 80);
  let kept = 0;
  for (let i = 0; i < COLS; i++) kept += sand[i]!;
  return { kept: Math.round(kept), peak, sand, timeline: cfg.tide.slice() };
}

export function shapeMetrics(sand: number[]): {
  width: number;
  towers: number;
  battlements: number;
} {
  let width = 0;
  for (let i = 0; i < COLS; i++) if (sand[i]! >= 2) width++;
  let towers = 0;
  for (let i = 1; i < COLS - 1; i++) {
    const h = sand[i]!;
    if (h >= 4 && h >= sand[i - 1]! && h >= sand[i + 1]!) towers++;
  }
  let battlements = 0;
  for (let i = 2; i < COLS - 2; i++) {
    if (sand[i]! >= 3 && sand[i - 1]! < sand[i]! - 1 && sand[i + 1]! < sand[i]! - 1) {
      battlements++;
    }
  }
  return { width, towers, battlements };
}

export function starsFor(cfg: DayConfig, score: number): number {
  if (score >= cfg.par) return 3;
  if (score >= cfg.twoStar) return 2;
  if (score >= cfg.oneStar) return 1;
  return 0;
}

export function scoreRun(cfg: DayConfig, input: RunInput): RunResult {
  const { sand, poured } = buildSand(cfg, input.pours);
  const { kept, peak, sand: after, timeline } = runTide(cfg, sand);
  const shape = shapeMetrics(after);
  const callAt = Math.min(BUILD_SECONDS, Math.max(0, input.callAt));
  const timeBonus = Math.max(0, Math.ceil(BUILD_SECONDS - callAt)) * 2;
  const score =
    kept + 3 * peak + 2 * shape.width + 15 * shape.towers + 20 * shape.battlements + timeBonus;
  return {
    score,
    kept,
    peak,
    width: shape.width,
    towers: shape.towers,
    battlements: shape.battlements,
    poured,
    timeBonus,
    stars: starsFor(cfg, score),
    timeline,
  };
}

export function validateInput(
  cfg: DayConfig,
  input: RunInput
): { ok: true } | { ok: false; reason: string } {
  if (!input || !Array.isArray(input.pours)) return { ok: false, reason: 'Malformed run' };
  if (input.pours.length > 4000) return { ok: false, reason: 'Too many pours' };
  let total = 0;
  for (const p of input.pours) {
    if (!Number.isInteger(p.c) || p.c < 0 || p.c >= COLS) return { ok: false, reason: 'Bad column' };
    if (!Number.isInteger(p.a) || p.a <= 0 || p.a > 2000) return { ok: false, reason: 'Bad pour' };
    total += p.a;
  }
  if (total > cfg.budget) return { ok: false, reason: 'Over budget' };
  const callAt = input.callAt;
  if (typeof callAt !== 'number' || !isFinite(callAt) || callAt < 0) {
    return { ok: false, reason: 'Bad tide call' };
  }
  if (callAt > BUILD_SECONDS + 0.5) return { ok: false, reason: 'Tide called late' };
  const allowed = POUR_RATE * Math.min(callAt, BUILD_SECONDS) + 0.5;
  if (total > allowed) return { ok: false, reason: 'Poured too fast' };
  return { ok: true };
}

/**
 * Coarse tide used only while searching for par. It runs 4x fewer ticks and
 * skips re-relaxation, which is plenty to rank candidate castles against each
 * other; the winner is always re-scored with the exact simulation.
 */
function coarseScore(cfg: DayConfig, pours: Pour[]): number {
  const { sand, poured } = buildSand(cfg, pours);
  if (poured === 0) return 0;
  const rocks = cfg.rocks;
  const shelter = shelterField(cfg);
  const peak = peakOf(sand, rocks);
  for (let t = 0; t <= TIDE_TICKS; t += 4) {
    const wl = cfg.tide[t]!;
    if (wl <= 0.05) continue;
    for (let i = 0; i < COLS; i++) {
      if (sand[i]! <= 0) continue;
      const local = wl - shelter[i]!;
      if (local <= 0.05) continue;
      const h = rocks[i]! + sand[i]!;
      const depth = local - h;
      if (depth > 0) sand[i] = Math.max(0, sand[i]! - ERODE * 4 * depth * (1 + depth * 0.02));
      else if (depth > -1.5) sand[i] = Math.max(0, sand[i]! - ERODE * 1.6);
    }
  }
  relax(sand, rocks, 40);
  let kept = 0;
  for (let i = 0; i < COLS; i++) kept += sand[i]!;
  const shape = shapeMetrics(sand);
  return (
    Math.round(kept) + 3 * peak + 2 * shape.width + 15 * shape.towers + 20 * shape.battlements
  );
}

/**
 * Reference strategies; runs once per day (and is cached) to calibrate the
 * star thresholds. Two phases keep it cheap enough for a serverless handler.
 */
function calibrate(cfg: DayConfig): number {
  const B = cfg.budget;
  const candidates: Pour[][] = [];
  for (let c = 3; c < COLS - 3; c += 2) candidates.push([{ c, a: B }]);
  for (let c = 4; c < COLS - 6; c += 4) {
    candidates.push([
      { c, a: Math.floor(B * 0.55) },
      { c: c + 3, a: Math.ceil(B * 0.45) },
    ]);
  }
  for (let start = 4; start < COLS - 12; start += 2) {
    candidates.push(
      Array.from({ length: 7 }, (_, i) => ({ c: start + i * 2, a: Math.floor(B / 7) }))
    );
  }
  candidates.push(
    Array.from({ length: 12 }, (_, i) => ({
      c: 8 + i * 2,
      a: i % 2 === 0 ? Math.floor(B / 8) : Math.floor(B / 24),
    }))
  );

  // Phase 1: coarse rank.
  const ranked = candidates
    .map((pours) => ({ pours, coarse: coarseScore(cfg, pours) }))
    .sort((a, b) => b.coarse - a.coarse)
    .slice(0, 6);

  // Phase 2: exact scoring for the finalists + cheap local refinement.
  let best = 0;
  for (const { pours } of ranked) {
    let local = pours;
    let localScore = scoreRun(cfg, { pours: local, callAt: BUILD_SECONDS }).score;
    if (localScore > best) best = localScore;
    for (let iter = 0; iter < 2; iter++) {
      let improved = false;
      for (let k = 0; k < local.length; k++) {
        for (const delta of [-2, 2]) {
          const c = local[k]!.c + delta;
          if (c < 0 || c >= COLS) continue;
          const trial = local.map((p, i) => (i === k ? { c, a: p.a } : { ...p }));
          const sc = scoreRun(cfg, { pours: trial, callAt: BUILD_SECONDS }).score;
          if (sc > localScore) {
            localScore = sc;
            local = trial;
            improved = true;
          }
        }
      }
      if (!improved) break;
    }
    if (localScore > best) best = localScore;
  }
  return best;
}
