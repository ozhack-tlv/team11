import { connection } from "next/server";
import { isAiConfigured } from "@/lib/magia/ai";

// Lets the page know whether AI features are available (the key itself is never sent).
export async function GET() {
  await connection();
  return Response.json({ ready: isAiConfigured }, { headers: { "cache-control": "no-store" } });
}
