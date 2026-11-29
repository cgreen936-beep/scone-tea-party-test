"use client";

import { noteDatabaseSave, noteLocalSave } from "@/lib/desk-save-status";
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

function rememberWhere(where: string | undefined) {
  if (where === "database") noteDatabaseSave();
  else noteLocalSave();
}

/** Sends the browser copy to the database when it is configured, and to the ingredient file otherwise. */
export async function syncIngredientDesk(): Promise<"database" | "file" | "memory" | "browser"> {
  try {
    const response = await fetch("/api/ingredient-desk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(ingredientDeskPayload()),
    });
    if (!response.ok) {
      noteLocalSave();
      return "browser";
    }
    const body = (await response.json()) as { where?: string };
    rememberWhere(body.where);
    if (body.where === "database" || body.where === "file" || body.where === "memory") return body.where;
    return "memory";
  } catch {
    noteLocalSave();
    return "browser";
  }
}

export function ingredientSaveNote(where: "file" | "memory" | "browser", name: string): string {
  if (where === "file") return `Saved ${name} in this browser and in the ingredient file.`;
  return `Saved ${name} in this browser. Export ingredient save if you need a copy after a redeploy.`;
}

/** Keeps a saved file when this browser has no ingredient edits yet. Does not replace a browser copy. */
export async function restoreIngredientDeskIfEmpty(): Promise<boolean> {
  if (browserHasIngredientEdits()) {
    await syncIngredientDesk();
    return false;
  }
  try {
    const response = await fetch("/api/ingredient-desk");
    if (!response.ok) return false;
    const body = (await response.json()) as { state?: unknown; where?: string };
    const state = parseIngredientDeskState(body.state);
    if (!state || !ingredientDeskHasEdits(state)) return false;
    applyIngredientDeskState(state);
    return body.where === "database";
  } catch {
    return false;
  }
}
