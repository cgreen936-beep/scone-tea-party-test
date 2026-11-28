"use client";

import { useSyncExternalStore } from "react";
import { SOLO_SHIFT_MINUTES } from "@/lib/day-workload";

const STORAGE_KEY = "scone-sarah-solo-minutes";

let current = SOLO_SHIFT_MINUTES;
let cachedRaw: string | null = null;
const listeners = new Set<() => void>();

function clamp(value: number): number {
  if (!Number.isFinite(value)) return SOLO_SHIFT_MINUTES;
  return Math.min(14 * 60, Math.max(4 * 60, Math.round(value)));
}

function read(): number {
  if (typeof window === "undefined") return SOLO_SHIFT_MINUTES;
  let raw = "";
  try {
    raw = window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return current;
  }
  if (raw === cachedRaw) return current;
  cachedRaw = raw;
  const parsed = Number(raw);
  current = raw && Number.isFinite(parsed) ? clamp(parsed) : SOLO_SHIFT_MINUTES;
  return current;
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

export function useSoloMinutes(): number {
  return useSyncExternalStore(subscribe, read, () => SOLO_SHIFT_MINUTES);
}

export function setSoloMinutes(minutes: number) {
  const next = clamp(minutes);
  current = next;
  const raw = String(next);
  cachedRaw = raw;
  try {
    window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    // The in-memory shift still applies for this tab when storage is blocked.
  }
  listeners.forEach((listener) => listener());
}
