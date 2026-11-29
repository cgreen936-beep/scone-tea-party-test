import { connection } from "next/server";
import { supabaseBrowserReady } from "@/lib/supabase/browser";
import { supabaseServerConfigured } from "@/lib/supabase/server";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  await connection();
  return Response.json(
    {
      configured: supabaseServerConfigured(),
      publicClient: supabaseBrowserReady(),
    },
    { headers },
  );
}
