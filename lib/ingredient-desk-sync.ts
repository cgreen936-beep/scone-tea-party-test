"use client";

import { noteDatabaseError, noteDatabaseSave, noteDatabaseUnreachable, noteLocalSave } from "@/lib/desk-save-status";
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
    recipes: edits.recipes ?? [],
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
      recipes: [],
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
    recipes: state.recipes.length > 0 ? state.recipes : edits.recipes,
  }));
}

function rememberWhere(where: string | undefined, configured: boolean | undefined, error?: string) {
  if (where === "database" && !error) noteDatabaseSave();
  else if (error) noteDatabaseError(error);
  else if (configured) noteDatabaseUnreachable();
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
    const body = await response.json().catch(() => ({})) as { where?: string; configured?: boolean; error?: string };
    if (!response.ok) {
      rememberWhere(body.where, body.configured, body.error || `The server returned HTTP ${response.status}.`);
      return "browser";
    }
    rememberWhere(body.where, body.configured, body.error);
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
export async function restoreIngredientDeskIfEmpty(): Promise<"loaded" | "ready" | "missing"> {
  if (browserHasIngredientEdits()) {
    const where = await syncIngredientDesk();
    return where === "database" ? "ready" : "missing";
  }
  try {
    const response = await fetch("/api/ingredient-desk");
    if (!response.ok) return "missing";
    const body = (await response.json()) as { state?: unknown; where?: string; database?: string };
    const reachable = body.where === "database" || body.database === "ok";
    const state = parseIngredientDeskState(body.state);
    if (state && ingredientDeskHasEdits(state)) {
      applyIngredientDeskState(state);
      if (body.where === "database") return "loaded";
      return reachable ? "ready" : "missing";
    }
    return reachable ? "ready" : "missing";
  } catch {
    return "missing";
  }
}
