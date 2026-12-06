import { Hono } from 'hono';
import { reddit } from '@devvit/web/server';
import type { HistoryResponse } from '../../shared/api';
import { history } from '../core/archive';
import { getUser } from '../core/store';

export const me = new Hono();

me.get('/history', async (c) => {
  const name = (await reddit.getCurrentUsername()) ?? 'anonymous';
  const [items, user] = await Promise.all([history(name, 30), getUser(name)]);
  const response: HistoryResponse = {
    items,
    streak: user.streak,
    bestStreak: user.bestStreak,
    best: user.best,
    plays: user.plays,
    totalStars: user.totalStars,
  };
  return c.json(response);
});
