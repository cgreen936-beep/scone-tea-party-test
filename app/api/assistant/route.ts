import { answerAssistant } from "@/lib/assistant-server";
import { connection } from "next/server";

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => ({}));
  const result = await answerAssistant(body);
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
