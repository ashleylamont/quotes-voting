import { prisma } from "../app/db.server";
import { syncQuotes } from "../app/models/quote.server";

try {
  await syncQuotes();
  console.log("Quote import complete.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Quote import failed");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
