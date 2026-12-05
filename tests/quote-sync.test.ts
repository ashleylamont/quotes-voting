import { describe, expect, it, vi } from "vitest";
import {
  createQuoteSync,
  parseQuotes,
  parseRetryAfter,
} from "../app/models/quote-sync";

const payload = {
  quotes: [
    { messageId: "1", message: "hello", timestamp: "2024-10-16T00:00:00Z" },
  ],
};

describe("quote import", () => {
  it("normalizes anonymous quotes and validates the entire response", () => {
    expect(parseQuotes(payload)[0]).toEqual({
      messageId: "1",
      message: "hello",
      timestamp: new Date("2024-10-16T00:00:00Z"),
      quotee: null,
    });
    expect(() =>
      parseQuotes({ quotes: [...payload.quotes, { messageId: "2" }] }),
    ).toThrow();
    expect(() =>
      parseQuotes({ quotes: [...payload.quotes, ...payload.quotes] }),
    ).toThrow();
  });

  it("coalesces concurrent polls and waits five minutes after a success", async () => {
    let now = 1;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => Response.json(payload));
    const save = vi.fn(async () => {});
    const sync = createQuoteSync({
      url: "http://localhost:8080/quotes",
      fetcher,
      save,
      now: () => now,
    });
    await Promise.all([sync.refresh(), sync.refresh(), sync.refresh()]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledTimes(1);
    now += 299_999;
    await sync.refresh();
    expect(fetcher).toHaveBeenCalledTimes(1);
    now++;
    await sync.refresh();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("honors Retry-After and does not write on throttled responses", async () => {
    let now = 1;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "Retry-After": "720" } }),
      )
      .mockResolvedValueOnce(Response.json(payload));
    const save = vi.fn(async () => {});
    const sync = createQuoteSync({
      url: "http://localhost:8080/quotes",
      fetcher,
      save,
      now: () => now,
    });
    await expect(sync.refresh()).rejects.toThrow("429");
    now += 719_999;
    await sync.refresh();
    expect(save).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(1);
    now++;
    await sync.refresh();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("backs off on upstream failure and retries later", async () => {
    let now = 0;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("offline"));
    const sync = createQuoteSync({
      url: "http://localhost:8080/quotes",
      fetcher,
      save: async () => {},
      now: () => now,
    });
    await expect(sync.refresh()).rejects.toThrow();
    now = 60_000;
    await expect(sync.refresh()).rejects.toThrow();
    now = 179_999;
    await sync.refresh();
    expect(fetcher).toHaveBeenCalledTimes(2);
    now++;
    await expect(sync.refresh()).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("supports HTTP-date Retry-After", () => {
    expect(
      parseRetryAfter(
        "Sat, 05 Dec 2026 00:00:30 GMT",
        Date.parse("2026-12-05T00:00:00Z"),
      ),
    ).toBe(30_000);
  });
});
