import { connection } from "next/server";
import { readReceipt } from "@/lib/receipt-read";

export async function POST(request: Request) {
  await connection();
  const body = (await request.json().catch(() => ({}))) as { text?: unknown; image?: unknown; mediaType?: unknown };
  const pasted = typeof body.text === "string" ? body.text : "";
  if (pasted.trim()) {
    return Response.json({ source: "local", draft: readReceipt(pasted) }, { headers: { "Cache-Control": "no-store" } });
  }
  const image = typeof body.image === "string" ? body.image : "";
  const mediaType = body.mediaType === "image/png" || body.mediaType === "image/webp" ? body.mediaType : "image/jpeg";
  if (!image || image.length > 2_000_000) {
    return Response.json(
      { source: "local", draft: null, note: "Choose a smaller photo, or paste the shop, date, and total." },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) {
    return Response.json(
      {
        source: "local",
        draft: null,
        note: "Photo reading needs an OpenAI key in this project. Paste the receipt text, or type the shop, date, and total.",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Read this UK receipt. Reply with plain lines only: shop name, date as DD/MM/YYYY, and the amount due as £0.00 next to the word Total. Leave out card numbers, addresses, and phone numbers.",
              },
              { type: "image_url", image_url: { url: `data:${mediaType};base64,${image}` } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      return Response.json(
        { source: "local", draft: null, note: "The photo could not be read. Type the shop, date, and total." },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = payload.choices?.[0]?.message?.content ?? "";
    if (!text.trim()) {
      return Response.json(
        { source: "local", draft: null, note: "The photo did not produce a total. Type the shop, date, and total." },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    return Response.json({ source: "llm", draft: readReceipt(text) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json(
      { source: "local", draft: null, note: "The photo could not be read. Type the shop, date, and total." },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
}
