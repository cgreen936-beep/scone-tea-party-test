export type PortionCoverage = "light-grazing" | "standard-spread" | "hearty-spread";
export type MenuStyle = "Core" | "Classic" | "Premier" | "Luxury";
export type MenuAudience = "normal" | "corporate" | "both";

export interface SuggestedMenuItem {
  name: string;
  quantityPerGuest: number;
  unitPrice: number;
}

export interface SuggestedMenuTemplate {
  id: string;
  name: string;
  audience: MenuAudience;
  style: MenuStyle;
  coverage: PortionCoverage;
  guests: number;
  covers: number;
  items: SuggestedMenuItem[];
}

export interface PastMenuLine {
  name: string;
  quantityPerGuest: number;
  orderCount: number;
  orderTotal: number;
}

export interface SelectedSuggestedItem {
  name: string;
  quantity: number;
  unitPrice: number;
  reason: string;
}

export interface SelectedSuggestedMenu {
  id: string;
  name: string;
  style: MenuStyle;
  coverage: PortionCoverage;
  tier: "basic" | "standard" | "deluxe";
  items: SelectedSuggestedItem[];
  note: string;
}

const STYLES: MenuStyle[] = ["Core", "Classic", "Premier", "Luxury"];
const COVERAGES: PortionCoverage[] = ["light-grazing", "standard-spread", "hearty-spread"];
const AUDIENCES: MenuAudience[] = ["normal", "corporate", "both"];

export function coverageLabel(coverage: PortionCoverage): string {
  if (coverage === "light-grazing") return "Light grazing";
  if (coverage === "hearty-spread") return "Hearty spread";
  return "Standard spread";
}

export function styleTier(style: MenuStyle): "basic" | "standard" | "deluxe" {
  if (style === "Core") return "basic";
  if (style === "Classic") return "standard";
  return "deluxe";
}

function clean(value: unknown, limit: number): string {
  return typeof value === "string" ? value.replace(/[\u2014\u2013]/g, " ").trim().slice(0, limit) : "";
}

function guestsOf(value: unknown, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(500, Math.max(1, Math.round(number)));
}

function money(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.round(number * 100) / 100;
}

function perGuest(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.round(number * 1000) / 1000;
}

export function parseSuggestedMenus(value: unknown): SuggestedMenuTemplate[] {
  if (!Array.isArray(value)) return [];
  const menus: SuggestedMenuTemplate[] = [];
  const seen = new Set<string>();
  for (const entry of value.slice(0, 40)) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const id = clean(row.id, 40);
    const name = clean(row.name, 80);
    const style = clean(row.style, 20);
    const coverage = clean(row.coverage, 20);
    const audience = clean(row.audience, 20);
    if (!id || !name || seen.has(id)) continue;
    if (!STYLES.includes(style as MenuStyle)) continue;
    if (!COVERAGES.includes(coverage as PortionCoverage)) continue;
    if (!AUDIENCES.includes(audience as MenuAudience)) continue;
    const items = Array.isArray(row.items)
      ? row.items.slice(0, 24).flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const line = item as Record<string, unknown>;
          const lineName = clean(line.name, 80);
          const quantityPerGuest = perGuest(line.quantityPerGuest);
          if (!lineName || quantityPerGuest <= 0) return [];
          return [{ name: lineName, quantityPerGuest, unitPrice: money(line.unitPrice) }];
        })
      : [];
    if (items.length === 0) continue;
    seen.add(id);
    menus.push({
      id,
      name,
      audience: audience as MenuAudience,
      style: style as MenuStyle,
      coverage: coverage as PortionCoverage,
      guests: guestsOf(row.guests, 20),
      covers: guestsOf(row.covers, 20),
      items,
    });
  }
  return menus;
}

function scaledQuantity(perGuestAmount: number, guests: number, pastPerGuest: number | null): { quantity: number; raised: boolean; percent: number } {
  const base = Math.min(99, Math.max(1, Math.round(perGuestAmount * guests)));
  if (pastPerGuest == null || pastPerGuest < perGuestAmount * 1.12) return { quantity: base, raised: false, percent: 0 };
  const ratio = pastPerGuest / perGuestAmount;
  const quantity = Math.min(99, Math.max(base, Math.round(base * (1 + (ratio - 1) * 0.65))));
  return { quantity, raised: quantity > base, percent: Math.round((ratio - 1) * 100) };
}

/** Picks one saved menu for each style, scales it to the guest count, and raises lines that corporate past orders repeat. */
export function selectSuggestedMenus(input: {
  menus: SuggestedMenuTemplate[];
  audience: "normal" | "corporate";
  guests: number;
  pastLines?: PastMenuLine[];
}): SelectedSuggestedMenu[] {
  const guests = guestsOf(input.guests, 20);
  const past = input.audience === "corporate" ? (input.pastLines ?? []) : [];
  const pastByName = new Map(past.map((line) => [line.name.trim().toLowerCase(), line]));
  const suitable = input.menus.filter((menu) => menu.audience === input.audience || menu.audience === "both");
  const chosen: SelectedSuggestedMenu[] = [];
  for (const style of STYLES) {
    const matches = suitable.filter((menu) => menu.style === style);
    if (matches.length === 0) continue;
    const ranked = matches
      .map((menu) => {
        const overlap = menu.items.filter((item) => {
          const stat = pastByName.get(item.name.trim().toLowerCase());
          return stat && stat.orderCount >= 2;
        }).length;
        const gap = Math.abs(menu.guests - guests) + Math.abs(menu.covers - guests) * 0.25;
        return { menu, score: overlap * 10 - gap };
      })
      .sort((a, b) => b.score - a.score || a.menu.name.localeCompare(b.menu.name, "en-GB"));
    const menu = ranked[0].menu;
    const notes: string[] = [];
    const items = menu.items.map((item) => {
      const stat = pastByName.get(item.name.trim().toLowerCase()) ?? null;
      const pastPerGuest = stat && stat.orderCount >= 2 ? stat.quantityPerGuest : null;
      const scaled = scaledQuantity(item.quantityPerGuest, guests, pastPerGuest);
      if (scaled.raised && stat) notes.push(`${item.name} raised`);
      const reason = scaled.raised && stat
        ? `${item.name} is ${item.quantityPerGuest} per guest on ${menu.name}. It averaged higher on ${stat.orderCount} of ${stat.orderTotal} past orders, so the quantity was raised by about ${scaled.percent}%.`
        : `${item.name} is ${item.quantityPerGuest} per guest on ${menu.name}, which scales to ${scaled.quantity} for ${guests} people.`;
      return { name: item.name, quantity: scaled.quantity, unitPrice: item.unitPrice, reason };
    });
    chosen.push({
      id: menu.id,
      name: menu.name,
      style: menu.style,
      coverage: menu.coverage,
      tier: styleTier(menu.style),
      items,
      note: notes.length > 0 ? `Past orders shifted ${menu.name}: ${notes.slice(0, 4).join(", ")}.` : "",
    });
  }
  return chosen;
}
