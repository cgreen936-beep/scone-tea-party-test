import { answerAssistant } from "@/lib/assistant-server";
import { geminiConfig } from "@/lib/gemini";
import { connection } from "next/server";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  return Response.json({ configured: geminiConfig().active, readOnly: true }, { headers });
}

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => ({}));
  const result = await answerAssistant(body);
  return Response.json(result, { headers });
}
