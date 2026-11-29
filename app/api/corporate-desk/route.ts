import { connection } from "next/server";
import { readCorporateDeskFromDatabase, saveCorporateDeskToDatabase } from "@/lib/supabase/desk-records";
import { supabaseServerConfigured } from "@/lib/supabase/server";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  const configured = supabaseServerConfigured();
  if (!configured) return Response.json({ marks: {}, submissions: [], where: "local", configured: false }, { headers });
  const saved = await readCorporateDeskFromDatabase();
  if (!saved) return Response.json({ marks: {}, submissions: [], where: "local", configured: true }, { headers });
  return Response.json({ ...saved, where: "database", configured: true }, { headers });
}

export async function POST(request: Request) {
  await connection();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Expected corporate invoice records." }, { status: 400, headers });
  }
  const row = body as { marks?: unknown; submissions?: unknown; replaceEmpty?: unknown };
  const marks = row.marks && typeof row.marks === "object" && !Array.isArray(row.marks) ? row.marks as Record<string, unknown> : null;
  const submissions = Array.isArray(row.submissions) ? row.submissions : null;
  if (!marks || !submissions) return Response.json({ error: "Expected marks and submissions." }, { status: 400, headers });
  const replaceEmpty = row.replaceEmpty !== false;
  const configured = supabaseServerConfigured();
  if (!configured) return Response.json({ where: "local", configured: false, saved: 0, marks: 0, submissions: 0, error: "The database is not configured." }, { headers });
  const saved = await saveCorporateDeskToDatabase(marks, submissions, replaceEmpty);
  return Response.json(
    {
      where: saved.ok ? "database" : "local",
      configured: true,
      saved: saved.saved,
      marks: saved.marks,
      submissions: saved.submissions,
      error: saved.error,
    },
    { status: saved.ok ? 200 : 502, headers },
  );
}
