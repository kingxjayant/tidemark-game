import { reddit } from '@devvit/web/server';
import { dayFor, keys, rememberPost, todayUTC } from './store';

const FLAIR: [number, string][] = [
  [60, '🏰 Sandcastle Sovereign'],
  [30, '🌊 Tide Tamer'],
  [14, '⛱️ Beach Architect'],
  [7, '🪣 Sand Stacker'],
  [3, '🐚 Shell Collector'],
  [0, '🏖️ First Tide'],
];

export function flairFor(streak: number): string {
  for (const [min, label] of FLAIR) if (streak >= min) return label;
  return FLAIR[FLAIR.length - 1]![1];
}

export async function setPlayerFlair(subredditName: string, username: string, streak: number) {
  try {
    await reddit.setUserFlair({
      subredditName,
      username,
      text: `${flairFor(streak)} · 🔥${streak}`,
    });
  } catch (e) {
    console.warn('flair failed (user may not be in sub):', e);
  }
}

export async function createDailyPost(date = todayUTC()) {
  const cfg = dayFor(date);
  const dirText = cfg.dir === -1 ? 'rolling in from the left' : 'rolling in from the right';
  return await reddit.submitCustomPost({
    title: `🏰 TIDEMARK #${cfg.day} — today's tide is ${dirText}. How long will your castle stand?`,
    entry: 'default',
    runAs: 'APP',
    userGeneratedContent: {
      text: `Daily beach #${cfg.day}. Tide height ${cfg.tideMax.toFixed(0)}, sand budget ${cfg.budget}. Everyone gets the same beach.`,
    },
  });
}

/**
 * Devvit Rules require generic score comments to reply to a sticky comment,
 * not to create new top-level comments. We create one stickied thread per
 * daily post and remember it.
 */
export async function ensureStickyThread(postId: string): Promise<string> {
  const { redis } = await import('@devvit/web/server');
  const key = `tidemark:sticky:${postId}`;
  const existing = await redis.get(key);
  if (existing) return existing;
  const comment = await reddit.submitComment({
    id: postId as `t3_${string}`,
    text: [
      '🏖️ **Welcome to today\u2019s TIDEMARK.**',
      '',
      'Everyone gets the same beach and the same tide. Build for 45 seconds, then find out how your castle holds up.',
      '',
      '• 🟨 = sand that survived  • ⭐ = 1\u20133 stars',
      '• Tall peaks, wide walls, towers and battlements all score',
      '• 🌊 = the direction the tide came from',
      '',
      'Comment your result below and challenge the next person. New beach every day at 00:00 UTC.',
    ].join('\n'),
    runAs: 'APP',
  });
  try {
    await comment.distinguish(true);
  } catch {
    /* non-mod install: sticky is best-effort */
  }
  await redis.set(key, comment.id);
  await redis.expire(key, 60 * 60 * 24 * 30);
  return comment.id;
}

export async function ensureDailyPost(date = todayUTC()) {
  const { redis } = await import('@devvit/web/server');
  const already = await redis.get(keys.posted(date));
  if (already) return already;
  const post = await createDailyPost(date);
  await rememberPost(date, post.id);
  await redis.set(keys.posted(date), post.id);
  await redis.expire(keys.posted(date), 60 * 60 * 24 * 30);
  await ensureStickyThread(post.id).catch((e) => console.warn('sticky failed', e));
  try {
    await reddit.setPostFlair({
      subredditName: post.subredditName,
      postId: post.id,
      text: `Tide #${dayFor(date).day}`,
    });
  } catch {
    /* flair template may not exist yet — non-fatal */
  }
  return post.id;
}

export async function postResultComment(
  postId: string,
  text: string
): Promise<string | undefined> {
  const { redis } = await import('@devvit/web/server');
  const key = `tidemark:sticky:${postId}`;
  let parentId = await redis.get(key);
  if (!parentId) {
    parentId = await ensureStickyThread(postId);
  }
  // Score shares are always a reply to the sticky thread, per Devvit Rules.
  const comment = await reddit.submitComment({
    id: (parentId ?? postId) as `t1_${string}`,
    text,
    runAs: 'USER',
  });
  return comment.id;
}
