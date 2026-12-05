import { prisma } from "~/db.server";
import { singleton } from "~/singleton.server";
import { invalidateRatings } from "./rating-snapshot.server";
import { createQuoteSync, type ImportedQuote } from "./quote-sync";

async function saveQuotes(quotes: ImportedQuote[]) {
  // Avoid writes for unchanged records. Updates never modify legacy ratings.
  const existing = new Map(
    (
      await prisma.quote.findMany({
        select: {
          messageId: true,
          message: true,
          quotee: true,
          timestamp: true,
        },
      })
    ).map((q) => [q.messageId, q]),
  );
  const changed = quotes.filter((q) => {
    const old = existing.get(q.messageId);
    return (
      !old ||
      old.message !== q.message ||
      old.quotee !== q.quotee ||
      old.timestamp.getTime() !== q.timestamp.getTime()
    );
  });
  for (let i = 0; i < changed.length; i += 100) {
    await prisma.$transaction(
      changed.slice(i, i + 100).map((quote) =>
        prisma.quote.upsert({
          where: { messageId: quote.messageId },
          update: {
            message: quote.message,
            quotee: quote.quotee,
            timestamp: quote.timestamp,
          },
          create: { ...quote, mu: 25, sigma: 25 / 3 },
        }),
      ),
    );
    invalidateRatings();
  }
}

let warnedAboutConfiguration = false;

function getSync() {
  const url = process.env.QUOTE_API_URL ?? "http://localhost:8080/quotes";
  if (!url) return null;
  return singleton("quoteSync", () =>
    createQuoteSync({
      url,
      save: saveQuotes,
      onError: (message) => console.warn("Quote synchronization:", message),
    }),
  );
}

/** Called explicitly by the seed/import command. */
export async function syncQuotes() {
  const sync = getSync();
  if (!sync) throw new Error("Set QUOTE_API_URL to import quotes");
  await sync.refresh();
}

/** Poll on demand without blocking requests or initiating a startup scan. */
export function fetchQuotesIfStale() {
  try {
    void getSync()
      ?.refresh()
      .catch(() => {
        // The sync owns error reporting and retry scheduling.
      });
  } catch (error) {
    if (!warnedAboutConfiguration) {
      warnedAboutConfiguration = true;
      console.warn(
        "Quote synchronization configuration:",
        error instanceof Error ? error.message : "Invalid configuration",
      );
    }
  }
}
