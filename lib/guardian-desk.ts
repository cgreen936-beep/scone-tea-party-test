import { geminiConfig, geminiText } from "@/lib/gemini";
import { localGuardian } from "@/lib/marketing-copy";

function clean(value: string): string {
  return value.replace(/[\u2014\u2013]/g, ", ").replace(/\s+/g, " ").trim();
}

function amount(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}

function acceptsGuardianText(text: string, orderCount: number, warningCount: number): boolean {
  if (text.length < 20 || text.length > 1800) return false;
  if (orderCount > 0 && !text.includes(String(orderCount))) return false;
  if (warningCount > 0 && !text.includes(String(warningCount))) return false;
  if (/password|api[_-]?key|bearer\s+[a-z0-9]/i.test(text)) return false;
  return true;
}

export async function answerGuardian(body: unknown): Promise<{ source: "local" | "gemini"; gemini: "live" | "fallback"; geminiStatus: string; text: string; points: string[]; paragraphs: string[] }> {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const warnings = Array.isArray(record.warnings)
    ? record.warnings.filter((item): item is string => typeof item === "string").map((item) => clean(item).slice(0, 240)).filter(Boolean).slice(0, 8)
    : [];
  const orderCount = Math.max(0, Math.round(amount(record.orderCount)));
  const shortStock = Math.max(0, Math.round(amount(record.shortStock)));
  const local = localGuardian({ warnings, orderCount, shortStock });
  const localText = local.paragraphs.join(" ");
  const fallback = (status: string) => ({
    source: "local" as const,
    gemini: "fallback" as const,
    geminiStatus: status,
    text: localText,
    points: local.points,
    paragraphs: local.paragraphs,
  });
  if (!geminiConfig().active) {
    return fallback("Live Gemini is not configured. This check uses the warnings already on the desk. Nothing is sent to Wix.");
  }
  const result = await geminiText(
    "You check Scone Tea Party Ltd using only the supplied warning count, order count, short ingredient count, and warning lines. Repeat those counts exactly. Do not invent customers, addresses, prices, orders, or stock. Do not use an em dash or an en dash. Reply in plain sentences. Nothing is sent to Wix.",
    `Orders: ${orderCount}. Warnings: ${warnings.length}. Short ingredient lines: ${shortStock}. Warning lines: ${JSON.stringify(warnings)}`,
  );
  const reply = clean(result.text.replace(/```[\s\S]*?```/g, " "));
  if (!result.ok || !acceptsGuardianText(reply, orderCount, warnings.length)) {
    return fallback(result.ok
      ? "Gemini replied, but it did not keep the desk warning count. This check uses the warnings already on the desk. Nothing is sent to Wix."
      : result.status.replace("The 7 day figures on the desk are shown instead.", "This check uses the warnings already on the desk."));
  }
  return {
    source: "gemini",
    gemini: "live",
    geminiStatus: "Live Gemini answered from the desk warnings. The warning lines below still come from this desk. Nothing is sent to Wix.",
    text: reply,
    points: local.points,
    paragraphs: local.paragraphs,
  };
}
