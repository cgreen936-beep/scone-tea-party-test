"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_MILEAGE_RATE } from "@/lib/delivery-time";

const RATE_KEY = "scone-sarah-mileage-rate";
const MILES_KEY = "scone-sarah-mile-overrides";

export interface MileageSettings {
  rate: number;
  overrides: Record<string, number>;
}

const INITIAL: MileageSettings = { rate: DEFAULT_MILEAGE_RATE, overrides: {} };

let current = INITIAL;
let cachedRate = "";
let cachedMiles = "";
const listeners = new Set<() => void>();

function clampRate(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_MILEAGE_RATE;
  return Math.round(Math.min(5, Math.max(0.05, value)) * 100) / 100;
}

function read(): MileageSettings {
  if (typeof window === "undefined") return INITIAL;
  let rateRaw = "";
  let milesRaw = "";
  try {
    rateRaw = window.localStorage.getItem(RATE_KEY) ?? "";
    milesRaw = window.localStorage.getItem(MILES_KEY) ?? "";
  } catch {
    return current;
  }
  if (rateRaw === cachedRate && milesRaw === cachedMiles) return current;
  cachedRate = rateRaw;
  cachedMiles = milesRaw;
  const rate = rateRaw ? clampRate(Number(rateRaw)) : DEFAULT_MILEAGE_RATE;
  let overrides: Record<string, number> = {};
  if (milesRaw) {
    try {
      const parsed: unknown = JSON.parse(milesRaw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [date, value] of Object.entries(parsed).slice(0, 400)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 500) continue;
          overrides[date] = Math.round(value * 10) / 10;
        }
      }
    } catch {
      overrides = {};
    }
  }
  const sameRate = rate === current.rate;
  const sameMiles = JSON.stringify(overrides) === JSON.stringify(current.overrides);
  if (sameRate && sameMiles) return current;
  current = { rate, overrides };
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key && event.key !== RATE_KEY && event.key !== MILES_KEY) return;
    cachedRate = "\u0000";
    cachedMiles = "\u0000";
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function publish(next: MileageSettings) {
  current = next;
  cachedRate = String(next.rate);
  cachedMiles = JSON.stringify(next.overrides);
  try {
    window.localStorage.setItem(RATE_KEY, cachedRate);
    window.localStorage.setItem(MILES_KEY, cachedMiles);
  } catch {
    // The in-memory rate still applies for this tab when storage is blocked.
  }
  listeners.forEach((listener) => listener());
}

export function useMileageSettings(): MileageSettings {
  return useSyncExternalStore(subscribe, read, () => INITIAL);
}

export function setMileageRate(rate: number) {
  publish({ ...read(), rate: clampRate(rate) });
}

export function setMileOverride(date: string, miles: number | null) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const overrides = { ...read().overrides };
  if (miles === null || !Number.isFinite(miles) || miles < 0) delete overrides[date];
  else overrides[date] = Math.round(Math.min(500, miles) * 10) / 10;
  publish({ ...read(), overrides });
}
