import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type {
  InitResponse,
  LeaderboardResponse,
  ShareRequest,
  ShareResponse,
  SubmitRequest,
  SubmitResponse,
} from '../../shared/api';
import { scoreRun, todayUTC, validateInput } from '../../shared/sim';
import {
  bestScoreToday,
  getUser,
  playsOf,
  rankOf,
  recordPlay,
  submitScore,
  topOf,
} from '../core/store';
import { postResultComment, setPlayerFlair } from '../core/post';
import { recordBeachPlay } from '../core/communityStore';
import { boardKeyFor, resolveDay } from '../core/today';
import { recordResult } from '../core/archive';

type ErrorResponse = { status: 'error'; message: string };

export const api = new Hono();

const username = async () => (await reddit.getCurrentUsername()) ?? 'anonymous';

api.get('/init', async (c) => {
  const { postId, subredditName } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }
  try {
    const date = todayUTC();
    const { cfg, featured } = await resolveDay(date);
    const board = boardKeyFor(date, featured?.id ?? null);
    const name = await username();
    const [user, best, top, rank] = await Promise.all([
      getUser(name),
      bestScoreToday(name, date, board),
      topOf(date, 10, board),
      rankOf(name, date, board),
    ]);
    return c.json<InitResponse>({
      type: 'init',
      postId,
      username: name,
      date,
      day: cfg.day,
      budget: cfg.budget,
      tideMax: cfg.tideMax,
      dir: cfg.dir,
      rocks: cfg.rocks,
      par: cfg.par,
      twoStar: cfg.twoStar,
      oneStar: cfg.oneStar,
      best,
      bestStars: 0,
      streak: user.streak,
      plays: user.plays,
      rank,
      top,
      community: subredditName ?? null,
      featured: featured ? { ...featured, name: featured.name } : null,
    });
  } catch (error) {
    console.error('init failed', error);
    return c.json<ErrorResponse>({ status: 'error', message: 'init failed' }, 400);
  }
});

api.get('/leaderboard', async (c) => {
  const date = todayUTC();
  const { featured } = await resolveDay(date);
  const board = boardKeyFor(date, featured?.id ?? null);
  const name = await username();
  const [top, plays, myScore, rank] = await Promise.all([
    topOf(date, 10, board),
    playsOf(date),
    bestScoreToday(name, date, board),
    rankOf(name, date, board),
  ]);
  return c.json<LeaderboardResponse>({
    date,
    top,
    plays,
    you: myScore !== null && rank !== null ? { score: myScore, rank } : null,
  });
});

api.post('/submit', async (c) => {
  const { postId, subredditName } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }
  try {
    const date = todayUTC();
    const { cfg, featured } = await resolveDay(date);
    const board = boardKeyFor(date, featured?.id ?? null);
    const body = await c.req.json<SubmitRequest>();
    const check = validateInput(cfg, body);
    if (!check.ok) {
      return c.json<ErrorResponse>({ status: 'error', message: check.reason }, 400);
    }
    // Server replays the run. The client's number is never used.
    const result = scoreRun(cfg, { pours: body.pours, callAt: body.callAt });
    const name = await username();
    const [{ user, isNewBest }, { rank, top }] = await Promise.all([
      recordPlay(name, date, result.score, result.stars),
      submitScore(name, date, result.score, board),
    ]);
    if (featured) void recordBeachPlay(featured.id);
    void recordResult(name, date, {
      date,
      score: result.score,
      stars: result.stars,
      kept: result.kept,
    });
    if (subredditName) void setPlayerFlair(subredditName, name, user.streak);
    return c.json<SubmitResponse>({
      type: 'submit',
      score: result.score,
      kept: result.kept,
      peak: result.peak,
      width: result.width,
      towers: result.towers,
      battlements: result.battlements,
      timeBonus: result.timeBonus,
      stars: result.stars,
      rank,
      isNewBest,
      streak: user.streak,
      top,
    });
  } catch (error) {
    console.error('submit failed', error);
    return c.json<ErrorResponse>({ status: 'error', message: 'submit failed' }, 400);
  }
});

api.post('/share', async (c) => {
  const { postId } = context;
  if (!postId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'postId is required' }, 400);
  }
  try {
    const { text } = await c.req.json<ShareRequest>();
    if (!text || text.length > 1200) {
      return c.json<ShareResponse>({ ok: false }, 400);
    }
    const id = await postResultComment(postId, text);
    return c.json<ShareResponse>({ ok: true, url: id });
  } catch (error) {
    console.error('share failed', error);
    return c.json<ShareResponse>({ ok: false }, 200);
  }
});
