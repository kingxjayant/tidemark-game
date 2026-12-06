import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { ensureDailyPost } from '../core/post';
import { sendDailyReminders } from './notify';

export const schedulerRoutes = new Hono();

schedulerRoutes.post('/daily-tide', async (c) => {
  try {
    const id = await ensureDailyPost();
    const sent = await sendDailyReminders().catch((e) => {
      console.warn('reminders skipped', e);
      return 0;
    });
    return c.json<TriggerResponse>(
      { status: 'success', message: `daily beach ${id}; reminders ${sent}` },
      200
    );
  } catch (error) {
    console.error('daily-tide job failed', error);
    return c.json<TriggerResponse>({ status: 'error', message: 'daily job failed' }, 500);
  }
});
