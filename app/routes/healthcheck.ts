import { prisma } from "~/db.server";

export async function loader() {
  try {
    await prisma.quote.count();
    return new Response("OK", { headers: { "Cache-Control": "no-store" } });
  } catch {
    return new Response("Unavailable", { status: 503 });
  }
}
