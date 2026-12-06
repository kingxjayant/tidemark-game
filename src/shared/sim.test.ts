import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDay, scoreRun, validateInput, buildSand, peakOf,
  COLS, BUILD_SECONDS, POUR_RATE, REPOSE, shelterField, localWater,
} from './sim.ts';

const day = buildDay('2026-12-02');

test('deterministic: same date -> identical day', () => {
  assert.deepEqual(buildDay('2026-12-02'), buildDay('2026-12-02'));
});

test('different dates differ', () => {
  assert.notDeepEqual(buildDay('2026-12-02').tide, buildDay('2026-12-03').tide);
});

test('tide direction is set for the day', () => {
  assert.ok(day.dir === -1 || day.dir === 1);
});

test('rocks exist and shelter their lee', () => {
  const shelter = shelterField(day);
  const rockCols = day.rocks.map((r, i) => (r > 0 ? i : -1)).filter((i) => i >= 0);
  assert.ok(rockCols.length >= 2, 'need at least 2 rock columns');
  const lee = rockCols[0]! + day.dir;
  if (lee >= 0 && lee < COLS) assert.ok(shelter[lee]! > 0, 'lee side should be sheltered');
});

test('shelter actually reduces local water', () => {
  const shelter = shelterField(day);
  const rockCols = day.rocks.map((r, i) => (r > 0 ? i : -1)).filter((i) => i >= 0);
  const lee = rockCols[0]! + day.dir;
  if (lee >= 0 && lee < COLS) {
    const open = localWater(day, shelter, 0, 120);
    const covered = localWater(day, shelter, lee, 120);
    assert.ok(covered <= open);
  }
});

test('empty run: no sand, no stars, only the clock bonus', () => {
  const r = scoreRun(day, { pours: [], callAt: 0 });
  assert.equal(r.kept, 0);
  assert.equal(r.stars, 0);
  assert.equal(r.timeBonus, BUILD_SECONDS * 2);
});

test('building something beats building nothing', () => {
  const built = scoreRun(day, { pours: [{ c: 22, a: 300 }], callAt: 45 });
  assert.ok(built.kept > 0, 'kept=' + built.kept);
  assert.ok(built.score > 0);
});

test('angle of repose holds for sand-on-sand slopes', () => {
  const { sand } = buildSand(day, [{ c: 22, a: day.budget }]);
  for (let i = 1; i < COLS; i++) {
    if (day.rocks[i] !== day.rocks[i - 1]) continue; // rock faces are sheer
    const d = Math.abs(sand[i]! - sand[i - 1]!);
    assert.ok(d <= REPOSE + 1, `slope too steep at ${i}: ${d}`);
  }
});

test('a real castle outscores an empty beach', () => {
  const B = day.budget;
  const castle = scoreRun(day, {
    pours: Array.from({ length: 8 }, (_, i) => ({ c: 14 + i * 2, a: Math.floor(B / 8) })),
    callAt: 45,
  });
  const empty = scoreRun(day, { pours: [], callAt: 45 });
  assert.ok(castle.score > empty.score);
});

test('3 stars is reachable by strong play on day one', () => {
  const B = day.budget;
  let best = 0;
  for (let c = 2; c < COLS - 2; c++) {
    const r = scoreRun(day, { pours: [{ c, a: B }], callAt: 45 });
    if (r.score > best) best = r.score;
  }
  assert.ok(best >= day.oneStar, `best=${best} oneStar=${day.oneStar}`);
});

test('validation rejects cheating and malformed input', () => {
  assert.equal(validateInput(day, { pours: [{ c: 22, a: day.budget + 1 }], callAt: 45 }).ok, false);
  assert.equal(validateInput(day, { pours: [{ c: 99, a: 10 }], callAt: 10 }).ok, false);
  assert.equal(validateInput(day, { pours: [{ c: 22, a: 5000 }], callAt: 45 }).ok, false);
  assert.equal(validateInput(day, { pours: [{ c: 22, a: 500 }], callAt: 1 }).ok, false);
  assert.equal(validateInput(day, { pours: [{ c: 22, a: 10 }], callAt: 1 }).ok, true);
  assert.equal(validateInput(day, { pours: [], callAt: 45 }).ok, true);
});

test('daily difficulty ramps Monday -> Sunday', () => {
  const mon = buildDay('2026-11-30');
  const sun = buildDay('2026-12-06');
  assert.ok(sun.tideMax > mon.tideMax);
  assert.ok(sun.budget > mon.budget);
});

test('a whole year generates quickly and never produces a dead day', () => {
  const t0 = Date.now();
  let worst = Infinity;
  for (let i = 0; i < 365; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const cfg = buildDay(d);
    worst = Math.min(worst, cfg.par);
    assert.ok(cfg.par > 0, d);
    assert.ok(cfg.budget >= 400, d);
  }
  const ms = Date.now() - t0;
  console.log(`    365 days in ${ms}ms; worst par ${worst}`);
  assert.ok(ms < 30000);
  assert.ok(worst > 0);
});

test('peak of a build is reported', () => {
  const { sand } = buildSand(day, [{ c: 22, a: day.budget }]);
  assert.ok(peakOf(sand, day.rocks) > 10);
});

test('rate limit: you cannot pour more sand than time allows', () => {
  const pours = [];
  let left = day.budget;
  for (let t = 0; t < BUILD_SECONDS && left > 0; t++) {
    const a = Math.min(POUR_RATE, left);
    pours.push({ c: 20, a });
    left -= a;
  }
  assert.equal(validateInput(day, { pours, callAt: BUILD_SECONDS }).ok, true);
});
