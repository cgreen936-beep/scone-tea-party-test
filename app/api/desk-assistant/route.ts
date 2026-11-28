import { connection } from "next/server";
import { runDeskAssistant } from "@/lib/desk-assistant-server";

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => ({}));
  const result = await runDeskAssistant(body);
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
