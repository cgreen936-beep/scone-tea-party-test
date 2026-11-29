function first(value: string | undefined): string {
  return value?.trim() ?? "";
}

/** Public client settings only. Secret keys stay in the server helper and are not read here. */
export function supabaseBrowserConfig(): { url: string; publishableKey: string } | null {
  const url = first(process.env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/$/, "");
  const publishableKey = first(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!url.startsWith("https://") || !publishableKey) return null;
  return { url, publishableKey };
}

export function supabaseBrowserReady(): boolean {
  return supabaseBrowserConfig() !== null;
}
