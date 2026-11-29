import { connection } from "next/server";
import { parseSuggestedMenus } from "@/lib/suggested-menus";
import { readSuggestedMenusFile, saveSuggestedMenusFile } from "@/lib/suggested-menus-file";
import { readSuggestedMenusFromDatabase, saveSuggestedMenusToDatabase } from "@/lib/supabase/desk-records";
import { supabaseServerConfigured, supabaseWriter } from "@/lib/supabase/server";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  const configured = supabaseServerConfigured();
  if (!configured) {
    const saved = await readSuggestedMenusFile();
    return Response.json({ menus: saved.menus, where: saved.where, configured: false, error: "The database is not configured." }, { headers });
  }
  const remote = await readSuggestedMenusFromDatabase();
  if (!remote.ok) {
    const saved = await readSuggestedMenusFile();
    return Response.json({ menus: saved.menus, where: saved.where, configured: true, error: remote.error }, { headers });
  }
  const menus = parseSuggestedMenus(remote.menus);
  if (menus.length === 0) {
    const saved = await readSuggestedMenusFile();
    if (saved.menus.length > 0) return Response.json({ menus: saved.menus, where: saved.where, configured: true, error: "" }, { headers });
  }
  return Response.json({ menus, where: "database", configured: true, error: "" }, { headers });
}

export async function POST(request: Request) {
  await connection();
  const body = await request.json().catch(() => null);
  const row = body && typeof body === "object" ? (body as { menus?: unknown }) : {};
  const saved = await saveSuggestedMenusFile(row.menus ?? body);
  const configured = supabaseServerConfigured();
  if (!configured) {
    return Response.json({
      menus: saved.menus,
      where: saved.where,
      configured: false,
      saved: 0,
      error: "The database is not configured.",
    }, { headers });
  }
  if (supabaseWriter() === "publishable") {
    return Response.json({
      menus: saved.menus,
      where: saved.where,
      configured: true,
      saved: 0,
      error: "The server is holding a publishable key, so suggested menus were not written to the database.",
    }, { status: 502, headers });
  }
  const stored = await saveSuggestedMenusToDatabase(saved.menus);
  if (!stored.ok) {
    return Response.json({
      menus: saved.menus,
      where: saved.where,
      configured: true,
      saved: 0,
      error: stored.error || "The database did not store the suggested menus.",
    }, { status: 502, headers });
  }
  return Response.json({
    menus: saved.menus,
    where: "database",
    configured: true,
    saved: stored.saved,
    error: "",
  }, { headers });
}
