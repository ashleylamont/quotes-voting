import { resolve } from "node:path";

/** Prisma 5 resolved relative SQLite paths from prisma/schema.prisma. */
export function databaseUrl(value = process.env.DATABASE_URL): string {
  if (!value?.startsWith("file:")) {
    throw new Error("DATABASE_URL must be a SQLite file: URL");
  }
  const path = value.slice(5).split("?")[0];
  if (!path || path === ":memory:")
    throw new Error("A SQLite file is required");
  return `file:${resolve("prisma", path)}`;
}
