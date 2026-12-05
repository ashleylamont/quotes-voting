import { expect, it } from "vitest";
import { BodyTooLargeError, readLimitedText } from "../app/read-limited-text";

it("decodes a UTF-8 character split across chunks", async () => {
  const bytes = new TextEncoder().encode("✨");
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes.slice(0, 1));
      controller.enqueue(bytes.slice(1));
      controller.close();
    },
  });
  expect(await readLimitedText(stream, bytes.length)).toBe("✨");
});

it("rejects a body that exceeds the configured byte limit", async () => {
  await expect(
    readLimitedText(new Response("text").body!, 3),
  ).rejects.toBeInstanceOf(BodyTooLargeError);
});
