import { answerAssistant } from "@/lib/assistant-server";
import { geminiConfig } from "@/lib/gemini";
import { answerGuardian } from "@/lib/guardian-desk";
import { connection } from "next/server";

const headers = { "Cache-Control": "no-store" };

function deskStatus(source: "local" | "gemini", detail: string): string {
  const text = detail.replace(/[\u2014\u2013]/g, ", ").replace(/\s+/g, " ").trim();
  if (source === "gemini") {
    return text.startsWith("Live Gemini answered") ? text : `Live Gemini answered. ${text}`;
  }
  return text.startsWith("Local desk data was used") ? text : `Local desk data was used. ${text}`;
}

export async function GET() {
  await connection();
  return Response.json({ configured: geminiConfig().active, readOnly: true }, { headers });
}

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => ({}));
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  if (record.task === "guardian") {
    const result = await answerGuardian(body);
    return Response.json({ ...result, geminiStatus: deskStatus(result.source, result.geminiStatus) }, { headers });
  }
  const result = await answerAssistant(body);
  return Response.json({ ...result, geminiStatus: deskStatus(result.source, result.geminiStatus) }, { headers });
}
