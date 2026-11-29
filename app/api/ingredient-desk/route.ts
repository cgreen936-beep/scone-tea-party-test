import { connection } from "next/server";
import { readIngredientDeskFile, saveIngredientDeskFile } from "@/lib/ingredient-desk-file";
import { completeIngredientDesk, ingredientDeskCounts } from "@/lib/ingredient-desk-snapshot";
import { loadMorrisonsItems } from "@/lib/load-morrisons-items";
import { ingredientDatabaseHasEdits, ingredientRecordCount, readIngredientDeskFromDatabase, saveIngredientDeskToDatabase } from "@/lib/supabase/desk-records";
import { supabaseServerConfigured } from "@/lib/supabase/server";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  if (supabaseServerConfigured()) {
    const remote = await readIngredientDeskFromDatabase();
    if (remote && ingredientDatabaseHasEdits(remote)) {
      return Response.json({ state: remote, where: "database", configured: true, database: "ok" }, { headers });
    }
    if (remote) {
      const saved = await readIngredientDeskFile();
      if (saved.where === "empty") return Response.json({ state: remote, where: "database", configured: true, database: "ok" }, { headers });
      return Response.json({ ...saved, configured: true, database: "ok" }, { headers });
    }
  }
  const saved = await readIngredientDeskFile();
  return Response.json({ ...saved, configured: supabaseServerConfigured(), database: "off" }, { headers });
}

export async function POST(request: Request) {
  await connection();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Expected ingredient save JSON." }, { status: 400, headers });
  }
  const parsed = await saveIngredientDeskFile(body);
  if (!parsed) return Response.json({ error: "Expected ingredient stock, prices, and confirmation flags." }, { status: 400, headers });
  const saved = await saveIngredientDeskFile(completeIngredientDesk(parsed.state, loadMorrisonsItems()))
    ?? { state: completeIngredientDesk(parsed.state, loadMorrisonsItems()), where: parsed.where };
  const counts = ingredientDeskCounts(saved.state);
  const configured = supabaseServerConfigured();
  if (!configured) {
    return Response.json({ ...saved, ...counts, saved: 0, configured: false, error: "The database is not configured." }, { headers });
  }
  const stored = await saveIngredientDeskToDatabase(saved.state);
  if (/no recipes column/i.test(stored.error)) counts.recipes = 0;
  if (!stored.ok && stored.saved < 1) {
    return Response.json(
      { ...saved, ...counts, saved: 0, configured: true, error: stored.error || "The database did not store the ingredient desk." },
      { status: 502, headers },
    );
  }
  return Response.json({
    state: saved.state,
    where: "database",
    configured: true,
    saved: stored.saved || ingredientRecordCount(saved.state),
    ...counts,
    error: stored.error,
  }, { headers });
}
