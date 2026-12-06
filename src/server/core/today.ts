import { buildDay, todayUTC, type DayConfig } from '../../shared/sim';
import { beachOfTheDay } from './communityStore';
import { configForBeach } from '../../shared/community';

export type ResolvedDay = {
  cfg: DayConfig;
  featured: {
    id: string;
    name: string;
    author: string;
  } | null;
};

/**
 * Single source of truth for "today's beach". Everyone — client, scoring,
 * leaderboards — resolves through here, so a community beach and a generated
 * beach are indistinguishable to the rest of the game.
 */
export async function resolveDay(date = todayUTC()): Promise<ResolvedDay> {
  const generated = buildDay(date);
  const featured = await beachOfTheDay(date).catch(() => null);
  if (!featured) return { cfg: generated, featured: null };
  const cfg = configForBeach(featured.beach, date);
  cfg.day = generated.day;
  return {
    cfg,
    featured: {
      id: featured.id,
      name: featured.beach.name,
      author: featured.beach.author,
    },
  };
}

export function boardKeyFor(date: string, featuredId: string | null): string {
  return featuredId ? `tidemark:lb:beach:${featuredId}:${date}` : `tidemark:lb:${date}`;
}
