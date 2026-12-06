# TIDEMARK — Devpost submission checklist

Use these exact links and the text in `qa/docs/devpost-submission.md`.

## Required fields

- **App listing:** https://developers.reddit.com/apps/tidemark-game
- **Demo post:** paste the permalink to the public TIDEMARK post in `r/tidemark_game_dev` — the one titled `🏰 TIDEMARK #26 — today's tide is rolling in from the right. How long will your castle stand?`
- **Demo community:** https://www.reddit.com/r/tidemark_game_dev/
  - Must be public and under 200 members (or Reddit admins must be able to join automatically via the preinstalled Devvit Admin Helper App).
- **README.md:** included in repo root (`README.md`) and describes the game and how to play.
- **Text description:** paste `qa/docs/devpost-submission.md`.
- **Video:** upload `qa/video/page@d95503c092bc417cc5169e2cb2145ab9.webm` to YouTube, Vimeo, Facebook Video, or Youku as **public**; then paste the link into Devpost. Video must be <1 minute and show the game functioning.
- **Visibility until judging ends:** keep the app uploaded and playtestable. Do **not** run `devvit publish` or `npm run launch` for this hackathon.

## Optional but recommended

- **Public repo:** create a public GitHub repo from this project and paste the URL.
  - The local repo is committed (`git log --oneline -1`), so you can push it.
  - If you use GitHub, add the repo URL to the Devpost form.
- **Developer feedback survey:** complete it if the hackathon has one; it can qualify for the feedback prize.
- **Assets:** `qa/gallery/*.png` for gallery screenshots, `assets/icon.png` as app icon. For a larger icon, replace `assets/icon.png` with a 1024×1024 PNG and re-upload with `devvit upload`.

## Post-public check

After making `r/tidemark_game_dev` public, open the demo post in a logged-out/incognito session or another account and confirm:

1. The subreddit no longer shows a private join gate.
2. The custom post splash renders and opens the game.
3. Scores and leaderboard load.

## Duplicate comment cleanup

If the same score comment appears twice in the daily thread, delete/remove the duplicate before submission.
