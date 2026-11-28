"use client";

import { useSyncExternalStore } from "react";
import { suggestIngredients, type IngredientIdea } from "@/lib/ingredient-ideas";

const KEY = "scone-sarah-ingredient-ideas";
const EMPTY: Record<string, IngredientIdea[]> = {};
let cacheRaw = "";
let cacheValue: Record<string, IngredientIdea[]> = EMPTY;
const listeners = new Set<() => void>();

function read(): Record<string, IngredientIdea[]> {
  if (typeof window === "undefined") return EMPTY;
  const raw = window.localStorage.getItem(KEY) ?? "";
  if (raw === cacheRaw) return cacheValue;
  cacheRaw = raw;
  if (!raw) {
    cacheValue = EMPTY;
    return cacheValue;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") {
      cacheValue = EMPTY;
      return cacheValue;
    }
    const next: Record<string, IngredientIdea[]> = {};
    for (const [id, rows] of Object.entries(parsed).slice(0, 80)) {
      if (!Array.isArray(rows)) continue;
      next[id] = rows.slice(0, 12).flatMap((row) => {
        if (!row || typeof row !== "object") return [];
        const record = row as { name?: unknown; quantity?: unknown; unit?: unknown };
        const name = typeof record.name === "string" ? record.name.trim().slice(0, 80) : "";
        const quantity = Number(record.quantity);
        const unit = record.unit === "ml" || record.unit === "units" ? record.unit : "g";
        if (!name || !Number.isFinite(quantity)) return [];
        return [{ name, quantity: Math.min(5000, Math.max(0, quantity)), unit }];
      });
    }
    cacheValue = next;
  } catch {
    cacheValue = EMPTY;
  }
  return cacheValue;
}

function publish(next: Record<string, IngredientIdea[]>) {
  cacheValue = next;
  cacheRaw = JSON.stringify(next);
  if (Object.keys(next).length === 0) window.localStorage.removeItem(KEY);
  else window.localStorage.setItem(KEY, cacheRaw);
  listeners.forEach((listener) => listener());
}

export function useIngredientIdeas(): Record<string, IngredientIdea[]> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === KEY) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    read,
    () => EMPTY,
  );
}

export function ideasFor(saved: Record<string, IngredientIdea[]>, itemId: string, itemName: string): IngredientIdea[] {
  return saved[itemId] ?? suggestIngredients(itemName);
}

export function saveIdeas(itemId: string, rows: IngredientIdea[]) {
  const current = read();
  publish({ ...current, [itemId]: rows });
}
