import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  emptyIngredientDeskState,
  ingredientDeskHasEdits,
  parseIngredientDeskState,
  type IngredientDeskState,
} from "@/lib/ingredient-desk-state";

const FILE = path.join(process.cwd(), "data", "ingredient-desk-state.json");

let memory: IngredientDeskState = emptyIngredientDeskState();

export async function readIngredientDeskFile(): Promise<{ state: IngredientDeskState; where: "file" | "memory" | "empty" }> {
  try {
    const raw = await readFile(FILE, "utf8");
    const parsed = parseIngredientDeskState(JSON.parse(raw) as unknown);
    if (parsed) return { state: parsed, where: "file" };
  } catch {
    /* The file is missing, or this host cannot read the data folder. */
  }
  return { state: memory, where: ingredientDeskHasEdits(memory) ? "memory" : "empty" };
}

export async function saveIngredientDeskFile(value: unknown): Promise<{ state: IngredientDeskState; where: "file" | "memory" } | null> {
  const parsed = parseIngredientDeskState(value);
  if (!parsed) return null;
  memory = parsed;
  try {
    await mkdir(path.dirname(FILE), { recursive: true });
    await writeFile(FILE, JSON.stringify(parsed), "utf8");
    return { state: parsed, where: "file" };
  } catch {
    return { state: parsed, where: "memory" };
  }
}
