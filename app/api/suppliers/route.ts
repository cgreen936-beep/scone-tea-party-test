import { connection } from "next/server";
import { parseSupplierRows, readSuppliersFromDatabase, saveSuppliersToDatabase } from "@/lib/supabase/desk-records";
import { supabaseServerConfigured } from "@/lib/supabase/server";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  const configured = supabaseServerConfigured();
  if (!configured) return Response.json({ items: [], where: "local", configured: false }, { headers });
  const items = await readSuppliersFromDatabase();
  if (!items) return Response.json({ items: [], where: "local", configured: true }, { headers });
  return Response.json({ items, where: "database", configured: true }, { headers });
}

export async function POST(request: Request) {
  await connection();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Expected a supplier list." }, { status: 400, headers });
  }
  const items = parseSupplierRows((body as { items?: unknown })?.items ?? body);
  if (!items) return Response.json({ error: "Expected supplier items with an id, name, and cost." }, { status: 400, headers });
  const configured = supabaseServerConfigured();
  if (!configured) return Response.json({ items, saved: 0, where: "local", configured: false, error: "The database is not configured." }, { headers });
  const saved = await saveSuppliersToDatabase(items);
  return Response.json(
    { items, saved: saved.saved, where: saved.ok ? "database" : "local", configured: true, error: saved.error },
    { status: saved.ok ? 200 : 502, headers },
  );
}
