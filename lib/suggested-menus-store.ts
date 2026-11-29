"use client";

import { useSyncExternalStore } from "react";
import { parseSuggestedMenus, type SuggestedMenuTemplate } from "@/lib/suggested-menus";

const STORAGE_KEY = "scone-sarah-suggested-menus";
const EMPTY: SuggestedMenuTemplate[] = [];

let cached: SuggestedMenuTemplate[] = EMPTY;
let cachedRaw: string | null = null;
const listeners = new Set<() => void>();

function readStored(): SuggestedMenuTemplate[] {
  if (typeof window === "undefined") return EMPTY;
  let raw = "";
  try {
    raw = window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return cached;
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  if (!raw) {
    cached = EMPTY;
    return EMPTY;
  }
  try {
    cached = parseSuggestedMenus(JSON.parse(raw) as unknown);
    return cached;
  } catch {
    cached = EMPTY;
    return EMPTY;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key && event.key !== STORAGE_KEY) return;
    cachedRaw = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function replaceSuggestedMenus(menus: SuggestedMenuTemplate[]) {
  const next = parseSuggestedMenus(menus);
  cached = next;
  const raw = JSON.stringify(next);
  cachedRaw = raw;
  try {
    if (next.length === 0) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    /* The in-memory copy still applies for this tab when storage is blocked. */
  }
  listeners.forEach((listener) => listener());
}

export function useSuggestedMenus(): SuggestedMenuTemplate[] {
  return useSyncExternalStore(subscribe, readStored, () => EMPTY);
}

async function postMenus(menus: SuggestedMenuTemplate[]): Promise<{ message: string; tone: "database" | "local" }> {
  const response = await fetch("/api/desk/suggested-menus", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ menus }),
  });
  const body = await response.json().catch(() => ({})) as { saved?: number; error?: string; where?: string };
  if (!response.ok || body.where !== "database" || body.error) {
    return {
      message: typeof body.error === "string" && body.error ? body.error : `The server returned HTTP ${response.status}. Nothing was stored in Supabase.`,
      tone: "local",
    };
  }
  const saved = typeof body.saved === "number" ? body.saved : menus.length;
  return { message: `Saved ${saved} suggested ${saved === 1 ? "menu" : "menus"} to Supabase.`, tone: "database" };
}

export async function pushSuggestedMenus(menus: SuggestedMenuTemplate[]): Promise<{ message: string; tone: "database" | "local" }> {
  const next = parseSuggestedMenus(menus);
  replaceSuggestedMenus(next);
  try {
    return await postMenus(next);
  } catch {
    return { message: "The server could not be reached. Suggested menus stay in this browser.", tone: "local" };
  }
}

export async function syncSuggestedMenus(): Promise<{ message: string; tone: "database" | "local" }> {
  const local = readStored();
  try {
    if (local.length === 0) {
      const response = await fetch("/api/desk/suggested-menus");
      const body = await response.json().catch(() => ({})) as { menus?: unknown; error?: string; where?: string };
      const remote = parseSuggestedMenus(body.menus);
      if (remote.length > 0) replaceSuggestedMenus(remote);
      if (!response.ok || (typeof body.error === "string" && body.error && body.where !== "database")) {
        return { message: typeof body.error === "string" && body.error ? body.error : "Suggested menus stay in this browser.", tone: "local" };
      }
      return remote.length > 0
        ? { message: `Loaded ${remote.length} suggested ${remote.length === 1 ? "menu" : "menus"} from the database.`, tone: "database" }
        : { message: "No suggested menus are saved yet.", tone: "local" };
    }
    return await postMenus(local);
  } catch {
    return { message: "The server could not be reached. Suggested menus stay in this browser.", tone: "local" };
  }
}
