import { redis } from '@devvit/web/server';
import { buildDay, todayUTC } from '../../shared/sim';

const K = {
  result: (name: string, date: string) => `tidemark:result:${name.toLowerCase()}:${date}`,
  history: (name: string) => `tidemark:history:${name.toLowerCase()}`,
};

export type DayResult = {
  date: string;
  score: number;
  stars: number;
  kept: number;
};

export async function recordResult(name: string, date: string, r: DayResult): Promise<void> {
  await redis.set(K.result(name, date), JSON.stringify(r));
  await redis.expire(K.result(name, date), 60 * 60 * 24 * 120);
  await redis.zAdd(K.history(name), { member: date, score: Date.parse(date + 'T00:00:00Z') });
  await redis.expire(K.history(name), 60 * 60 * 24 * 120);
}

export async function history(name: string, limit = 30): Promise<DayResult[]> {
  const rows = await redis.zRange(K.history(name), 0, limit - 1, { reverse: true, by: 'rank' });
  const out: DayResult[] = [];
  for (const row of rows) {
    const raw = await redis.get(K.result(name, row.member));
    if (!raw) continue;
    try {
      out.push(JSON.parse(raw) as DayResult);
    } catch {
      /* skip corrupt */
    }
  }
  return out;
}

/** Replays a past date's beach so archive days are actually playable. */
export function dayForArchive(date: string) {
  return buildDay(date);
}

export { todayUTC };
