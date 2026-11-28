import { deliveryTimeFromCounts, type DeliveryAssessment, type DeliveryTimeCounts } from "@/lib/delivery-time";

export interface DeliveryTimeResult {
  source: "local" | "llm";
  days: DeliveryAssessment[];
}

/**
 * Local route and drop times first. A language-model key may rewrite the
 * wording only when every day's minutes, mileage, and labour stay the same.
 */
export async function adviseDeliveryTime(days: DeliveryTimeCounts[]): Promise<DeliveryTimeResult> {
  const local = days.map((day) => deliveryTimeFromCounts(day));
  const rewritten = await rewriteNotes(local);
  if (!rewritten) return { source: "local", days: local };
  return { source: "llm", days: rewritten };
}

async function rewriteNotes(local: DeliveryAssessment[]): Promise<DeliveryAssessment[] | null> {
  const openAi = process.env.OPENAI_API_KEY?.trim();
  const anthropic = process.env.ANTHROPIC_API_KEY?.trim();
  if (!openAi && !anthropic) return null;
  try {
    const text = openAi ? await openAiNotes(openAi, local) : await anthropicNotes(anthropic ?? "", local);
    return acceptNotes(text, local);
  } catch {
    return null;
  }
}

function acceptNotes(text: string, local: DeliveryAssessment[]): DeliveryAssessment[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const notes = (parsed as { notes?: unknown }).notes;
  if (!Array.isArray(notes) || notes.length !== local.length) return null;
  const next: DeliveryAssessment[] = [];
  for (let index = 0; index < local.length; index += 1) {
    const day = local[index];
    const note = notes[index];
    if (!day || typeof note !== "string" || note.trim().length < 20) return null;
    if (!note.includes(String(day.totalMinutes))) return null;
    if (!note.includes(day.mileageCost.toFixed(2)) || !note.includes(day.labourCost.toFixed(2))) return null;
    if (/@|password|token|api[_-]?key|street|postcode/i.test(note)) return null;
    next.push({ ...day, note: note.trim().slice(0, 500) });
  }
  return next;
}

async function openAiNotes(key: string, local: DeliveryAssessment[]): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0,
      messages: [
        { role: "system", content: "Rewrite delivery notes. Keep every minute count and every pound figure. Reply as JSON { notes: string[] } in the same order. Do not add names, emails, or addresses." },
        { role: "user", content: JSON.stringify(local.map((day) => day.note)) },
      ],
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return "";
  const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return payload.choices?.[0]?.message?.content ?? "";
}

async function anthropicNotes(key: string, local: DeliveryAssessment[]): Promise<string> {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-3-5-haiku-latest",
      max_tokens: 800,
      messages: [
        { role: "user", content: `Rewrite these delivery notes. Keep every minute count and every pound figure. Reply as JSON { notes: string[] } in the same order. Do not add names, emails, or addresses.\n${JSON.stringify(local.map((day) => day.note))}` },
      ],
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return "";
  const payload = (await response.json()) as { content?: Array<{ text?: string }> };
  return payload.content?.[0]?.text ?? "";
}
