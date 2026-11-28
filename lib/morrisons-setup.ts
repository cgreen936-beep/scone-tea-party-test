"use client";

import { useSyncExternalStore } from "react";

const KEY = "scone-sarah-morrisons-setup";

export interface MorrisonsSetup {
  done: boolean;
  preferSearch: boolean;
  packNote: string;
}

const DEFAULT_SETUP: MorrisonsSetup = { done: false, preferSearch: false, packNote: "" };
let cacheRaw = "";
let cacheValue = DEFAULT_SETUP;
const listeners = new Set<() => void>();

function read(): MorrisonsSetup {
  if (typeof window === "undefined") return DEFAULT_SETUP;
  const raw = window.localStorage.getItem(KEY) ?? "";
  if (raw === cacheRaw) return cacheValue;
  cacheRaw = raw;
  if (!raw) {
    cacheValue = DEFAULT_SETUP;
    return cacheValue;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<MorrisonsSetup>;
    cacheValue = {
      done: parsed.done === true,
      preferSearch: parsed.preferSearch === true,
      packNote: typeof parsed.packNote === "string" ? parsed.packNote.slice(0, 160) : "",
    };
  } catch {
    cacheValue = DEFAULT_SETUP;
  }
  return cacheValue;
}

function publish(next: MorrisonsSetup) {
  cacheValue = next;
  cacheRaw = JSON.stringify(next);
  window.localStorage.setItem(KEY, cacheRaw);
  listeners.forEach((listener) => listener());
}

export function useMorrisonsSetup(): MorrisonsSetup {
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
    () => DEFAULT_SETUP,
  );
}

export function saveMorrisonsSetup(next: MorrisonsSetup) {
  publish(next);
}
