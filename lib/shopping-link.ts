import { morrisonsSearchUrl } from "@/lib/morrisons-url";

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function shoppingLinkFor(item: {
  name: string;
  supplier?: string;
  shoppingUrl?: string;
  channel?: "morrisons" | "other" | string;
}): { href: string; saved: boolean } {
  const saved = item.shoppingUrl?.trim() ?? "";
  if (isHttpUrl(saved)) return { href: saved, saved: true };
  const supplier = item.supplier?.trim() ?? "";
  const morrisons = !supplier || /morrison/i.test(supplier) || item.channel === "morrisons";
  if (morrisons) return { href: morrisonsSearchUrl(item.name), saved: false };
  const query = `${supplier} ${item.name}`.trim();
  return { href: `https://www.google.com/search?q=${encodeURIComponent(query)}`, saved: false };
}
