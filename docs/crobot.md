# Crobot integration and rate limits

The quote app pulls JSON from the configured `QUOTE_API_URL`. It is not a Discord client. The Discord API calls originate in the separate [Crobot repository](https://github.com/anucssa/crobot).

## Root cause

At Crobot commit [30aca302](https://github.com/anucssa/crobot/blob/30aca3022569bffb9bc8d1d991e379c9bf1ce283/src/quotes-server.ts), `attachQuotesServer` starts an immediate `refreshQuotes()`, which reads 100 messages at a time in a loop back through all history when the in-memory cache is empty. The HTTP `/quotes` handler independently calls the same scan and waits for it. Concurrent HTTP reads can overlap with startup or other refreshes. Both actions compete with the bot's normal Discord work.

The application now:

- Never scans at boot and makes at most one upstream request at a time per process.
- Polls at most every five minutes after a success; polls are triggered by page reads, not by every vote.
- Uses a 15-second deadline, bounded JSON response, status checks, and exponential backoff respecting HTTP `Retry-After` (including 429 and 503).
- Continues to serve existing quotes while the bot is warming up, rate-limited, or offline.
- Updates only changed quote records and does not delete historical quotes or matches.

Set `QUOTE_API_URL` to the actual accessible Crobot endpoint once the bot-side cache is ready. If unset, existing installations keep the legacy `http://localhost:8080/quotes` default. Explicitly set it to an empty string to disable import.

## Companion bot changes

The [hourly quote-cache branch](https://github.com/ashleylamont/crobot/tree/quote-cache-hourly) removes startup Discord quote requests and makes `/quotes` serve cached data only. The first scan starts one hour after the bot begins listening. It walks backward through Discord pages, waits one minute between pages, and stops at the last completed scan's newest message. Scans don't overlap; a failed scan retries the next hour.

The bot stores the last completed cache and checkpoint in `data/quotes-cache.json` (configurable with `CROBOT_QUOTE_CACHE_PATH`). Retain the file across restarts. The endpoint returns the previous cache during refresh, or 503 until the first successful scan.

To test the Crobot branch without Discord credentials:

```sh
git fetch https://github.com/ashleylamont/crobot.git quote-cache-hourly
git switch --detach FETCH_HEAD
npm ci
npm run build
node --test dist/quote-history.test.js
```

Crobot's separate [dependency-security branch](https://github.com/ashleylamont/crobot/tree/dependency-security) contains the narrowly scoped dependency patches. Neither branch changes the live bot.
