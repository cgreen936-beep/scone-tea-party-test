import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseSuggestedMenus, type SuggestedMenuTemplate } from "@/lib/suggested-menus";

const FILE = path.join(process.cwd(), "data", "suggested-menus.json");

let memory: SuggestedMenuTemplate[] = [];

export async function readSuggestedMenusFile(): Promise<{ menus: SuggestedMenuTemplate[]; where: "file" | "memory" | "empty" }> {
  try {
    const raw = await readFile(FILE, "utf8");
    const menus = parseSuggestedMenus(JSON.parse(raw) as unknown);
    if (menus.length > 0) return { menus, where: "file" };
  } catch {
    /* The file is missing, or this host cannot read the data folder. */
  }
  return { menus: memory, where: memory.length > 0 ? "memory" : "empty" };
}

export async function saveSuggestedMenusFile(value: unknown): Promise<{ menus: SuggestedMenuTemplate[]; where: "file" | "memory" }> {
  const menus = parseSuggestedMenus(value);
  memory = menus;
  try {
    await mkdir(path.dirname(FILE), { recursive: true });
    await writeFile(FILE, JSON.stringify(menus), "utf8");
    return { menus, where: "file" };
  } catch {
    return { menus, where: "memory" };
  }
}
