import { redis } from '@devvit/web/server';
import {
  checkBlueprint,
  configForBeach,
  pickFeatured,
  summarize,
  type BeachBlueprint,
  type BeachSummary,
} from '../../shared/community';
import { scoreRun, todayUTC } from '../../shared/sim';

const K = {
  ids: 'tidemark:beaches',
  beach: (id: string) => `tidemark:beach:${id}`,
  votes: (id: string) => `tidemark:beach:${id}:votes`,
  voters: (id: string) => `tidemark:beach:${id}:voters`,
  plays: (id: string) => `tidemark:beach:${id}:plays`,
  winner: (date: string) => `tidemark:featured:${date}`,
};

export type PublishResult =
  | { ok: true; id: string }
  | { ok: false; reason: string };

export async function publishBeach(
  author: string,
  blueprint: BeachBlueprint
): Promise<PublishResult> {
  const beach: BeachBlueprint = { ...blueprint, author, created: Date.now() };
  const check = checkBlueprint(beach);
  if (!check.ok) return { ok: false, reason: check.reason };

  // Anti-spam: max 3 beaches per author per day.
  const recent = await listBeaches(200);
  const since = Date.now() - 86400000;
  const mine = recent.filter(
    (b) => b.author.toLowerCase() === author.toLowerCase() && b.created > since
  );
  if (mine.length >= 3) return { ok: false, reason: 'Three beaches a day is plenty — come back tomorrow!' };

  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  await redis.set(K.beach(id), JSON.stringify(beach));
  await redis.zAdd(K.ids, { member: id, score: beach.created });
  await redis.expire(K.beach(id), 60 * 60 * 24 * 120);
  return { ok: true, id };
}

export async function getBeach(id: string): Promise<BeachBlueprint | null> {
  const raw = await redis.get(K.beach(id));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as BeachBlueprint;
  } catch {
    return null;
  }
}

export async function listBeaches(limit = 40): Promise<BeachSummary[]> {
  const rows = await redis.zRange(K.ids, 0, limit - 1, { reverse: true, by: 'rank' });
  const out: BeachSummary[] = [];
  for (const row of rows) {
    const beach = await getBeach(row.member);
    if (!beach) continue;
    const [votes, plays] = await Promise.all([
      redis.zCard(K.votes(row.member)),
      redis.get(K.plays(row.member)),
    ]);
    out.push(summarize(row.member, beach, votes, plays ? parseInt(plays, 10) : 0));
  }
  return out.sort((a, b) => b.votes - a.votes || b.created - a.created);
}

export async function voteBeach(
  id: string,
  username: string
): Promise<{ ok: boolean; votes: number; reason?: string }> {
  const beach = await getBeach(id);
  if (!beach) return { ok: false, votes: 0, reason: 'That beach washed away' };
  if (beach.author.toLowerCase() === username.toLowerCase()) {
    return { ok: false, votes: await redis.zCard(K.votes(id)), reason: 'You can\u2019t vote for your own beach' };
  }
  const already = await redis.zScore(K.voters(id), username);
  if (already !== undefined) {
    return { ok: false, votes: await redis.zCard(K.votes(id)), reason: 'Already voted' };
  }
  await redis.zAdd(K.voters(id), { member: username, score: Date.now() });
  await redis.zAdd(K.votes(id), { member: `${username}:${Date.now()}`, score: Date.now() });
  const votes = await redis.zCard(K.votes(id));
  return { ok: true, votes };
}

export async function recordBeachPlay(id: string): Promise<void> {
  await redis.incrBy(K.plays(id), 1);
}

export async function beachOfTheDay(date = todayUTC()): Promise<{
  beach: BeachBlueprint;
  id: string;
} | null> {
  const cached = await redis.get(K.winner(date));
  if (cached) {
    const beach = await getBeach(cached);
    if (beach) return { beach, id: cached };
  }
  const all = await listBeaches(200);
  const pick = pickFeatured(all, date);
  if (!pick) return null;
  const beach = await getBeach(pick.id);
  if (!beach) return null;
  await redis.set(K.winner(date), pick.id);
  await redis.expire(K.winner(date), 60 * 60 * 24 * 30);
  return { beach, id: pick.id };
}

/** Score a run on a community beach with the exact same verification path. */
export function scoreCommunity(beach: BeachBlueprint, dateKey: string, pours: { c: number; a: number }[]) {
  const cfg = configForBeach(beach, dateKey);
  return { cfg, result: scoreRun(cfg, { pours, callAt: 45 }) };
}
