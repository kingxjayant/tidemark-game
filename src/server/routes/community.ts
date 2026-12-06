import { Hono } from 'hono';
import { reddit } from '@devvit/web/server';
import type {
  BeachListResponse,
  BeachPublishRequest,
  BeachVoteResponse,
} from '../../shared/communityApi';
import { checkBlueprint, type BeachBlueprint } from '../../shared/community';
import { listBeaches, publishBeach, voteBeach } from '../core/communityStore';

type ErrorResponse = { status: 'error'; message: string };

export const community = new Hono();

const username = async () => (await reddit.getCurrentUsername()) ?? 'anonymous';

community.get('/list', async (c) => {
  const name = await username();
  const beaches = await listBeaches(40);
  return c.json<BeachListResponse>({
    beaches: beaches.map((b) => ({ ...b, mine: b.author.toLowerCase() === name.toLowerCase() })),
  });
});

community.post('/publish', async (c) => {
  try {
    const name = await username();
    const body = await c.req.json<BeachPublishRequest>();
    const pre = checkBlueprint(body.beach);
    if (!pre.ok) return c.json<ErrorResponse>({ status: 'error', message: pre.reason }, 400);
    const result = await publishBeach(name, body.beach as BeachBlueprint);
    if (!result.ok) return c.json<ErrorResponse>({ status: 'error', message: result.reason }, 400);
    return c.json({ ok: true, id: result.id }, 200);
  } catch (error) {
    console.error('publish failed', error);
    return c.json<ErrorResponse>({ status: 'error', message: 'Could not publish beach' }, 400);
  }
});

community.post('/vote', async (c) => {
  try {
    const name = await username();
    const { id } = await c.req.json<{ id: string }>();
    const result = await voteBeach(id, name);
    return c.json<BeachVoteResponse>({
      ok: result.ok,
      votes: result.votes,
      reason: result.reason,
    });
  } catch (error) {
    console.error('vote failed', error);
    return c.json<BeachVoteResponse>({ ok: false, votes: 0, reason: 'Vote failed' }, 200);
  }
});
