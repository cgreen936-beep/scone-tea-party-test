"use client";

import { getDeskEdits, updateDeskEdits } from "@/lib/desk-persistence";
import {
  ingredientDeskHasEdits,
  parseIngredientDeskState,
  type IngredientDeskState,
} from "@/lib/ingredient-desk-state";

const STORAGE_KEY = "scone-sarah-desk-edits";

export function ingredientDeskPayload(): IngredientDeskState {
  const edits = getDeskEdits();
  return {
    stock: edits.stock,
    catalogueCosts: edits.catalogueCosts,
    ingredientProfiles: edits.ingredientProfiles,
    extraIngredients: edits.extraIngredients,
    confirmedIngredients: edits.confirmedIngredients ?? {},
  };
}

function browserHasIngredientEdits(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    return ingredientDeskHasEdits(parseIngredientDeskState(JSON.parse(raw) as unknown) ?? {
      stock: {},
      catalogueCosts: {},
      ingredientProfiles: {},
      extraIngredients: [],
      confirmedIngredients: {},
    });
  } catch {
    return false;
  }
}

export function applyIngredientDeskState(state: IngredientDeskState) {
  updateDeskEdits((edits) => ({
    ...edits,
    stock: state.stock,
    catalogueCosts: state.catalogueCosts,
    ingredientProfiles: state.ingredientProfiles,
    extraIngredients: state.extraIngredients,
    confirmedIngredients: state.confirmedIngredients,
  }));
}

/** Sends the browser copy to the ingredient file when this server can write it. */
export async function syncIngredientDesk(): Promise<"file" | "memory" | "browser"> {
  try {
    const response = await fetch("/api/ingredient-desk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ingredientDeskPayload()),
    });
    if (!response.ok) return "browser";
    const body = (await response.json()) as { where?: string };
    return body.where === "file" ? "file" : "memory";
  } catch {
    return "browser";
  }
}

export function ingredientSaveNote(where: "file" | "memory" | "browser", name: string): string {
  if (where === "file") return `Saved ${name} in this browser and in the ingredient file.`;
  return `Saved ${name} in this browser. Export ingredient save if you need a copy after a redeploy.`;
}

/** Keeps a saved file when this browser has no ingredient edits yet. Does not replace a browser copy. */
export async function restoreIngredientDeskIfEmpty(): Promise<void> {
  if (browserHasIngredientEdits()) {
    await syncIngredientDesk();
    return;
  }
  try {
    const response = await fetch("/api/ingredient-desk");
    if (!response.ok) return;
    const body = (await response.json()) as { state?: unknown };
    const state = parseIngredientDeskState(body.state);
    if (!state || !ingredientDeskHasEdits(state)) return;
    applyIngredientDeskState(state);
  } catch {
    /* The browser copy stays in place when the ingredient file cannot be read. */
  }
}
