import { parseExtraIngredients, parseIngredientProfiles, type IngredientProfile } from "@/lib/ingredient-book";
import type { CatalogueItem } from "@/lib/costing";

export interface IngredientDeskState {
  stock: Record<string, number>;
  catalogueCosts: Record<string, number>;
  ingredientProfiles: Record<string, IngredientProfile>;
  extraIngredients: CatalogueItem[];
  confirmedIngredients: Record<string, true>;
}

export function emptyIngredientDeskState(): IngredientDeskState {
  return {
    stock: {},
    catalogueCosts: {},
    ingredientProfiles: {},
    extraIngredients: [],
    confirmedIngredients: {},
  };
}

function numberRecord(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const next: Record<string, number> = {};
  for (const [key, amount] of Object.entries(value).slice(0, 800)) {
    if (!key.trim() || typeof amount !== "number" || !Number.isFinite(amount)) continue;
    next[key.trim()] = Math.round(amount * 1000) / 1000;
  }
  return next;
}

function flagRecord(value: unknown): Record<string, true> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const next: Record<string, true> = {};
  for (const [key, flag] of Object.entries(value).slice(0, 800)) {
    if (flag === true && key.trim()) next[key.trim()] = true;
  }
  return next;
}

export function parseIngredientDeskState(value: unknown): IngredientDeskState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  return {
    stock: numberRecord(row.stock),
    catalogueCosts: numberRecord(row.catalogueCosts),
    ingredientProfiles: parseIngredientProfiles(row.ingredientProfiles),
    extraIngredients: parseExtraIngredients(row.extraIngredients),
    confirmedIngredients: flagRecord(row.confirmedIngredients),
  };
}

export function ingredientDeskHasEdits(state: IngredientDeskState): boolean {
  return (
    Object.keys(state.stock).length > 0 ||
    Object.keys(state.catalogueCosts).length > 0 ||
    Object.keys(state.ingredientProfiles).length > 0 ||
    state.extraIngredients.length > 0 ||
    Object.keys(state.confirmedIngredients).length > 0
  );
}
