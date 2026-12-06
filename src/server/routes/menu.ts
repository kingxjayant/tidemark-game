import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { createDailyPost, ensureDailyPost } from '../core/post';
import { todayUTC } from '../../shared/sim';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createDailyPost();
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error('menu post-create failed', error);
    return c.json<UiResponse>({ showToast: 'Could not create the daily post.' }, 400);
  }
});

menu.post('/daily-post', async (c) => {
  try {
    const date = todayUTC();
    const id = await ensureDailyPost(date);
    const sub = context.subredditName;
    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${sub}/comments/${id}`,
        showToast: `Tide #${date} is live`,
      },
      200
    );
  } catch (error) {
    console.error('daily post menu failed', error);
    return c.json<UiResponse>({ showToast: 'Could not post the daily beach.' }, 400);
  }
});
