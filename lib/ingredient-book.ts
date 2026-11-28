import type { CatalogueItem, SupplyUnit } from "@/lib/costing";

const UNITS: SupplyUnit[] = ["g", "ml", "loaves", "units"];

export interface IngredientProfile {
  name?: string;
  supplier?: string;
  shoppingUrl?: string;
  unit?: SupplyUnit;
  packSize?: number;
  packLabel?: string;
}

function cleanText(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function isUnit(value: string): value is SupplyUnit {
  return UNITS.includes(value as SupplyUnit);
}

export function emptyIngredientBook(): { profiles: Record<string, IngredientProfile>; extras: CatalogueItem[] } {
  return { profiles: {}, extras: [] };
}

export function parseIngredientProfiles(value: unknown): Record<string, IngredientProfile> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const next: Record<string, IngredientProfile> = {};
  for (const [id, raw] of Object.entries(value).slice(0, 400)) {
    if (!id.trim() || !raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const row = raw as IngredientProfile;
    const profile: IngredientProfile = {};
    const name = cleanText(row.name, 80);
    const supplier = cleanText(row.supplier, 80);
    const packLabel = cleanText(row.packLabel, 80);
    const unit = cleanText(row.unit, 12);
    if (name) profile.name = name;
    if (supplier) profile.supplier = supplier;
    if (typeof row.shoppingUrl === "string") profile.shoppingUrl = cleanText(row.shoppingUrl, 500);
    if (packLabel) profile.packLabel = packLabel;
    if (isUnit(unit)) profile.unit = unit;
    if (typeof row.packSize === "number" && Number.isFinite(row.packSize) && row.packSize > 0) {
      profile.packSize = Math.round(row.packSize * 1000) / 1000;
    }
    if (Object.keys(profile).length > 0) next[id.trim()] = profile;
  }
  return next;
}

function parseExtra(value: unknown): CatalogueItem | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as CatalogueItem;
  const id = cleanText(row.id, 80);
  const name = cleanText(row.name, 80);
  if (!id || !name) return null;
  const supplier = cleanText(row.supplier, 80) || "Other supplier";
  const unitText = cleanText(row.unit, 12);
  const packLabel = cleanText(row.packLabel, 80) || name;
  const packSize = typeof row.packSize === "number" && row.packSize > 0 ? row.packSize : 1;
  const cost = typeof row.cost === "number" && Number.isFinite(row.cost) ? row.cost : 0;
  const shoppingUrl = cleanText(row.morrisonsUrl, 500);
  return {
    id,
    name,
    channel: row.channel === "morrisons" || /morrison/i.test(supplier) ? "morrisons" : "other",
    supplier,
    unit: isUnit(unitText) ? unitText : "units",
    packSize,
    packLabel,
    cost,
    morrisonsUrl: shoppingUrl,
  };
}

export function parseExtraIngredients(value: unknown): CatalogueItem[] {
  if (!Array.isArray(value)) return [];
  const items: CatalogueItem[] = [];
  const seen = new Set<string>();
  for (const entry of value.slice(0, 200)) {
    const item = parseExtra(entry);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  return items;
}

export function applyIngredientBook(
  seed: CatalogueItem[],
  profiles: Record<string, IngredientProfile>,
  extras: CatalogueItem[],
): CatalogueItem[] {
  const used = new Set<string>();
  const items = seed.map((item) => {
    used.add(item.id);
    const profile = profiles[item.id];
    if (!profile) return item;
    const supplier = profile.supplier?.trim() || item.supplier;
    return {
      ...item,
      name: profile.name?.trim() || item.name,
      supplier,
      channel: /morrison/i.test(supplier) ? "morrisons" : profile.supplier ? "other" : item.channel,
      unit: profile.unit ?? item.unit,
      packSize: profile.packSize && profile.packSize > 0 ? profile.packSize : item.packSize,
      packLabel: profile.packLabel?.trim() || item.packLabel,
      morrisonsUrl: profile.shoppingUrl !== undefined ? profile.shoppingUrl : item.morrisonsUrl,
    };
  });
  for (const extra of extras) {
    if (used.has(extra.id)) continue;
    used.add(extra.id);
    items.push(extra);
  }
  return items.sort((a, b) => a.name.localeCompare(b.name, "en-GB") || a.packLabel.localeCompare(b.packLabel, "en-GB"));
}

export function diffIngredientBook(seed: CatalogueItem[], next: CatalogueItem[]): {
  costs: Record<string, number>;
  profiles: Record<string, IngredientProfile>;
  extras: CatalogueItem[];
} {
  const seedById = new Map(seed.map((item) => [item.id, item]));
  const costs: Record<string, number> = {};
  const profiles: Record<string, IngredientProfile> = {};
  const extras: CatalogueItem[] = [];
  for (const item of next) {
    const base = seedById.get(item.id);
    if (!base) {
      extras.push(item);
      if (item.cost !== 0) costs[item.id] = item.cost;
      continue;
    }
    if (Math.abs(base.cost - item.cost) > 0.0001) costs[item.id] = item.cost;
    const profile: IngredientProfile = {};
    if (item.name !== base.name) profile.name = item.name;
    if (item.supplier !== base.supplier) profile.supplier = item.supplier;
    if (item.morrisonsUrl !== base.morrisonsUrl) profile.shoppingUrl = item.morrisonsUrl;
    if (item.unit !== base.unit) profile.unit = item.unit;
    if (item.packSize !== base.packSize) profile.packSize = item.packSize;
    if (item.packLabel !== base.packLabel) profile.packLabel = item.packLabel;
    if (Object.keys(profile).length > 0) profiles[item.id] = profile;
  }
  return { costs, profiles, extras };
}
