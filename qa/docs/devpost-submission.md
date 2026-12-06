# TIDEMARK — Devpost submission copy

> **Submission links**
> - App listing: https://developers.reddit.com/apps/tidemark-game
> - Demo community: https://www.reddit.com/r/tidemark_game_dev/
> - Demo post: https://www.reddit.com/r/tidemark_game_dev/s/K3hP7oEZHY
> - Video: *(upload `qa/video/page@d95503c092bc417cc5169e2cb2145ab9.webm` to YouTube/Vimeo/Facebook Video/Youku as public, then paste the link here)*

**Tagline:** A cozy daily sandcastle game where the whole internet gets the same
beach — and then starts building beaches for each other.

## Inspiration
Every winning Reddit daily game we studied shared three traits: one-thumb
rules, a deterministic global puzzle, and a reason to come back tomorrow.
Sandcastles are the most universally understood "build something doomed and
beautiful" fantasy there is. TIDEMARK makes the tide the antagonist, the
calendar the level designer, and the community the endgame.

## What it does
- A daily 2-minute build-and-defend ritual with global scores verified by a
  shared deterministic simulation.
- Up to 3★ per day for finding buried star nodes; early tide calls multiply
  your score.
- A beach builder: design → prove your beach is beatable → publish → get votes.
  Top beaches become the weekend daily with an author byline.
- "Your shoreline": personal archive, streaks, bests, and opt-in daily
  reminders. Score comments post as you under a stickied daily thread.

## How we built it
React + TypeScript client with a custom canvas renderer; Hono server on Devvit
with Redis leaderboards, history, UGC, voting, and rate limits. The same pure
TypeScript simulation runs in the browser and on the server, so the client
submits *input* (pour events + tide-call tick) and the server replays it —
scores cannot be forged. Deterministic day generation means one beach per day
for everyone, no seed server, no cheating via clock.

## Challenges
- Making sand physics feel good at 60fps while remaining bit-identical in the
  server replay. We solved it by making the simulation tick-based and keeping
  rendering strictly downstream of state.
- UGC trust: creators must prove a beach with a real solve before publishing,
  and every proof is re-simulated server-side.
- Keeping Reddit-native behavior compliant: score comments are manual, user-
  authored, and reply to a stickied daily discussion.

## Accomplishments
- 30 deterministic tests, strict typecheck and lint, automated Playwright QA on
  desktop and mobile.
- A complete UGC loop (design, prove, publish, vote, weekend feature) rather
  than a level editor bolted onto a daily game.
- Zero external art/engine dependencies — the whole game is drawn in code.

## What's next
- Seasonal tide themes, beach-of-the-week showcases, and collaborative
  "community seawalls."
- Subreddit-vs-subreddit weekend leagues.

## Built with
TypeScript, React, Vite, Hono, Devvit, Redis, HTML Canvas.
