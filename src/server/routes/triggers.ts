import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { context, scheduler } from '@devvit/web/server';
import { ensureDailyPost } from '../core/post';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const id = await ensureDailyPost();
    await scheduler.runJob({
      name: 'daily-tide',
      cron: '0 0 * * *',
      data: {},
    });
    return c.json<TriggerResponse>(
      {
        status: 'success',
        message: `Tide posted in ${context.subredditName} (${id}); daily job scheduled`,
      },
      200
    );
  } catch (error) {
    console.error('on-app-install failed', error);
    return c.json<TriggerResponse>({ status: 'error', message: 'install failed' }, 400);
  }
});

triggers.post('/on-app-upgrade', async (c) => {
  try {
    await scheduler.runJob({ name: 'daily-tide', cron: '0 0 * * *', data: {} });
    return c.json<TriggerResponse>({ status: 'success', message: 'daily job rescheduled' }, 200);
  } catch (error) {
    console.error('upgrade failed', error);
    return c.json<TriggerResponse>({ status: 'error', message: 'upgrade failed' }, 400);
  }
});
