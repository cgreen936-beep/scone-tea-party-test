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

function jwtRole(secret: string): string {
  const parts = secret.split(".");
  if (parts.length < 2) return "";
  try {
    const json = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as { role?: unknown };
    return typeof json.role === "string" ? json.role : "";
  } catch {
    return "";
  }
}

/** Says which kind of server key is configured. The key itself is never returned. */
export function supabaseWriter(): "service" | "publishable" | "unknown" | "missing" {
  const config = readSupabaseServerConfig();
  if (!config) return "missing";
  if (config.secret.startsWith("sb_secret_")) return "service";
  if (config.secret.startsWith("sb_publishable_")) return "publishable";
  const role = jwtRole(config.secret);
  if (role === "service_role") return "service";
  if (role === "anon" || role === "authenticated") return "publishable";
  return "unknown";
}
