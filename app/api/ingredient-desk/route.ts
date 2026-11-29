import { connection } from "next/server";
import { readIngredientDeskFile, saveIngredientDeskFile } from "@/lib/ingredient-desk-file";
import { ingredientDatabaseHasEdits, readIngredientDeskFromDatabase, saveIngredientDeskToDatabase } from "@/lib/supabase/desk-records";
import { supabaseServerConfigured } from "@/lib/supabase/server";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  if (supabaseServerConfigured()) {
    const remote = await readIngredientDeskFromDatabase();
    if (ingredientDatabaseHasEdits(remote)) return Response.json({ state: remote, where: "database" }, { headers });
  }
  const saved = await readIngredientDeskFile();
  return Response.json(saved, { headers });
}

export async function POST(request: Request) {
  await connection();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Expected ingredient save JSON." }, { status: 400, headers });
  }
  const saved = await saveIngredientDeskFile(body);
  if (!saved) return Response.json({ error: "Expected ingredient stock, prices, and confirmation flags." }, { status: 400, headers });
  if (supabaseServerConfigured() && await saveIngredientDeskToDatabase(saved.state)) {
    return Response.json({ state: saved.state, where: "database" }, { headers });
  }
  return Response.json(saved, { headers });
}
