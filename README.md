# Appexoft Christmas CS2 League

Internal 5v5 Counter-Strike 2 tournament platform for Appexoft: registration with Steam verification, player accounts,
Swiss / round robin / playoffs, FastCup statistics, awards, achievements, the AppexCoins economy with match predictions,
the Appexoft Rewards shop, the Hall of Fame and a full admin dashboard. UI in Ukrainian and English.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Motion · PostgreSQL · Drizzle ORM · Zod · Vitest.

Drizzle is used instead of Prisma: it needs no native engine binaries, so it builds and runs anywhere Node runs
(Netlify, Vercel, a VPS) and every query is plain SQL you can read.

## Run locally

```bash
cp .env.example .env.local          # set DATABASE_URL (a local Postgres 14+ works)
npm install
npm run db:migrate                  # creates tables, constraints and triggers
ADMIN_EMAIL=you@appexoft.com npm run db:seed   # roles, achievements, reward catalogue, tournament; prints your admin activation link
npm run dev                         # http://localhost:3000, admin at /admin
npm test                            # unit + integration tests (needs TEST_DATABASE_URL or a local postgres)
```

## Deploy (Netlify + free Postgres)

1. Create a Postgres database (for example [Neon](https://neon.tech) free tier) and copy its connection string.
2. In Netlify: **Add new site → Import from GitHub → Nazarkooo/christmas-cs2**.
3. Environment variables: `DATABASE_URL`, `APP_URL` (the site URL), `STEAM_API_KEY`, optionally `CORPORATE_EMAIL_DOMAINS`, `SMTP_URL`, `MAIL_FROM`.
4. Deploy. The build runs migrations and the idempotent seed automatically.
5. Once, from your computer: `DATABASE_URL=<prod url> APP_URL=<site url> ADMIN_EMAIL=you@appexoft.com npm run db:seed`
   and open the printed link to set the Super Admin password. (Do not put `ADMIN_EMAIL` into Netlify, so links never appear in build logs.)

## How things work

### Registration and accounts
- Solo players (optionally into the free-agent pool) or a captain registering a full roster (team size is configurable, default 5).
- Every Steam profile is checked with the official Steam Web API: SteamID64 resolution, profile visibility, CS2 (app 730) playtime
  against the configurable minimum (default 600 h), duplicates by SteamID64 and profile URL.
- Nothing is invented: without an API key, with private game details or when Steam is down, the player becomes **Pending manual review**
  (never auto-rejected for privacy). Admins verify manually with a mandatory note; every check is kept in the verification history.
- Approval creates the account (unique username, PLAYER role), the wallet and the **one-time 1,000 APC welcome bonus**, and a
  72-hour activation link. With `SMTP_URL` the link is e-mailed; otherwise it is shown once to the approving admin to send privately.
  Passwords are bcrypt-hashed; sessions are random tokens stored hashed; password reset links are single-use.

### Tournament engine
- Formats: Swiss + playoffs, round robin + playoffs, round robin, single elimination.
- Swiss: round 1 by seed (top half vs bottom half), later rounds pair equal records, strongest vs weakest without rematches
  (backtracking), floats when a pool is odd. Admins review/edit pairings before they are published.
  Tie-breakers: wins → losses → Buchholz (sum of opponents' W−L) → round difference → map difference → head-to-head → seed.
  Deciding matches (qualification/elimination on the line) can use a different best-of.
- Playoffs: standard seeding (1 v 8, 4 v 5…), byes for top seeds, BO1/3/5, separate final best-of, optional third-place match,
  automatic progression, champion and Hall of Fame entry when the bracket finishes.

### FastCup
FastCup publishes no API, webhooks or exports, so the integration reads the public match statistics page (the same parser that
ran the previous Appexoft tournament). Three ways to import a map:
1. paste the FastCup link (`…/matches/123?map=…` for series) — the server fetches it;
2. if FastCup blocks the server, use the **bookmarklet** on the admin match page, or paste the page HTML;
3. enter the map and per-player statistics manually.
Teams and players are recognised automatically (FastCup profile id → nickname → elimination); unmatched players stay visible
and can be linked or marked as substitutes. Duplicate maps are rejected; every import is logged in the synchronisation history.

### Statistics and awards
HLTV Rating 1.0, K/D, ADR, HS%, KPR, first kills, clutches, multi-kills, pistol-round kills (from the round timeline),
CT/T and pistol win rates. Only **confirmed** matches count. Awards (MVP, rifler, AWPer, pistol, clutcher, support, most consistent,
top fragger, most deaths, headshot machine) are computed from data that exists: FastCup has no weapon breakdown, so AWPer/rifler
show *unavailable* until admins enter weapon kills manually — no winner is invented. Achievements and XP unlock automatically.

### AppexCoins
Closed, non-cash entertainment points: no purchases, withdrawals, conversion or transfers.
- Every balance change is an **immutable ledger row** (UPDATE/DELETE blocked by a database trigger), written in the same transaction
  as the balance; a deferred constraint guarantees `balance = sum(ledger)`; a CHECK forbids negative balances; wallet rows are locked
  (`SELECT … FOR UPDATE`) so concurrent stakes cannot double-spend. Every operation has an idempotency key.
- Predictions: match winner, exact series score, map winner, tournament champion (before playoffs). Odds come from a configurable
  model (win rate, recent form, head-to-head, player rating, K/D, ADR, map record, roster changes) with a configurable margin.
  Odds are recomputed server-side when you confirm; predictions lock at the scheduled start, on LIVE status or when paused.
  Settlement happens on result confirmation; cancelled matches and unplayed maps are refunded.
- Rewards: atomic redemption with stock control; high-value items need approval (pending → approved → processing → delivered,
  or rejected with automatic refund).

### Admin
Role-based access (Super Admin, Tournament Admin, Statistics Manager, Economy Manager, Moderator) enforced on every server action.
Every sensitive change is written to the audit log with actor, before/after values, reason, time and IP.

## Tests
`npm test` runs unit tests (Swiss/round robin/bracket, rating, awards, odds, Steam parsing) and integration tests against a real
PostgreSQL database: registration and duplicates, manual verification, account activation, exactly-once welcome bonus, immutable
ledger, atomic predictions with concurrent double-spend attempts, prediction locking, Swiss → playoffs → champion with settlement,
awards without invented data, reward redemption, approval and refunds.
