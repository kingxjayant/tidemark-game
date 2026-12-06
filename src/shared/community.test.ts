import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BEACH_LIMITS,
  blankBlueprint,
  checkBlueprint,
  configForBeach,
  pickFeatured,
  summarize,
  type BeachBlueprint,
} from './community.ts';
import { COLS, buildDay, scoreRun } from './sim.ts';

/** Build a valid, beatable beach by solving it. */
function makeBeach(name: string, author: string): BeachBlueprint {
  const beach = blankBlueprint(author);
  beach.name = name;
  beach.obstacles = [
    { c: 11, w: 1, h: 8 },
    { c: 30, w: 2, h: 9 },
  ];
  beach.tideMax = 20;
  beach.budget = 520;
  const cfg = configForBeach(beach, 'test');
  let best = { pours: [] as { c: number; a: number }[], score: 0, stars: 0 };
  for (let c = 3; c < COLS - 3; c++) {
    const pours = [{ c, a: beach.budget }];
    const r = scoreRun(cfg, { pours, callAt: 45 });
    if (r.score > best.score) best = { pours, score: r.score, stars: r.stars };
  }
  beach.proof = { pours: best.pours, callAt: 45, score: best.score, stars: best.stars };
  return beach;
}

test('blank blueprint has sane defaults', () => {
  const b = blankBlueprint('alice');
  assert.equal(b.author, 'alice');
  assert.ok(b.obstacles.length >= 1);
  assert.ok(b.budget >= BEACH_LIMITS.minBudget);
});

test('a solved beach passes validation', () => {
  const b = makeBeach('Kraken Teeth', 'alice');
  const check = checkBlueprint(b);
  assert.equal(check.ok, true, check.ok ? '' : check.reason);
});

test('unnamed beach is rejected', () => {
  const b = makeBeach('', 'alice');
  assert.equal(checkBlueprint(b).ok, false);
});

test('weird characters in name are rejected', () => {
  const b = makeBeach('<script>alert(1)</script>', 'alice');
  assert.equal(checkBlueprint(b).ok, false);
});

test('too many rocks is rejected', () => {
  const b = makeBeach('Rocky', 'alice');
  b.obstacles = Array.from({ length: BEACH_LIMITS.maxObstacles + 1 }, (_, i) => ({ c: 4 + i * 4, w: 1, h: 6 }));
  assert.equal(checkBlueprint(b).ok, false);
});

test('tide out of range is rejected', () => {
  const b = makeBeach('Tsunami', 'alice');
  b.tideMax = 99;
  assert.equal(checkBlueprint(b).ok, false);
});

test('a beach with no proof is rejected', () => {
  const b = makeBeach('Unproven', 'alice');
  b.proof = { pours: [], callAt: 45, score: 0, stars: 0 };
  const check = checkBlueprint(b);
  assert.equal(check.ok, false);
});

test('a fake proof score is rejected', () => {
  const b = makeBeach('Cheater', 'alice');
  b.proof.score = 999999;
  assert.equal(checkBlueprint(b).ok, false);
});

test('over-budget proof is rejected', () => {
  const b = makeBeach('Rich', 'alice');
  b.proof.pours = [{ c: 20, a: b.budget + 100 }];
  assert.equal(checkBlueprint(b).ok, false);
});

test('configForBeach puts rocks where designed', () => {
  const b = makeBeach('Layout', 'alice');
  const cfg = configForBeach(b, 'x');
  for (const o of b.obstacles) {
    assert.equal(cfg.rocks[o.c], o.h);
    assert.equal(cfg.rocks[o.c - o.w], o.h);
    assert.equal(cfg.rocks[o.c + o.w], o.h);
  }
  assert.equal(cfg.tide.length, 241);
  assert.equal(cfg.budget, b.budget);
  assert.equal(cfg.dir, b.dir);
});

test('community par is derived from the creator proof', () => {
  const b = makeBeach('Calibrated', 'alice');
  const cfg = configForBeach(b, 'x');
  assert.ok(cfg.par >= b.proof.score * 0.9, `par ${cfg.par} vs proof ${b.proof.score}`);
  assert.ok(cfg.par <= b.proof.score * 1.05);
});

test('community beach is playable: generated day is unaffected', () => {
  const normal = buildDay('2026-12-02');
  assert.ok(normal.par > 0);
});

test('pickFeatured only runs on weekends', () => {
  const beaches = [1, 2, 3].map((n) => summarize('b' + n, makeBeach('B' + n, 'a'), n, 0));
  const mon = pickFeatured(beaches, '2026-11-30'); // Monday
  const sat = pickFeatured(beaches, '2026-12-05'); // Saturday
  const sun = pickFeatured(beaches, '2026-12-06'); // Sunday
  assert.equal(mon, null);
  assert.ok(sat !== null);
  assert.ok(sun !== null);
});

test('pickFeatured is deterministic per date', () => {
  const beaches = [1, 2, 3].map((n) => summarize('b' + n, makeBeach('B' + n, 'a'), n, 0));
  assert.deepEqual(pickFeatured(beaches, '2026-12-05'), pickFeatured(beaches, '2026-12-05'));
});

test('pickFeatured returns null on an empty queue', () => {
  assert.equal(pickFeatured([], '2026-12-05'), null);
});
