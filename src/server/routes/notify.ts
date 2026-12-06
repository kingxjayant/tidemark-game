import { Hono } from 'hono';
import { context, notifications } from '@devvit/web/server';
import { ensureDailyPost } from '../core/post';
import { todayUTC } from '../../shared/sim';

export const notify = new Hono();

/**
 * Push is handled by Devvit's notifications service (opt-in state lives there,
 * never in our Redis). We only schedule the daily send.
 */
notify.post('/opt-in', async (c) => {
  try {
    const result = await notifications.optInCurrentUser();
    return c.json({ ok: result.success, message: result.message });
  } catch (error) {
    console.error('opt-in failed', error);
    return c.json({ ok: false, message: 'Notifications are not available for this app yet.' });
  }
});

notify.post('/opt-out', async (c) => {
  try {
    const result = await notifications.optOutCurrentUser();
    return c.json({ ok: result.success });
  } catch {
    return c.json({ ok: false });
  }
});

notify.get('/state', async (c) => {
  const userId = context.userId;
  if (!userId) return c.json({ optedIn: false });
  try {
    return c.json({ optedIn: await notifications.isOptedIn(userId) });
  } catch {
    return c.json({ optedIn: false });
  }
});

/**
 * Runs every morning after the daily post exists. Sends one streak-aware
 * reminder to each opted-in player, linking straight to today's post.
 */
export async function sendDailyReminders(): Promise<number> {
  const date = todayUTC();
  const postId = await ensureDailyPost(date);
  let sent = 0;
  const batches: { userId: string }[] = [];
  for await (const userId of notifications.listOptedInUsersIterator()) {
    batches.push({ userId });
  }
  for (let i = 0; i < batches.length; i += 100) {
    const slice = batches.slice(i, i + 100);
    const recipients = slice.map((b) => ({
      userId: b.userId as `t2_${string}`,
      link: postId as `t3_${string}`,
      data: {},
    }));
    const res = await notifications.enqueue({
      title: '🏖️ A new beach just landed',
      body: 'Your streak is waiting. 45 seconds to build, then the tide decides.',
      recipients,
    });
    sent += res.successCount;
  }
  return sent;
}

notify.post('/test', async (c) => {
  try {
    const sent = await sendDailyReminders();
    return c.json({ ok: true, sent });
  } catch (error) {
    console.error('reminder test failed', error);
    return c.json({ ok: false }, 200);
  }
});
