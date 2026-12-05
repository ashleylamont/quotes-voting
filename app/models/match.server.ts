import { createCookie, data, redirect } from "react-router";

import { prisma } from "~/db.server";
import { BodyTooLargeError, readLimitedText } from "~/read-limited-text";
import { fetchQuotesIfStale } from "./quote.server";
import {
  invalidateRatings,
  ratingSnapshot,
  type RatedQuote,
} from "./rating-snapshot.server";
import { pairQuality } from "./ratings";

const ballotLifetime = 30 * 60; // seconds
function ballotCookie() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters");
  }
  return createCookie("__quotes_ballot", {
    secrets: [secret],
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ballotLifetime,
  });
}

async function readPendingMatch(request: Request) {
  const id: unknown = await ballotCookie().parse(request.headers.get("Cookie"));
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1)
    return null;
  const match = await prisma.match.findUnique({ where: { id } });
  if (
    !match ||
    match.completedAt !== null ||
    match.winnerMessageId !== null ||
    match.firstQuoteMessageId === match.secondQuoteMessageId ||
    Date.now() - match.createdAt.getTime() >= ballotLifetime * 1000
  )
    return null;
  return match;
}

function pickPair(quotes: RatedQuote[]): [RatedQuote, RatedQuote] {
  const average =
    quotes.reduce((sum, quote) => sum + quote.matches, 0) / quotes.length;
  let best: [RatedQuote, RatedQuote] | undefined;
  let quality = -Infinity;
  for (let i = 0; i < 10; i++) {
    const a = Math.floor(Math.random() * quotes.length);
    let b = Math.floor(Math.random() * (quotes.length - 1));
    if (b >= a) b++;
    const score = pairQuality(quotes[a], quotes[b], average);
    if (score > quality) {
      best = [quotes[a], quotes[b]];
      quality = score;
    }
  }
  return best!;
}

export const privateHeaders = { "Cache-Control": "private, no-store" };

export async function loadBallot(request: Request) {
  // Refresh is opportunistic; an offline or rate-limited bot never blocks voting.
  fetchQuotesIfStale();
  const quotes = await ratingSnapshot();
  if (quotes.length < 2)
    return data({ matchId: null, quotes: [] }, { headers: privateHeaders });

  let match = await readPendingMatch(request);
  let first = quotes.find((q) => q.messageId === match?.firstQuoteMessageId);
  let second = quotes.find((q) => q.messageId === match?.secondQuoteMessageId);
  if (!match || !first || !second) {
    [first, second] = pickPair(quotes);
    match = await prisma.match.create({
      data: {
        firstQuoteMessageId: first.messageId,
        secondQuoteMessageId: second.messageId,
        createdAt: new Date(),
      },
    });
  }

  return data(
    { matchId: match.id, quotes: [first, second] },
    {
      headers: {
        ...privateHeaders,
        "Set-Cookie": await ballotCookie().serialize(match.id),
      },
    },
  );
}

export function isSameOrigin(request: Request): boolean {
  const configured = process.env.PUBLIC_ORIGIN;
  // A production reverse proxy may rewrite the request's internal scheme/host.
  if (!configured && process.env.NODE_ENV === "production") {
    throw new Error("PUBLIC_ORIGIN must be configured in production");
  }
  const expected = new URL(configured ?? request.url).origin;
  return request.headers.get("Origin") === expected;
}

export async function resolveMatch(request: Request) {
  if (request.method !== "POST")
    return new Response("Method not allowed", { status: 405 });
  if (!isSameOrigin(request))
    return new Response("Invalid origin", {
      status: 403,
      headers: privateHeaders,
    });
  if (
    request.headers.get("Content-Type")?.split(";")[0].trim() !==
    "application/x-www-form-urlencoded"
  ) {
    return new Response("Unsupported form encoding", {
      status: 415,
      headers: privateHeaders,
    });
  }
  if (!request.body) return new Response("Missing vote", { status: 400 });
  let body: string;
  try {
    body = await readLimitedText(request.body, 4096);
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return new Response("Vote is too large", {
        status: 413,
        headers: privateHeaders,
      });
    }
    throw error;
  }
  const form = new URLSearchParams(body);
  const winner = form.get("winningQuote");
  const match = await readPendingMatch(request);
  if (!match || form.get("matchId") !== String(match.id)) {
    return new Response(
      "Ballot expired or changed. Return to voting to refresh.",
      { status: 409, headers: privateHeaders },
    );
  }
  if (
    winner !== match.firstQuoteMessageId &&
    winner !== match.secondQuoteMessageId
  ) {
    return new Response("Invalid winner", {
      status: 400,
      headers: privateHeaders,
    });
  }

  // Complete the existing match atomically. Concurrent submissions can
  // only update it once; abandoned matches are excluded from rating fitting.
  const { count } = await prisma.match.updateMany({
    where: { id: match.id, completedAt: null, winnerMessageId: null },
    data: { winnerMessageId: winner, completedAt: new Date() },
  });
  if (count === 0) {
    return new Response("Match already submitted", {
      status: 409,
      headers: privateHeaders,
    });
  }

  invalidateRatings();
  return redirect("/vote", {
    status: 303,
    headers: {
      ...privateHeaders,
      "Set-Cookie": await ballotCookie().serialize("", { maxAge: 0 }),
    },
  });
}
