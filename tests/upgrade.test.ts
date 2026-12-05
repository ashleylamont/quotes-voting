import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const directory = mkdtempSync(join(tmpdir(), "quotes-upgrade-"));
const database = join(directory, "history.db");
const cli = resolve("node_modules/prisma/build/index.js");
const origin = "http://localhost:3000";
const epoch = 1729036800000;

let prisma: typeof import("../app/db.server").prisma;
let snapshot: typeof import("../app/models/rating-snapshot.server").ratingSnapshot;
let matches: typeof import("../app/models/match.server");

beforeAll(async () => {
  // Exercise the existing schema and migration history with populated
  // legacy data; the rating model needs no new database migration.
  vi.stubEnv("DATABASE_URL", `file:${database}`);
  vi.stubEnv(
    "SESSION_SECRET",
    "test-only-secret-not-used-for-real-deployments",
  );
  vi.stubEnv("PUBLIC_ORIGIN", origin);
  vi.stubEnv("QUOTE_API_URL", "");
  execFileSync(process.execPath, [cli, "migrate", "deploy"], { stdio: "pipe" });
  const sqlite = new DatabaseSync(database);
  const insert = sqlite.prepare(
    'INSERT INTO "Quote" VALUES (?, ?, ?, ?, ?, ?)',
  );
  insert.run("a", "Person A", "A quote", epoch, 42, 3);
  insert.run("b", "Person B", "B quote", epoch, 17, 4);
  insert.run("c", null, "Unvoted", epoch, 25, 8);
  sqlite
    .prepare(
      'INSERT INTO "Match" ("firstQuoteMessageId", "secondQuoteMessageId", "winnerMessageId", "createdAt", "completedAt") VALUES (?, ?, ?, ?, ?)',
    )
    .run("a", "b", "a", epoch, epoch + 1000);
  sqlite
    .prepare(
      'INSERT INTO "Match" ("firstQuoteMessageId", "secondQuoteMessageId", "createdAt") VALUES (?, ?, ?)',
    )
    .run("a", "c", epoch);
  // Legacy migration could leave a completed match without a recoverable winner.
  sqlite
    .prepare(
      'INSERT INTO "Match" ("firstQuoteMessageId", "secondQuoteMessageId", "createdAt", "completedAt") VALUES (?, ?, ?, ?)',
    )
    .run("a", "c", epoch, epoch + 2000);
  sqlite.close();
  execFileSync(process.execPath, [cli, "migrate", "deploy"], { stdio: "pipe" });
  ({ prisma } = await import("../app/db.server"));
  ({ ratingSnapshot: snapshot } =
    await import("../app/models/rating-snapshot.server"));
  matches = await import("../app/models/match.server");
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

describe("existing installation", () => {
  it("preserves quote content, legacy ratings, history and timestamps and fits only completed matches", async () => {
    const a = await prisma.quote.findUniqueOrThrow({
      where: { messageId: "a" },
    });
    expect(a).toMatchObject({
      mu: 42,
      sigma: 3,
      message: "A quote",
      timestamp: new Date(epoch),
    });
    expect(await prisma.match.count()).toBe(3);
    const ratings = await snapshot();
    expect(ratings.find((q) => q.messageId === "a")).toMatchObject({
      wins: 1,
      matches: 1,
    });
    expect(ratings.find((q) => q.messageId === "a")!.score).toBeCloseTo(
      0.337416,
    );
    expect(ratings.find((q) => q.messageId === "b")!.score).toBeCloseTo(
      -0.337416,
    );
    expect(ratings.find((q) => q.messageId === "c")).toMatchObject({
      score: 0,
      wins: 0,
      matches: 0,
    });
  });

  it("reuses the pending match ID and completes one vote even on repeat submission", async () => {
    const initialRatings = await snapshot();
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 60_000);
    try {
      // Unchanged history remains cached, even after the old TTL elapsed.
      expect((await snapshot())[0]).toBe(initialRatings[0]);
    } finally {
      clock.mockRestore();
    }
    const loaded = await matches.loadBallot(new Request(origin + "/vote"));
    expect(await prisma.match.count()).toBe(4);
    const matchId = loaded.data.matchId!;
    const cookie = new Headers(loaded.init?.headers)
      .get("Set-Cookie")!
      .split(";")[0];
    const refreshed = await matches.loadBallot(
      new Request(origin + "/vote", {
        headers: { Cookie: cookie },
      }),
    );
    expect(refreshed.data.matchId).toBe(matchId);
    expect(await prisma.match.count()).toBe(4);
    expect((await snapshot())[0]).toBe(initialRatings[0]);
    expect((await snapshot()).reduce((sum, q) => sum + q.wins, 0)).toBe(1);
    const winner = loaded.data.quotes[0].messageId;
    const request = () =>
      new Request(origin + "/vote", {
        method: "POST",
        headers: {
          Cookie: cookie,
          Origin: origin,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          matchId: String(matchId),
          winningQuote: winner,
        }),
      });
    // Two submissions of the same pending match can only complete it once.
    const responses = await Promise.all([
      matches.resolveMatch(request()),
      matches.resolveMatch(request()),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([
      303, 409,
    ]);
    expect(await prisma.match.count()).toBe(4);
    expect(
      await prisma.match.findUniqueOrThrow({ where: { id: matchId } }),
    ).toMatchObject({
      winnerMessageId: winner,
      completedAt: expect.any(Date),
    });
    expect((await snapshot()).reduce((sum, q) => sum + q.wins, 0)).toBe(2);
    const a = await prisma.quote.findUniqueOrThrow({
      where: { messageId: "a" },
    });
    expect(a.mu).toBe(42);
    expect(a.sigma).toBe(3);
  });
});
