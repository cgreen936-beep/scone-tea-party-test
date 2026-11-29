import { packPriceFor } from "@/lib/corporate-accounts";
import { seedCatalogue, seedRecipes, type CatalogueItem } from "@/lib/costing";
import { applyIngredientBook } from "@/lib/ingredient-book";
import type { IngredientProfile } from "@/lib/ingredient-book";
import { mergeMorrisonsCatalogue } from "@/lib/morrisons-import";
import type { IngredientDeskState } from "@/lib/ingredient-desk-state";

export interface IngredientDeskCounts {
  stock: number;
  prices: number;
  profiles: number;
  extras: number;
  confirmed: number;
  recipes: number;
}

function stockKey(item: { name: string; packLabel: string }): string {
  return `${item.name}|${item.packLabel}`;
}

function applyCosts(seed: CatalogueItem[], costs: Record<string, number>): CatalogueItem[] {
  return seed.map((item) => {
    const cost = costs[item.id];
    return cost === undefined ? item : { ...item, cost };
  });
}

export function ingredientDeskCounts(state: IngredientDeskState): IngredientDeskCounts {
  return {
    stock: Object.keys(state.stock).length,
    prices: Object.keys(state.catalogueCosts).length,
    profiles: Object.keys(state.ingredientProfiles).length,
    extras: state.extraIngredients.length,
    confirmed: Object.keys(state.confirmedIngredients).length,
    recipes: state.recipes.length,
  };
}

/** Fills the saved desk row with the seeded menu, ingredients, prices, and any stock level not already saved. */
export function completeIngredientDesk(state: IngredientDeskState, imported: CatalogueItem[] = []): IngredientDeskState {
  const seeded = mergeMorrisonsCatalogue(seedCatalogue(packPriceFor), imported);
  const seedIds = new Set(seeded.map((item) => item.id));
  const current = applyCosts(
    applyIngredientBook(seeded, state.ingredientProfiles, state.extraIngredients),
    state.catalogueCosts,
  );
  const profiles: Record<string, IngredientProfile> = {};
  const costs: Record<string, number> = {};
  const extras: CatalogueItem[] = [];
  const stock = { ...state.stock };
  for (const item of current) {
    const key = stockKey(item);
    if (typeof stock[key] !== "number") stock[key] = 0;
    costs[item.id] = item.cost;
    if (!seedIds.has(item.id)) {
      extras.push(item);
      continue;
    }
    profiles[item.id] = {
      name: item.name,
      supplier: item.supplier,
      shoppingUrl: item.morrisonsUrl,
      unit: item.unit,
      packSize: item.packSize,
      packLabel: item.packLabel,
    };
  }
  return {
    stock,
    catalogueCosts: costs,
    ingredientProfiles: profiles,
    extraIngredients: extras,
    confirmedIngredients: state.confirmedIngredients,
    recipes: state.recipes.length > 0 ? state.recipes : seedRecipes(),
  };
}
