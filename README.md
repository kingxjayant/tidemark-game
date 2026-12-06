# TIDEMARK 🏖️

**A cozy daily sandcastle game — the sea rises on the same beach for everyone.**

Pile sand, shape a castle, call the tide early, and keep as much standing as
possible when the water arrives. Every player gets the same beach each day.
There is no dexterity, no twitch, no fail state — just a two-minute ritual and a
shareable sand-silhouette.

## Why it fits a Reddit community

- **One beach per day, globally deterministic.** `buildDay(date)` is a pure
  function of the UTC date, and the server scores every entry with the exact
  same simulation the client renders. Scores are comparable, not vibes.
- **UGC beach builder.** Design a beach (up to 7 rock clusters, tide, budget),
  **prove it is beatable** with a live solve, publish it, and let the community
  vote. Authors cannot vote for their own beach and must submit a valid replay
  proof — the server re-simulates their solve before publishing.
- **Weekend community dailies.** The best-voted beaches become Saturday and
  Sunday's daily puzzle through deterministic round-robin selection, with an
  author byline. The community literally writes the game.
- **Reddit-native, not bolted on.** A stickied daily discussion anchors score
  comments (sent as the player, as a reply to the sticky), streak flair, daily
  posts, and opt-in reminders.
- **Daily cadence without FOMO punishment.** Missed a day? Your streak resets
  but your archive and best score stay. `/api/me/history` powers "your
  shoreline" — every tide you've ever played.

## How it plays

1. **Build (45s).** Drag to pour sand. Three star nodes are buried in the
   beach — cover them deep to earn up to 3★.
2. **Call the tide.** Hold the button to bring the water in early. Every second
   you save multiplies your score.
3. **Watch the tide.** Water erodes your castle deterministically. Score = sand
   kept × early-call multiplier + stars + height bonus. Share the result as a
   compact silhouette card.

## Architecture

```
src/shared/        deterministic simulation (the same code the server verifies)
  sim.ts           physics, scoring, day config, replay validation
  community.ts     UGC model, proofs, voting, weekend selection
src/server/        Hono on Devvit
  core/            Redis store, daily posts, archive, Reddit integration
  routes/          api, community, me, notify, scheduler, menu, forms, triggers
src/client/        React, custom canvas renderer (no engine dependency)
```

- **Deterministic lockstep.** The client never submits a score. It submits its
  input (pour events + tide-call tick), and the server re-runs the exact
  physics. Cheating requires understanding the simulation, not editing a
  number.
- **Redis-backed.** Daily leaderboards (sorted sets), per-user history, beach
  storage, votes, publish rate limits.
- **Devvit native.** Custom post inline splash, expanded game entrypoint,
  scheduler (`0 0 * * *`), menu actions, triggers, user-generated-content
  declarations, notifications.

## Commands

| command | what |
| --- | --- |
| `npm run dev` | Devvit playtest on Reddit |
| `npm run dev:local` | local Reddit mock on :5178 |
| `npm run build` | production build |
| `npm test` | 30 deterministic tests |
| `npm run test:types` | project-reference typecheck |
| `npm run lint` | eslint |

## Judging-criteria self-check

- **Delightful UX** — one-thumb play, instant restart, sound design, haptics,
  skippable rules, responsive mobile canvas.
- **Polish** — cohesive beach-cartoon art direction, animated results, no
  placeholder assets, zero console errors in browser QA.
- **Redddit-y** — daily thread, UGC beaches with voting, weekend community
  takeover, user-authored score replies, streak flair, reminders.
- **Recurring engagement** — global daily, weekend UGC rotation, archive,
  streaks, opt-in notifications.

Built for the Reddit Game with Phaser / Game of the Day hackathon.
