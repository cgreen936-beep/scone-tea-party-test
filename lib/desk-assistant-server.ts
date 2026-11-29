import { localGuardian, localMarketing, type MarketingDrafts } from "@/lib/marketing-copy";
import { suggestIngredients, type IngredientIdea } from "@/lib/ingredient-ideas";
import { geminiConfig, geminiText } from "@/lib/gemini";

export type AssistantTask = "marketing" | "ingredients" | "guardian";

function hasOtherModelKey(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim() || process.env.ANTHROPIC_API_KEY?.trim());
}

function clean(value: string): string {
  return value.replace(/[\u2014\u2013]/g, ", ").replace(/\s+/g, " ").trim();
}

function marketingStatus(live: boolean, detail: string): string {
  const config = geminiConfig();
  if (live) return config.modelNote ? `Live Gemini is active on ${config.model}. ${config.modelNote}` : `Live Gemini is active on ${config.model}.`;
  if (!config.active) return "GEMINI_API_KEY is missing or still a placeholder. Live Gemini is off. The local marketing draft is shown.";
  return `${detail} Live Gemini is off. The local marketing draft is shown.`;
}

export async function runDeskAssistant(body: unknown): Promise<{ source: "local" | "llm" | "gemini"; gemini: "live" | "fallback"; geminiStatus: string; text: string; ideas?: IngredientIdea[]; drafts?: MarketingDrafts; points?: string[] }> {
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const task = record.task;
  if (task === "ingredients") {
    const name = typeof record.itemName === "string" ? record.itemName.slice(0, 80) : "Menu item";
    const ideas = suggestIngredients(name);
    const rewritten = await rewrite(`Suggest ingredients for ${name}. Reply with JSON {"ideas":[{"name":"","quantity":1,"unit":"g"}]}. Use g, ml, or units. Do not invent a customer.`, ideas);
    const live = Boolean(rewritten) && geminiConfig().active;
    return {
      source: live ? "gemini" : rewritten ? "llm" : "local",
      gemini: live ? "live" : "fallback",
      geminiStatus: live
        ? marketingStatus(true, "")
        : rewritten
          ? "GEMINI_API_KEY is missing or still a placeholder. Another saved model key prepared this suggestion."
          : marketingStatus(false, "Gemini did not return ingredient ideas."),
      text: rewritten ? "Suggested from the menu name." : "Local suggestion from the menu name.",
      ideas: rewritten ?? ideas,
    };
  }
  if (task === "guardian") {
    const warnings = Array.isArray(record.warnings) ? record.warnings.filter((item): item is string => typeof item === "string").slice(0, 8) : [];
    const local = localGuardian({
      warnings,
      orderCount: Number(record.orderCount) || 0,
      shortStock: Number(record.shortStock) || 0,
    });
    return {
      source: "local",
      gemini: "fallback",
      geminiStatus: "Read only. Guardian checks stay on the desk figures. They do not call Gemini and they do not send anything to Wix.",
      text: local.paragraphs.join(" "),
      points: local.points,
    };
  }
  const menuNames = Array.isArray(record.menuNames) ? record.menuNames.filter((item): item is string => typeof item === "string").slice(0, 8) : [];
  const quietDates = Array.isArray(record.quietDates) ? record.quietDates.filter((item): item is string => typeof item === "string").slice(0, 5) : [];
  const drafts = localMarketing({ menuNames, quietDates });
  const rewritten = await rewriteMarketing(drafts);
  if (rewritten) {
    const live = geminiConfig().active;
    return {
      source: live ? "gemini" : "llm",
      gemini: live ? "live" : "fallback",
      geminiStatus: live ? marketingStatus(true, "") : "GEMINI_API_KEY is missing or still a placeholder. Another saved model key prepared this draft.",
      text: rewritten.sourceNote,
      drafts: rewritten,
    };
  }
  return {
    source: "local",
    gemini: "fallback",
    geminiStatus: marketingStatus(false, "Gemini did not return usable marketing copy."),
    text: drafts.sourceNote,
    drafts,
  };
}

async function rewrite(prompt: string, fallback: IngredientIdea[]): Promise<IngredientIdea[] | null> {
  if (!geminiConfig().active && !hasOtherModelKey()) return null;
  try {
    const text = await askModel(`${prompt} Keep the reply short.`);
    const parsed = JSON.parse(text) as { ideas?: IngredientIdea[] };
    if (!Array.isArray(parsed.ideas) || parsed.ideas.length === 0) return null;
    return parsed.ideas.slice(0, 8).flatMap((row) => {
      const name = clean(String(row.name ?? ""));
      const unit = row.unit === "ml" || row.unit === "units" ? row.unit : "g";
      const quantity = Number(row.quantity);
      if (!name || !Number.isFinite(quantity)) return [];
      return [{ name, quantity, unit }];
    });
  } catch {
    return fallback.length ? null : null;
  }
}

async function rewriteMarketing(drafts: MarketingDrafts): Promise<MarketingDrafts | null> {
  try {
    const text = await askModel(
      `Rewrite this UK catering marketing draft. No em dash or en dash. No customer names. Reply with JSON {"plan":[""],"facebook":"","instagram":"","gmail":""}. Draft: ${JSON.stringify(drafts)}`,
    );
    const parsed = JSON.parse(text) as Partial<MarketingDrafts>;
    if (!parsed.facebook || !parsed.instagram || !parsed.gmail || !Array.isArray(parsed.plan)) return null;
    return {
      plan: parsed.plan.map((line) => clean(String(line))).slice(0, 4),
      facebook: clean(parsed.facebook),
      instagram: clean(parsed.instagram),
      gmail: clean(parsed.gmail),
      sourceNote: geminiConfig().active ? "Draft prepared with live Gemini." : "Draft prepared with a saved model key.",
    };
  } catch {
    return null;
  }
}

async function askModel(prompt: string): Promise<string> {
  if (geminiConfig().active) {
    const result = await geminiText(
      "You write for Scone Tea Party Ltd. Use only the supplied menu facts. Do not invent customers, prices, or contact details. Reply with JSON only. Do not use an em dash or an en dash.",
      prompt,
    );
    if (result.ok) return result.text.replace(/```json|```/g, " ").trim();
  }
  const openAi = process.env.OPENAI_API_KEY?.trim();
  const anthropic = process.env.ANTHROPIC_API_KEY?.trim();
  if (openAi) {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${openAi}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "You write for Scone Tea Party Ltd. Use only the supplied menu facts. Do not invent customers, prices, or contact details." },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return "";
    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return payload.choices?.[0]?.message?.content ?? "";
  }
  if (!anthropic) return "";
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": anthropic, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-3-5-haiku-latest",
      max_tokens: 700,
      temperature: 0,
      system: "You write for Scone Tea Party Ltd. Use only the supplied menu facts. Reply with JSON only.",
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return "";
  const payload = (await response.json()) as { content?: Array<{ text?: string }> };
  return payload.content?.[0]?.text ?? "";
}
