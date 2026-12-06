// Community beaches — the UGC engine. Players build a beach, everyone votes,
// and the winner becomes a future daily. This is the pattern behind Honk's
// 300k subscribers and BridgeDit's Best Daily Game win.

import {
  COLS,
  TIDE_TICKS,
  buildDay,
  scoreRun,
  tideCurve,
  type DayConfig,
  type Pour,
} from './sim.ts';

export type Obstacle = {
  c: number;
  w: number;
  h: number;
};

export type BeachBlueprint = {
  v: 1;
  name: string;
  author: string;
  obstacles: Obstacle[];
  tideMax: number;
  dir: -1 | 1;
  budget: number;
  /** Proves the beach is beatable: the creator's own verified solve. */
  proof: { pours: Pour[]; callAt: number; score: number; stars: number };
  created: number;
};

export const BEACH_LIMITS = {
  maxObstacles: 7,
  minWidth: 0,
  maxWidth: 3,
  minHeight: 3,
  maxHeight: 12,
  minTide: 10,
  maxTide: 28,
  minBudget: 350,
  maxBudget: 650,
  minName: 3,
  maxName: 28,
};

export function blankBlueprint(author: string): BeachBlueprint {
  return {
    v: 1,
    name: '',
    author,
    obstacles: [
      { c: 12, w: 1, h: 6 },
      { c: 31, w: 1, h: 8 },
    ],
    tideMax: 20,
    dir: -1,
    budget: 480,
    proof: { pours: [], callAt: 45, score: 0, stars: 0 },
    created: 0,
  };
}

/** Turn a community blueprint into the exact DayConfig the engine runs. */
export function configForBeach(beach: BeachBlueprint, dateKey: string): DayConfig {
  const rocks = new Array<number>(COLS).fill(0);
  for (const o of beach.obstacles) {
    for (let i = o.c - o.w; i <= o.c + o.w; i++) {
      if (i > 1 && i < COLS - 2) rocks[i] = Math.max(rocks[i]!, o.h);
    }
  }
  const cfg: DayConfig = {
    date: dateKey,
    day: 0,
    budget: beach.budget,
    rocks,
    tide: tideCurve(beach.tideMax),
    tideMax: beach.tideMax,
    dir: beach.dir,
    par: 0,
    twoStar: 0,
    oneStar: 0,
  };
  // A community beach is calibrated against its creator's own verified solve,
  // so "3 stars" always means "as good as the person who designed it".
  const callAt = Math.min(45, Math.max(0, beach.proof.callAt ?? 45));
  const proof = scoreRun(cfg, { pours: beach.proof.pours, callAt });
  const ace = Math.max(proof.score, beach.proof.score);
  cfg.par = Math.max(60, Math.round(ace * 0.98));
  cfg.twoStar = Math.round(cfg.par * 0.62);
  cfg.oneStar = Math.round(cfg.par * 0.32);
  return cfg;
}

export type Check = { ok: true } | { ok: false; reason: string };

/** Quality gate — rejects beaches that are impossible, trivial, or junk. */
export function checkBlueprint(beach: BeachBlueprint): Check {
  if (!beach || beach.v !== 1) return { ok: false, reason: 'Bad beach data' };
  const name = (beach.name ?? '').trim();
  if (name.length < BEACH_LIMITS.minName) return { ok: false, reason: 'Give your beach a name' };
  if (name.length > BEACH_LIMITS.maxName) return { ok: false, reason: 'Name is too long' };
  if (!/^[-a-z0-9 '&!]+$/i.test(name)) return { ok: false, reason: 'Letters, numbers and spaces only' };
  if (!Array.isArray(beach.obstacles) || beach.obstacles.length > BEACH_LIMITS.maxObstacles) {
    return { ok: false, reason: `At most ${BEACH_LIMITS.maxObstacles} rock clusters` };
  }
  for (const o of beach.obstacles) {
    if (!Number.isInteger(o.c) || o.c < 2 || o.c > COLS - 3) return { ok: false, reason: 'Rock off the beach' };
    if (!Number.isInteger(o.w) || o.w < BEACH_LIMITS.minWidth || o.w > BEACH_LIMITS.maxWidth) {
      return { ok: false, reason: 'Rock too wide' };
    }
    if (!Number.isInteger(o.h) || o.h < BEACH_LIMITS.minHeight || o.h > BEACH_LIMITS.maxHeight) {
      return { ok: false, reason: 'Rock too short or too tall' };
    }
  }
  if (beach.tideMax < BEACH_LIMITS.minTide || beach.tideMax > BEACH_LIMITS.maxTide) {
    return { ok: false, reason: 'Tide out of range' };
  }
  if (beach.budget < BEACH_LIMITS.minBudget || beach.budget > BEACH_LIMITS.maxBudget) {
    return { ok: false, reason: 'Sand budget out of range' };
  }
  if (beach.dir !== -1 && beach.dir !== 1) return { ok: false, reason: 'Bad tide direction' };

  // The creator must prove it is beatable with real sand.
  if (!beach.proof || !Array.isArray(beach.proof.pours) || beach.proof.pours.length === 0) {
    return { ok: false, reason: 'Play your own beach once before publishing it' };
  }
  const cfg = configForBeach(beach, 'community-check');
  const callAt = Math.min(45, Math.max(0, beach.proof.callAt ?? 45));
  const replayed = scoreRun(cfg, { pours: beach.proof.pours, callAt });
  let total = 0;
  for (const p of beach.proof.pours) {
    if (!Number.isInteger(p.c) || p.c < 0 || p.c >= COLS) return { ok: false, reason: 'Bad proof' };
    if (!Number.isInteger(p.a) || p.a <= 0 || p.a > 2000) return { ok: false, reason: 'Bad proof' };
    total += p.a;
  }
  if (total > beach.budget) return { ok: false, reason: 'Proof spends more sand than the budget' };
  if (replayed.stars < 2) {
    return { ok: false, reason: 'Beat your own beach with 2+ stars to prove it is fair' };
  }
  if (replayed.score !== beach.proof.score) {
    return { ok: false, reason: 'Proof score does not match the replay' };
  }
  return { ok: true };
}

export type BeachSummary = {
  id: string;
  name: string;
  author: string;
  votes: number;
  plays: number;
  tideMax: number;
  dir: -1 | 1;
  obstacles: Obstacle[];
  created: number;
  /** Whether the current user already voted. */
  voted?: boolean;
};

export function summarize(
  id: string,
  beach: BeachBlueprint,
  votes: number,
  plays: number,
  voted = false
): BeachSummary {
  return {
    id,
    name: beach.name,
    author: beach.author,
    votes,
    plays,
    tideMax: beach.tideMax,
    dir: beach.dir,
    obstacles: beach.obstacles,
    created: beach.created,
    voted,
  };
}

/** Which community beach (if any) is today's featured daily. */
export function pickFeatured(beaches: BeachSummary[], date: string): BeachSummary | null {
  if (beaches.length === 0) return null;
  // Weekends belong to the community; weekdays stay on the generated curve so
  // the difficulty ramp is never broken by an unbalanced player beach.
  const dow = new Date(date + 'T00:00:00Z').getUTCDay();
  if (dow !== 0 && dow !== 6) return null;
  const seed = [...date].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const sorted = beaches.slice().sort((a, b) => b.votes - a.votes || a.id.localeCompare(b.id));
  const pool = sorted.slice(0, 5);
  return pool[seed % pool.length] ?? null;
}

export { buildDay, TIDE_TICKS };
