# CSSA Quotes Voting

A small anonymous pairwise voting app for CSSA Discord quotes. Vote for your favourite of two quotes, or view the leaderboard fitted from all completed votes.

- React Router 8, React 19 and Tailwind CSS 4
- SQLite with Prisma 7
- Regularized static Bradley–Terry ratings (no incremental Elo/OpenSkill updates)
- Optional Crobot quote import with cached, bounded polling

## Quick start

Install Node.js **24 LTS** and npm. The repository uses npm exclusively; `package-lock.json` is the reproducible dependency lock.

```sh
npm ci
cp .env.example .env
openssl rand -hex 32
# Paste the generated value into SESSION_SECRET in .env.
npm run setup
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). A fresh database is empty until you import quotes. Set `QUOTE_API_URL` to Crobot's actual trusted HTTP(S) endpoint (e.g. `http://localhost:8080/quotes` if it runs on the same host), then run:

```sh
npm run db:seed
```

The importer also runs opportunistically in the background when someone opens the vote or leaderboard page. An unavailable bot never prevents voting on previously imported quotes. The app never deletes a quote or its matches merely because it is missing from an API response.

### Environment variables

| Variable         | Purpose                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`   | Required SQLite file URL. Relative paths resolve from `prisma/`, preserving Prisma 5 installation behaviour; use an absolute path in production. |
| `SESSION_SECRET` | Required random signing secret, at least 32 characters. Generate with `openssl rand -hex 32`. Never commit or reuse the example value.           |
| `PUBLIC_ORIGIN`  | Browser-facing origin (scheme, host and optional port), required in production; use the actual HTTPS origin behind a proxy.                      |
| `QUOTE_API_URL`  | Trusted JSON endpoint; unset retains the old localhost default, explicitly empty disables syncing.                                               |
| `PORT`           | Production HTTP listen port (Docker defaults to 8080).                                                                                           |

The quote API is expected to return:

```json
{
  "quotes": [
    {
      "messageId": "1234567890",
      "message": "A memorable quote",
      "quotee": "Someone",
      "timestamp": "2024-10-16T00:00:00.000Z"
    }
  ]
}
```

Anonymous quotes may omit `quotee` or set it to null. Treat this endpoint as a trusted source of quote content; only import quotes approved for public display.

## Ratings

Each completed match provides a binary comparison. If quote A has strength (s_A) and B has (s_B), the model estimates:

```text
P(A beats B) = 1 / (1 + exp(s_B - s_A))
```

The leaderboard uses a maximum-a-posteriori (MAP) fit with independent standard normal priors, equivalent to L2-regularized Bradley–Terry. The prior keeps unvoted quotes neutral, prevents infinite scores for undefeated quotes, and identifies disconnected comparison groups relative to zero. The displayed rating is the fitted log-strength, not a percentage or a legacy OpenSkill score. A difference of one point corresponds to an estimated win probability of about 73%.

Ratings and completed-vote counts are derived from the entire valid match history in one database snapshot. Vote ordering and the legacy ratings do not affect the fit. Pair selection balances predicted competitiveness with coverage of less-voted quotes.

See [the rating model and benchmark](docs/ratings.md) for details.

## Upgrade an existing installation

**Back up and test the existing SQLite file before updating production.** The new rating model needs no database schema migration. It preserves existing `Quote` and `Match` rows, timestamps, IDs, and the original `mu` and `sigma` OpenSkill columns. Pending matches use their existing ID, and a completed vote updates the record only once.

1. Stop the old web app or otherwise quiesce writes. Back up SQLite using its backup command (including committed WAL data); verify that the backup opens.

   ```sh
   sqlite3 /path/to/sqlite.db ".backup '/path/to/sqlite-backup.db'"
   sqlite3 /path/to/sqlite-backup.db "PRAGMA integrity_check;"
   ```

2. Check out this version on a test installation. Upgrade the runtime to Node 24 and run `npm ci`. Keep the **same** `DATABASE_URL`; the old `file:./data.db?connection_limit=1` works and maps to `prisma/data.db` (the new single SQLite driver does not need that query parameter).
3. Set a strong `SESSION_SECRET`, the site's exact `PUBLIC_ORIGIN`, and the trusted `QUOTE_API_URL` if Crobot uses a different endpoint from the legacy default. Unfinished browser ballots from the old release will need to be refreshed.
4. Run:

   ```sh
   npm run db:generate
   npm run db:migrate
   npm run build
   npm start
   ```

5. Verify the quote count, completed valid match count, several known historical wins, and the leaderboard. Cast a test vote and confirm that the completed vote count increases once.

The first leaderboard request fits all valid historical results from scratch. No new votes are required to initialize ratings. Old unfinished matches remain present but excluded, as do malformed records without a valid winner. One very early migration discarded `quoteAWon` before populating `winnerMessageId`; if such rows exist, their winner cannot be reconstructed from the remaining database alone. They are preserved for investigation.

**Rollback:** the safest rollback is restoring the backup with the old app version, after stopping writes. Export/preserve the newer database first if votes have arrived since backup. The table schema is unchanged, but archived OpenSkill scores are frozen once the upgrade begins; they won't reflect new Bradley–Terry-era votes. To restore old ratings including newer votes, recompute OpenSkill from the saved match results (not from the new BT scores). Never reset migrations or delete the old database as part of this upgrade.

The automated upgrade test applies the existing migrations to a temporary database, loads historical quotes and votes, then checks preserved values, reconstructed ratings and atomic completion of pending matches.

## Development checks

```sh
npm run db:generate    # Regenerate the ignored Prisma client
npm run typecheck      # Route type generation + TypeScript
npm run lint
npm test               # Unit + isolated SQLite migration/integration tests
npm run format:check
npm run validate       # Typecheck, lint, tests, production build and SSR smoke test
npm audit              # Registry advisory check
```

To run the app from a production build locally, set `PUBLIC_ORIGIN` to the actual local origin and use HTTPS in production (the production ballot cookie is Secure).

### Repository layout

- `app/routes/`: voting, leaderboard and healthcheck routes
- `app/models/ratings.ts`: pure static Bayesian Bradley–Terry fit
- `app/models/rating-snapshot.server.ts`: database history aggregation and cached rating snapshot
- `app/models/match.server.ts`: signed ballots and atomic vote recording
- `app/models/quote-sync.ts`: rate limit-aware importer
- `prisma/migrations/`: immutable migration history
- `tests/`: rating, integration, and synchronization tests
- `docs/`: model and Crobot integration notes

## Deployment

The Dockerfile uses the same SQLite mount path as the original app: `/data/sqlite.db`. The build installs dependencies with `npm ci`, generates the Prisma client, builds the server and removes development packages. Startup applies pending migrations with the locked local Prisma CLI before serving.

For the existing Fly app, keep its persistent volume and set secrets/configuration **before** deploying:

```sh
fly secrets set SESSION_SECRET="$(openssl rand -hex 32)"
fly secrets set PUBLIC_ORIGIN="https://your-actual-domain.example"
# Set QUOTE_API_URL if Crobot is reachable from this deployment.
fly deploy
```

Replace the example origin with the actual site. Do not create a new database volume for an existing deployment. Use one app instance per SQLite database; configure backups, TLS, ingress request limits and monitoring. The `/healthcheck` route checks that the database is readable.

See [security policy](SECURITY.md) and [Crobot integration](docs/crobot.md). No live service or database is modified by the development commands except the file explicitly selected by `DATABASE_URL`.
