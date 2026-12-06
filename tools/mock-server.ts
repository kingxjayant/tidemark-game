// Local playtest harness: serves the built game with a fake Reddit backend.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { buildDay, scoreRun, todayUTC, validateInput } from '../src/shared/sim.ts';
import { checkBlueprint, type BeachBlueprint } from '../src/shared/community.ts';

const PORT = Number(process.env.PORT ?? 5178);
const DIST = join(process.cwd(), 'dist/client');
const scores = new Map<string, number>();
const users = new Map<string, { streak: number; best: number; last: string }>();
const beaches = new Map<string, BeachBlueprint>();
const votes = new Map<string, Set<string>>();
const played = new Map<string, number>();
const history = new Map<string, { date: string; score: number; stars: number; kept: number }[]>();
let optedIn = false;
const NAME = 'you';

const MIME: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json',
};

function send(res: any, code: number, body: any, type = 'application/json') {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
async function body(req: any) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw || '{}');
}
function top() {
  return [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
    .map(([member, score]) => ({ member, score }));
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  const date = todayUTC();
  const cfg = buildDay(date);

  if (url.pathname === '/api/init') {
    const u = users.get(NAME) ?? { streak: 0, best: 0, last: '' };
    return send(res, 200, {
      type: 'init', postId: 't3_local', username: NAME, date, day: cfg.day,
      budget: cfg.budget, tideMax: cfg.tideMax, dir: cfg.dir, rocks: cfg.rocks,
      par: cfg.par, twoStar: cfg.twoStar, oneStar: cfg.oneStar,
      best: u.best || null, bestStars: 0, streak: u.streak, plays: 0,
      rank: null, top: top(), community: 'tidemark', featured: null,
    });
  }
  if (url.pathname === '/api/submit' && req.method === 'POST') {
    const b = await body(req);
    const check = validateInput(cfg, b);
    if (!check.ok) return send(res, 400, { status: 'error', message: check.reason });
    const r = scoreRun(cfg, b);
    const u = users.get(NAME) ?? { streak: 0, best: 0, last: '' };
    const isNewBest = r.score > u.best;
    if (u.last !== date) { u.streak += 1; u.last = date; }
    u.best = Math.max(u.best, r.score);
    users.set(NAME, u);
    scores.set(NAME, Math.max(scores.get(NAME) ?? 0, r.score));
    const h = history.get(NAME) ?? [];
    const existing = h.find((x) => x.date === date);
    if (existing) {
      existing.score = Math.max(existing.score, r.score);
      existing.stars = Math.max(existing.stars, r.stars);
      existing.kept = Math.max(existing.kept, r.kept);
    } else {
      h.unshift({ date, score: r.score, stars: r.stars, kept: r.kept });
    }
    history.set(NAME, h.slice(0, 30));
    return send(res, 200, {
      type: 'submit', score: r.score, kept: r.kept, peak: r.peak, width: r.width,
      towers: r.towers, battlements: r.battlements, timeBonus: r.timeBonus,
      stars: r.stars, rank: 1, isNewBest, streak: u.streak, top: top(),
    });
  }
  if (url.pathname === '/api/leaderboard') {
    return send(res, 200, { date, top: top(), plays: scores.size, you: null });
  }
  if (url.pathname === '/api/share' && req.method === 'POST') {
    const b = await body(req);
    console.log('\n--- SHARE CARD ---\n' + b.text + '\n-----------------\n');
    return send(res, 200, { ok: true });
  }
  if (url.pathname === '/api/me/history') {
    const h = history.get(NAME) ?? [];
    const u = users.get(NAME) ?? { streak: 0, best: 0, last: '' };
    const bestStreak = h.reduce((a, x, i) => {
      if (i === 0) return 1;
      const prev = new Date(h[i - 1].date + 'T00:00:00Z').getTime();
      const cur = new Date(x.date + 'T00:00:00Z').getTime();
      return prev - cur === 86400000 ? a + 1 : a;
    }, 0);
    return send(res, 200, {
      streak: u.streak, bestStreak, best: u.best,
      totalStars: h.reduce((a, x) => a + x.stars, 0),
      plays: h.length, items: h,
    });
  }
  if (url.pathname === '/api/notify/state') {
    return send(res, 200, { optedIn });
  }
  if (url.pathname === '/api/notify/opt-in' && req.method === 'POST') {
    optedIn = true;
    return send(res, 200, { ok: true, optedIn });
  }
  if (url.pathname === '/api/notify/opt-out' && req.method === 'POST') {
    optedIn = false;
    return send(res, 200, { ok: true, optedIn });
  }
  if (url.pathname === '/api/notify/test' && req.method === 'POST') {
    return send(res, 200, { ok: true });
  }
  if (url.pathname === '/api/beach/list') {
    const list = [...beaches.entries()].map(([id, beach]) => ({
      id, name: beach.name, author: beach.author, votes: votes.get(id)?.size ?? 0,
      plays: played.get(id) ?? 0, tideMax: beach.tideMax, dir: beach.dir,
      obstacles: beach.obstacles, created: beach.created,
      mine: beach.author === NAME, voted: votes.get(id)?.has(NAME) ?? false,
    })).sort((a, b) => b.votes - a.votes || b.created - a.created);
    return send(res, 200, { beaches: list });
  }
  if (url.pathname === '/api/beach/publish' && req.method === 'POST') {
    const b = await body(req);
    const check = checkBlueprint(b.beach);
    if (!check.ok) return send(res, 400, { status: 'error', message: check.reason });
    const id = 'b' + (beaches.size + 1);
    beaches.set(id, { ...b.beach, author: NAME, created: Date.now() });
    return send(res, 200, { ok: true, id });
  }
  if (url.pathname === '/api/beach/vote' && req.method === 'POST') {
    const b = await body(req);
    const beach = beaches.get(b.id);
    if (!beach) return send(res, 200, { ok: false, votes: 0, reason: 'Gone' });
    if (beach.author === NAME) return send(res, 200, { ok: false, votes: votes.get(b.id)?.size ?? 0, reason: 'Cannot vote for your own' });
    const set = votes.get(b.id) ?? new Set();
    if (set.has(NAME)) return send(res, 200, { ok: false, votes: set.size, reason: 'Already voted' });
    set.add(NAME);
    votes.set(b.id, set);
    played.set(b.id, (played.get(b.id) ?? 0) + 1);
    return send(res, 200, { ok: true, votes: set.size });
  }

  const p = url.pathname === '/' ? '/game.html' : url.pathname;
  const file = join(DIST, p);
  if (!existsSync(file)) return send(res, 404, 'not found', 'text/plain');
  send(res, 200, await readFile(file), MIME[extname(file)] ?? 'application/octet-stream');
}).listen(PORT, '0.0.0.0', () => {
  console.log(`TIDEMARK local playtest on http://localhost:${PORT}`);
});
