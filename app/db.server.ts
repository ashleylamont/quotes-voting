import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

import { databaseUrl } from "./database-url.server";
import { PrismaClient } from "./generated/prisma/client";
import { singleton } from "./singleton.server";

export const prisma = singleton(
  "prisma",
  () =>
    new PrismaClient({
      // Preserve the epoch-millisecond dates stored by the old Prisma engine.
      adapter: new PrismaBetterSqlite3(
        { url: databaseUrl() },
        { timestampFormat: "unixepoch-ms" },
      ),
    }),
);
