import { resolve } from "node:path";
import { expect, it } from "vitest";
import { databaseUrl } from "../app/database-url.server";

it("keeps the existing Prisma 5 relative path and strips obsolete pooling settings", () => {
  expect(databaseUrl("file:./data.db?connection_limit=1")).toBe(
    `file:${resolve("prisma/data.db")}`,
  );
  expect(databaseUrl("file:/data/sqlite.db")).toBe("file:/data/sqlite.db");
});
