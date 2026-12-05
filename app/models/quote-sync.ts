import { readLimitedText } from "../read-limited-text";

/** Bounded, single-flight polling with retry-after and exponential backoff. */
const pollInterval = 5 * 60_000;
const maxBackoff = 30 * 60_000;
const maxBytes = 32 * 1024 * 1024;

export interface ImportedQuote {
  messageId: string;
  message: string;
  quotee: string | null;
  timestamp: Date;
}

export function parseRetryAfter(value: string | null, now: number): number {
  if (!value) return 0;
  const seconds = Number(value);
  const delay = /^\d+$/.test(value) ? seconds * 1000 : Date.parse(value) - now;
  return Number.isFinite(delay) ? Math.max(0, delay) : 0;
}

export function parseQuotes(value: unknown): ImportedQuote[] {
  if (
    !value ||
    typeof value !== "object" ||
    !("quotes" in value) ||
    !Array.isArray(value.quotes) ||
    value.quotes.length > 50_000
  ) {
    throw new Error("Invalid quote API response");
  }
  const seen = new Set<string>();
  return value.quotes.map((item: unknown) => {
    if (!item || typeof item !== "object") throw new Error("Invalid quote");
    const q = item as Record<string, unknown>;
    if (
      typeof q.messageId !== "string" ||
      q.messageId.length === 0 ||
      q.messageId.length > 128 ||
      seen.has(q.messageId) ||
      typeof q.message !== "string" ||
      q.message.length > 20_000 ||
      (q.quotee !== null &&
        q.quotee !== undefined &&
        (typeof q.quotee !== "string" || q.quotee.length > 512)) ||
      typeof q.timestamp !== "string"
    )
      throw new Error("Invalid quote fields");
    const timestamp = new Date(q.timestamp);
    if (!Number.isFinite(timestamp.getTime()))
      throw new Error("Invalid quote date");
    seen.add(q.messageId);
    return {
      messageId: q.messageId,
      message: q.message,
      quotee: q.quotee ?? null,
      timestamp,
    };
  });
}

export async function readQuoteResponse(
  response: Response,
): Promise<ImportedQuote[]> {
  if (!response.body) throw new Error("Empty quote API response");
  const body = await readLimitedText(response.body, maxBytes);
  return parseQuotes(JSON.parse(body));
}

export function createQuoteSync(options: {
  url: string;
  save: (quotes: ImportedQuote[]) => Promise<void>;
  fetcher?: typeof fetch;
  now?: () => number;
  onError?: (message: string) => void;
}) {
  let nextAttempt = 0;
  let failures = 0;
  let inFlight: Promise<void> | null = null;
  const now = options.now ?? Date.now;
  const fetcher = options.fetcher ?? fetch;
  const endpoint = new URL(options.url);
  if (
    !["http:", "https:"].includes(endpoint.protocol) ||
    endpoint.username ||
    endpoint.password
  ) {
    throw new Error("QUOTE_API_URL must be an HTTP(S) URL without credentials");
  }

  async function synchronize() {
    let retryAfter = 0;
    try {
      const response = await fetcher(endpoint, {
        signal: AbortSignal.timeout(15_000),
        redirect: "error",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        retryAfter = parseRetryAfter(
          response.headers.get("Retry-After"),
          now(),
        );
        await response.body?.cancel();
        throw new Error(`Quote API returned HTTP ${response.status}`);
      }
      await options.save(await readQuoteResponse(response));
      failures = 0;
      nextAttempt = now() + pollInterval;
    } catch (error) {
      failures++;
      nextAttempt =
        now() +
        Math.max(
          retryAfter,
          Math.min(maxBackoff, 60_000 * 2 ** Math.min(failures - 1, 10)),
        );
      options.onError?.(
        error instanceof Error ? error.message : "Quote synchronization failed",
      );
      throw error;
    }
  }
  return {
    refresh(): Promise<void> {
      if (inFlight) return inFlight;
      if (now() < nextAttempt) return Promise.resolve();
      inFlight = synchronize().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
  };
}
