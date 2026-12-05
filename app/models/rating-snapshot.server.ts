import { prisma } from "~/db.server";
import { singleton } from "~/singleton.server";
import { fitRatings, type Comparison } from "./ratings";

async function computeSnapshot() {
  // One snapshot for both the quote list and completed vote counts. Aggregate
  // repeat comparisons in SQLite instead of loading each individual ballot.
  const [quotes, groups] = await prisma.$transaction([
    prisma.quote.findMany({
      select: { messageId: true, message: true, quotee: true, timestamp: true },
    }),
    prisma.match.groupBy({
      by: ["firstQuoteMessageId", "secondQuoteMessageId", "winnerMessageId"],
      where: { completedAt: { not: null }, winnerMessageId: { not: null } },
      _count: { _all: true },
    }),
  ]);

  const comparisons: Comparison[] = [];
  for (const group of groups) {
    const {
      firstQuoteMessageId: first,
      secondQuoteMessageId: second,
      winnerMessageId: winner,
    } = group;
    if (first === second || (winner !== first && winner !== second)) continue;
    comparisons.push({
      winner,
      loser: winner === first ? second : first,
      count: group._count._all,
    });
  }
  const ratings = fitRatings(
    quotes.map((q) => q.messageId),
    comparisons,
  );
  return quotes.map((quote) => ({
    ...quote,
    ...ratings.get(quote.messageId)!,
  }));
}

export type RatedQuote = Awaited<ReturnType<typeof computeSnapshot>>[number];

const cache = singleton("ratingSnapshot", () => ({
  entry: undefined as Promise<RatedQuote[]> | undefined,
}));

/** The single app writer invalidates the snapshot after a vote or import. */
export function invalidateRatings() {
  cache.entry = undefined;
}

export async function ratingSnapshot(): Promise<RatedQuote[]> {
  if (!cache.entry) {
    const entry = computeSnapshot();
    cache.entry = entry;
    void entry.catch(() => {
      if (cache.entry === entry) cache.entry = undefined;
    });
  }
  return [...(await cache.entry)];
}
