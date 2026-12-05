import "dotenv/config";
import { defineConfig } from "prisma/config";
import { databaseUrl } from "./app/database-url.server";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Generation needs no live database.
  datasource: {
    url: databaseUrl(
      process.env.DATABASE_URL ??
        (process.argv.includes("generate") ? "file:./data.db" : undefined),
    ),
  },
});
