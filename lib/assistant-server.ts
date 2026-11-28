import {
  buildAssistantWeek,
  localAssistantReply,
  longDeskDate,
  type AssistantCatalogueItem,
  type AssistantOrder,
  type AssistantRecipe,
  type AssistantWeek,
} from "@/lib/assistant-week";
import { londonTodayIso } from "@/lib/uk-date";

export interface AssistantAnswer {
  source: "local" | "gemini";
  text: string;
  points: string[];
  week: AssistantWeek;
}

const MODEL_DEFAULT = "gemini-2.5-flash";

function clean(value: string): string {
  return value.replace(/[\u2014\u2013]/g, ", ").replace(/\s+/g, " ").trim();
}

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? clean(value).slice(0, limit) : "";
}

function amount(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}

function parseOrders(value: unknown): AssistantOrder[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 80).flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const record = row as Record<string, unknown>;
    const deliveryDate = text(record.deliveryDate, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) return [];
    const lines = Array.isArray(record.lines) ? record.lines.slice(0, 40).flatMap((line) => {
      if (!line || typeof line !== "object") return [];
      const item = line as Record<string, unknown>;
      const name = text(item.name, 120);
      if (!name) return [];
      const catalogItemId = text(item.catalogItemId, 80);
      return [{ catalogItemId: catalogItemId || undefined, name, quantity: amount(item.quantity) }];
    }) : [];
    return [{
      id: text(record.id, 80) || "order",
      deliveryDate,
      deliveryWindow: text(record.deliveryWindow, 40),
      fulfillment: text(record.fulfillment, 20),
      status: text(record.status, 20),
      lines,
    }];
  });
}

function parseRecipes(value: unknown): AssistantRecipe[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 80).flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const record = row as Record<string, unknown>;
    const itemName = text(record.itemName, 120);
    if (!itemName) return [];
    const lines = Array.isArray(record.lines) ? record.lines.slice(0, 40).flatMap((line) => {
      if (!line || typeof line !== "object") return [];
      const item = line as Record<string, unknown>;
      const catalogueId = text(item.catalogueId, 80);
      if (!catalogueId) return [];
      return [{ catalogueId, quantity: amount(item.quantity) }];
    }) : [];
    return [{
      itemId: text(record.itemId, 80),
      itemName,
      boxType: text(record.boxType, 20),
      coversUnits: amount(record.coversUnits) || undefined,
      potSize: text(record.potSize, 2),
      potCount: amount(record.potCount),
      lines,
    }];
  });
}

function parseCatalogue(value: unknown): AssistantCatalogueItem[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 400).flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const record = row as Record<string, unknown>;
    const id = text(record.id, 80);
    const name = text(record.name, 120);
    const packLabel = text(record.packLabel, 120);
    if (!id || !name || !packLabel) return [];
    return [{ id, name, packLabel, unit: text(record.unit, 12) || "units" }];
  });
}

function parseStock(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const stock: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value).slice(0, 500)) {
    const name = clean(key).slice(0, 160);
    if (!name || /@|password|token|api[_-]?key/i.test(name)) continue;
    if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
    stock[name] = Math.max(0, raw);
  }
  return stock;
}

function geminiModel(): string {
  const configured = process.env.GEMINI_MODEL?.trim() || MODEL_DEFAULT;
  return /^[a-zA-Z0-9._-]{1,80}$/.test(configured) ? configured : MODEL_DEFAULT;
}

function weekForPrompt(week: AssistantWeek) {
  return {
    today: week.today,
    through: week.through,
    orderCount: week.orderCount,
    orders: week.orders,
    boxes: week.boxes,
    pots: week.pots,
    ingredients: week.ingredients,
    ingredientShortfallCount: week.ingredientShortfallCount,
  };
}

function acceptsModelText(text: string, week: AssistantWeek): boolean {
  if (text.length < 40 || text.length > 1800) return false;
  if (!text.includes(String(week.orderCount))) return false;
  if (week.today && !text.includes(week.today) && !text.includes(longDeskDate(week.today))) return false;
  const mustMention = [
    ...week.boxes.filter((row) => row.deficit > 0),
    ...week.pots.filter((row) => row.deficit > 0),
    ...week.ingredients.slice(0, 5),
  ];
  for (const row of mustMention) {
    if (!text.includes(String(row.deficit))) return false;
  }
  if (/@|password|token|api[_-]?key/i.test(text)) return false;
  return true;
}

async function askGemini(question: string, week: AssistantWeek): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  const model = geminiModel();
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{
            text: "You answer for Scone Tea Party Ltd using only the supplied 7 day figures. Repeat the order count and any shortage you mention exactly. Do not invent customers, addresses, prices, orders, or stock. Pots have no lids. Sarah is £100 on an open day. Mileage is £0.35 a mile. Active VAT on this desk is £0.00. Do not use an em dash or an en dash. Reply in plain sentences.",
          }],
        },
        contents: [{
          role: "user",
          parts: [{ text: `Question: ${question}\n\nFigures:\n${JSON.stringify(weekForPrompt(week))}` }],
        }],
        generationConfig: { temperature: 0, maxOutputTokens: 700 },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const raw = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join(" ") ?? "";
    const reply = clean(raw.replace(/```[\s\S]*?```/g, " "));
    return acceptsModelText(reply, week) ? reply : null;
  } catch {
    return null;
  }
}

export async function answerAssistant(body: unknown): Promise<AssistantAnswer> {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const todayIso = /^\d{4}-\d{2}-\d{2}$/.test(text(record.todayIso, 10)) ? text(record.todayIso, 10) : londonTodayIso();
  const question = text(record.question, 500) || "How many orders are in the next 7 days, and what stock is short?";
  const week = buildAssistantWeek({
    todayIso,
    orders: parseOrders(record.orders),
    stock: parseStock(record.stock),
    recipes: parseRecipes(record.recipes),
    catalogue: parseCatalogue(record.catalogue),
  });
  const local = localAssistantReply(week, question);
  const model = await askGemini(question, week);
  if (!model) {
    const note = process.env.GEMINI_API_KEY?.trim()
      ? "Gemini did not return a usable answer. These figures are calculated on the desk."
      : "Gemini is not configured. These figures are calculated on the desk.";
    return { source: "local", text: `${note} ${local.text}`, points: local.points, week };
  }
  return { source: "gemini", text: model, points: local.points, week };
}
