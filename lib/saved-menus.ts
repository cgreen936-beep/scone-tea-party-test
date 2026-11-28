"use client";

import { useSyncExternalStore } from "react";
import type { MenuTierId } from "@/lib/corporate-portal";

const STORAGE_KEY = "scone-sarah-saved-menus";
const EMPTY: SavedMenu[] = [];

export interface SavedMenuLine {
  name: string;
  quantity: number;
  catalogItemId: string;
  unitPrice: number;
}

export interface SavedMenu {
  id: string;
  name: string;
  tier: MenuTierId;
  covers: number;
  lines: SavedMenuLine[];
}

let presented: SavedMenu[] = EMPTY;
let presentedRaw = "[]";
let cached: SavedMenu[] = EMPTY;
let cachedRaw: string | null = null;
const listeners = new Set<() => void>();

const TIER_RANK: Record<MenuTierId, number> = { basic: 0, standard: 1, deluxe: 2 };

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function optionRank(name: string): number {
  if (!/ option \d+$/.test(name)) return 1;
  return Number(name.match(/ option (\d+)$/)?.[1] ?? 99);
}

export function nextSavedMenuName(tierLabel: string, covers: number, menus: SavedMenu[]): string {
  const base = `${tierLabel} x ${covers}`;
  const names = new Set(menus.map((menu) => menu.name));
  if (!names.has(base)) return base;
  let option = 2;
  while (names.has(`${base} option ${option}`)) option += 1;
  return `${base} option ${option}`;
}

export function orderedSavedMenus(menus: SavedMenu[]): SavedMenu[] {
  return [...menus].sort(
    (a, b) =>
      TIER_RANK[a.tier] - TIER_RANK[b.tier] ||
      a.covers - b.covers ||
      optionRank(a.name) - optionRank(b.name) ||
      a.name.localeCompare(b.name, "en-GB"),
  );
}

function menusFrom(value: unknown): SavedMenu[] {
  if (!Array.isArray(value)) return EMPTY;
  const rows: SavedMenu[] = [];
  for (const entry of value.slice(0, 40)) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const tier = text(row.tier, 20);
    if (tier !== "basic" && tier !== "standard" && tier !== "deluxe") continue;
    const covers = typeof row.covers === "number" && row.covers > 0 ? Math.round(row.covers) : 0;
    const name = text(row.name, 80);
    const id = text(row.id, 80);
    if (!covers || !name || !id) continue;
    const lines = Array.isArray(row.lines)
      ? row.lines.slice(0, 24).flatMap((line) => {
          if (!line || typeof line !== "object") return [];
          const item = line as Record<string, unknown>;
          const lineName = text(item.name, 80);
          const quantity = typeof item.quantity === "number" && item.quantity > 0 ? Math.min(99, Math.round(item.quantity)) : 0;
          const unitPrice = typeof item.unitPrice === "number" && item.unitPrice >= 0 ? item.unitPrice : 0;
          if (!lineName || quantity <= 0) return [];
          return [{ name: lineName, quantity, catalogItemId: text(item.catalogItemId, 80), unitPrice }];
        })
      : [];
    if (lines.length === 0) continue;
    rows.push({ id, name, tier, covers, lines });
  }
  return orderedSavedMenus(rows);
}

function present(stored: SavedMenu[]): SavedMenu[] {
  const raw = JSON.stringify(stored);
  if (raw === presentedRaw) return presented;
  presented = stored;
  presentedRaw = raw;
  return presented;
}

function readStored(): SavedMenu[] {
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
    cached = menusFrom(JSON.parse(raw) as unknown);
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

function write(next: SavedMenu[]) {
  const ordered = orderedSavedMenus(next);
  cached = ordered;
  const raw = JSON.stringify(ordered);
  cachedRaw = raw;
  presented = ordered;
  presentedRaw = raw;
  try {
    window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    // The in-memory copy still applies for this tab when storage is blocked.
  }
  listeners.forEach((listener) => listener());
}

export function useSavedMenus(): SavedMenu[] {
  return useSyncExternalStore(subscribe, () => present(readStored()), () => EMPTY);
}

export function saveSavedMenu(menu: SavedMenu) {
  const parsed = menusFrom([menu, ...readStored()]);
  write(parsed);
}
