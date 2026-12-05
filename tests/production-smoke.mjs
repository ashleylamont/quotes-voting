import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

// Exercise the real built server's document and action handling, using only an
// isolated local SQLite fixture and in-memory Fetch requests.
const directory = mkdtempSync(join(tmpdir(), "quotes-ssr-"));
const dbPath = join(directory, "ssr.db");
const origin = "https://example.test";
process.env.NODE_ENV = "production";
process.env.DATABASE_URL = "file:" + dbPath;
process.env.SESSION_SECRET = "isolated-test-only-secret-not-for-deployment";
process.env.PUBLIC_ORIGIN = origin;
process.env.QUOTE_API_URL = "";

try {
  const db = new DatabaseSync(dbPath);
  for (const name of readdirSync("prisma/migrations")
    .filter((n) => /^\d/.test(n))
    .sort()) {
    db.exec(
      readFileSync(join("prisma/migrations", name, "migration.sql"), "utf8"),
    );
  }
  const insert = db.prepare(
    "INSERT INTO Quote (messageId, message, quotee, timestamp, mu, sigma) VALUES (?,?,?,?,?,?)",
  );
  insert.run("a", "Quote A", "Alice", 1729036800000, 25, 8);
  insert.run("b", "Quote B", "Bob", 1729036800000, 25, 8);
  db.close();

  const { createRequestHandler } = await import("react-router");
  const handler = createRequestHandler(
    await import("../build/server/index.js"),
    "production",
  );
  const page = await handler(new Request(origin + "/vote"));
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /Quote A/);
  assert.match(html, /Quote B/);
  assert.equal(page.headers.get("cache-control"), "private, no-store");
  assert.equal(page.headers.get("x-frame-options"), "DENY");

  const matchId = html.match(/name="matchId" value="([^"]+)"/)?.[1];
  const button = html.match(/<button[^>]*name="winningQuote"[^>]*>/)?.[0];
  const winningQuote = button?.match(/value="([^"]+)"/)?.[1];
  const cookie = page.headers.get("set-cookie")?.split(";")[0];
  assert.ok(matchId && winningQuote && cookie);
  const response = await handler(
    new Request(origin + "/vote", {
      method: "POST",
      headers: { cookie, origin },
      body: new URLSearchParams({ matchId, winningQuote }),
    }),
  );
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/vote");
  const leaderboard = await handler(new Request(origin + "/leaderboard"));
  assert.equal(leaderboard.status, 200);
  assert.match(
    (await leaderboard.text()).replaceAll("<!-- -->", ""),
    /based on 1 vote/,
  );
  const health = await handler(new Request(origin + "/healthcheck"));
  assert.equal(health.status, 200);
  console.log(
    "Production SSR vote, cookie, headers, redirect, leaderboard and healthcheck passed.",
  );
} finally {
  await globalThis.__singletons?.prisma?.$disconnect();
  rmSync(directory, { recursive: true, force: true });
}
