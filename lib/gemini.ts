/**
 * Server-only Gemini calls. The key stays in the environment and is never returned.
 */

const MODEL_DEFAULT = "gemini-2.5-flash";

export interface GeminiConfig {
  active: boolean;
  missing: string[];
  model: string;
  modelNote: string;
}

export interface GeminiResult {
  ok: boolean;
  text: string;
  status: string;
}

function clean(value: string): string {
  return value.replace(/[\u2014\u2013]/g, ", ").replace(/\s+/g, " ").trim();
}

function placeholder(value: string): boolean {
  if (!value) return true;
  if (value.toLowerCase() === "gemini_api_key" || value.toLowerCase() === "gemini_model") return true;
  return /placeholder|changeme|your[-_ ]?key|todo|example|^xxx+$/i.test(value);
}

export function geminiModelName(): { model: string; note: string } {
  const configured = process.env.GEMINI_MODEL?.trim() ?? "";
  if (!configured || placeholder(configured)) {
    return { model: MODEL_DEFAULT, note: configured ? "GEMINI_MODEL is still a placeholder, so gemini-2.5-flash is used." : "" };
  }
  if (/^[a-zA-Z0-9._-]{1,80}$/.test(configured)) return { model: configured, note: "" };
  return { model: MODEL_DEFAULT, note: "GEMINI_MODEL was not a model name, so gemini-2.5-flash is used." };
}

export function geminiConfig(): GeminiConfig {
  const key = process.env.GEMINI_API_KEY?.trim() ?? "";
  const missing = !key || placeholder(key) || key.length < 12 ? ["GEMINI_API_KEY"] : [];
  const named = geminiModelName();
  return { active: missing.length === 0, missing, model: named.model, modelNote: named.note };
}

export function geminiFallbackStatus(reason: string): string {
  const config = geminiConfig();
  if (!config.active) {
    return "GEMINI_API_KEY is missing or still a placeholder. Live Gemini is off. The 7 day order, box, and pot figures are calculated on the desk.";
  }
  const modelNote = config.modelNote ? ` ${config.modelNote}` : "";
  return `${reason}${modelNote} Live Gemini is off. The 7 day order, box, and pot figures are calculated on the desk.`;
}

export async function geminiText(system: string, prompt: string): Promise<GeminiResult> {
  const config = geminiConfig();
  if (!config.active) {
    return { ok: false, text: "", status: geminiFallbackStatus("GEMINI_API_KEY is missing or still a placeholder.") };
  }
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": process.env.GEMINI_API_KEY?.trim() ?? "", "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 700 },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
      return { ok: false, text: "", status: geminiFallbackStatus(`Gemini returned HTTP ${response.status}.`) };
    }
    const payload = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const raw = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join(" ") ?? "";
    const text = clean(raw);
    if (!text) return { ok: false, text: "", status: geminiFallbackStatus("Gemini returned an empty reply.") };
    const live = `Live Gemini is active on ${config.model}.`;
    return { ok: true, text, status: config.modelNote ? `${live} ${config.modelNote}` : live };
  } catch {
    return { ok: false, text: "", status: geminiFallbackStatus("Gemini did not respond in time.") };
  }
}
