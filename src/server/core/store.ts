import { redis } from '@devvit/web/server';
import { buildDay, todayUTC, type DayConfig } from '../../shared/sim';

const DAY_CACHE = new Map<string, DayConfig>();

export function dayFor(date: string): DayConfig {
  let cfg = DAY_CACHE.get(date);
  if (!cfg) {
    cfg = buildDay(date);
    DAY_CACHE.set(date, cfg);
    if (DAY_CACHE.size > 8) {
      const first = DAY_CACHE.keys().next().value;
      if (first) DAY_CACHE.delete(first);
    }
  }
  return cfg;
}

export const keys = {
  lb: (date: string) => `tidemark:lb:${date}`,
  plays: (date: string) => `tidemark:plays:${date}`,
  user: (name: string) => `tidemark:user:${name.toLowerCase()}`,
  dayPost: (date: string) => `tidemark:post:${date}`,
  posted: (date: string) => `tidemark:posted:${date}`,
};

export type UserRecord = {
  streak: number;
  bestStreak: number;
  lastPlayed: string;
  best: number;
  totalStars: number;
  plays: number;
};

const emptyUser = (): UserRecord => ({
  streak: 0,
  bestStreak: 0,
  lastPlayed: '',
  best: 0,
  totalStars: 0,
  plays: 0,
});

export async function getUser(name: string): Promise<UserRecord> {
  const raw = await redis.get(keys.user(name));
  if (!raw) return emptyUser();
  try {
    return { ...emptyUser(), ...(JSON.parse(raw) as UserRecord) };
  } catch {
    return emptyUser();
  }
}

function yesterday(date: string): string {
  return new Date(Date.parse(date + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
}

export async function recordPlay(
  name: string,
  date: string,
  score: number,
  stars: number
): Promise<{ user: UserRecord; isNewBest: boolean; firstToday: boolean }> {
  const user = await getUser(name);
  const firstToday = user.lastPlayed !== date;
  const isNewBest = score > user.best;
  if (firstToday) {
    user.streak = user.lastPlayed === yesterday(date) ? user.streak + 1 : 1;
    user.bestStreak = Math.max(user.bestStreak, user.streak);
    user.lastPlayed = date;
    user.plays += 1;
    user.totalStars += stars;
  }
  if (isNewBest) user.best = score;
  await redis.set(keys.user(name), JSON.stringify(user));
  return { user, isNewBest, firstToday };
}

export async function bestScoreToday(
  name: string,
  date: string,
  boardKey?: string
): Promise<number | null> {
  const s = await redis.zScore(boardKey ?? keys.lb(date), name);
  return s === null || s === undefined ? null : s;
}

export const communityBoard = (id: string) => `tidemark:lb:beach:${id}`;

export async function submitScore(
  name: string,
  date: string,
  score: number,
  boardKey?: string
): Promise<{ rank: number | null; top: { member: string; score: number }[] }> {
  const key = boardKey ?? keys.lb(date);
  const prev = await redis.zScore(key, name);
  if (prev === null || prev === undefined || score > prev) {
    await redis.zAdd(key, { member: name, score });
  }
  await redis.expire(key, 60 * 60 * 24 * 21);
  await redis.incrBy(keys.plays(date), 1);
  await redis.expire(keys.plays(date), 60 * 60 * 24 * 21);
  const [rank, top] = await Promise.all([rankOf(name, date), topOf(date, 10)]);
  return { rank, top };
}

export async function rankOf(
  name: string,
  date: string,
  boardKey?: string
): Promise<number | null> {
  const r = await redis.zRank(boardKey ?? keys.lb(date), name);
  return r === null || r === undefined ? null : r + 1;
}

export async function topOf(
  date: string,
  n: number,
  boardKey?: string
): Promise<{ member: string; score: number }[]> {
  const rows = await redis.zRange(boardKey ?? keys.lb(date), 0, n - 1, { reverse: true, by: 'rank' });
  return rows.map((r) => ({ member: r.member, score: r.score }));
}

export async function playsOf(date: string): Promise<number> {
  const raw = await redis.get(keys.plays(date));
  return raw ? parseInt(raw, 10) : 0;
}

export async function rememberPost(date: string, postId: string): Promise<void> {
  await redis.set(keys.dayPost(date), postId);
}

export async function postIdFor(date: string): Promise<string | null> {
  return (await redis.get(keys.dayPost(date))) ?? null;
}

export { todayUTC };
