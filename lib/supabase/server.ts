export interface SupabaseServerConfig {
  url: string;
  secret: string;
}

function first(...values: Array<string | undefined>): string {
  for (const value of values) {
    const trimmed = value?.trim() ?? "";
    if (trimmed) return trimmed;
  }
  return "";
}

/** Accepts either the Next public names or the server names. The secret stays on the server. */
export function readSupabaseServerConfig(env: Record<string, string | undefined> = process.env): SupabaseServerConfig | null {
  if (typeof window !== "undefined") return null;
  const url = first(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_URL).replace(/\/$/, "");
  const secret = first(env.SUPABASE_SERVICE_ROLE_KEY, env.SUPABASE_SECRET_KEY);
  if (!url.startsWith("https://") || !secret) return null;
  return { url, secret };
}

export function supabaseServerConfigured(): boolean {
  return readSupabaseServerConfig() !== null;
}
