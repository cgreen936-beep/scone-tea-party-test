"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_EXTRA_HOURLY, type DayLabourChoice, type ExtraStaffRow } from "@/lib/day-labour";

const STORAGE_KEY = "scone-sarah-day-labour";
const EMPTY_DAYS: Record<string, DayLabourChoice> = {};

let days: Record<string, DayLabourChoice> = EMPTY_DAYS;
let cachedRaw: string | null = null;
const listeners = new Set<() => void>();

function clampHours(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(24, Math.max(0, value)) * 100) / 100;
}

function clampRate(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_EXTRA_HOURLY;
  return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100;
}

function choiceFrom(value: unknown): DayLabourChoice | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const extraStaff: ExtraStaffRow[] = [];
  if (Array.isArray(row.extraStaff)) {
    for (const entry of row.extraStaff.slice(0, 8)) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const id = typeof item.id === "string" ? item.id.trim().slice(0, 40) : "";
      if (!id) continue;
      extraStaff.push({
        id,
        hours: clampHours(typeof item.hours === "number" ? item.hours : 0),
        rate: clampRate(typeof item.rate === "number" ? item.rate : DEFAULT_EXTRA_HOURLY),
      });
    }
  }
  const sarahOpen = typeof row.sarahOpen === "boolean" ? row.sarahOpen : undefined;
  const driverOn = typeof row.driverOn === "boolean" ? row.driverOn : undefined;
  const extraStaffOn = typeof row.extraStaffOn === "boolean" ? row.extraStaffOn : undefined;
  if (sarahOpen === undefined && driverOn === undefined && extraStaffOn === undefined && extraStaff.length === 0) return null;
  return { sarahOpen, driverOn, extraStaffOn, extraStaff };
}

function read(): Record<string, DayLabourChoice> {
  if (typeof window === "undefined") return EMPTY_DAYS;
  let raw = "";
  try {
    raw = window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return days;
  }
  if (raw === cachedRaw) return days;
  cachedRaw = raw;
  if (!raw) {
    days = EMPTY_DAYS;
    return EMPTY_DAYS;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    const next: Record<string, DayLabourChoice> = {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [date, value] of Object.entries(parsed).slice(0, 400)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
        const choice = choiceFrom(value);
        if (choice) next[date] = choice;
      }
    }
    if (JSON.stringify(next) === JSON.stringify(days)) return days;
    days = next;
    return days;
  } catch {
    days = EMPTY_DAYS;
    return EMPTY_DAYS;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key && event.key !== STORAGE_KEY) return;
    cachedRaw = "\u0000";
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function publish(next: Record<string, DayLabourChoice>) {
  days = next;
  cachedRaw = JSON.stringify(next);
  try {
    if (Object.keys(next).length === 0) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, cachedRaw);
  } catch {
    // The in-memory choices still apply for this tab when storage is blocked.
  }
  listeners.forEach((listener) => listener());
}

function patch(date: string, update: (choice: DayLabourChoice) => DayLabourChoice) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const current = read()[date] ?? { extraStaff: [] };
  const nextChoice = update(current);
  const empty =
    nextChoice.sarahOpen === undefined &&
    nextChoice.driverOn === undefined &&
    nextChoice.extraStaffOn === undefined &&
    nextChoice.extraStaff.length === 0;
  const next = { ...read() };
  if (empty) delete next[date];
  else next[date] = nextChoice;
  publish(next);
}

export function useDayLabour(): Record<string, DayLabourChoice> {
  return useSyncExternalStore(subscribe, read, () => EMPTY_DAYS);
}

export function setSarahOpen(date: string, open: boolean) {
  patch(date, (choice) => ({ ...choice, sarahOpen: open }));
}

export function setDriverOn(date: string, on: boolean) {
  patch(date, (choice) => ({ ...choice, driverOn: on }));
}

export function setExtraStaffOn(date: string, on: boolean) {
  patch(date, (choice) => ({ ...choice, extraStaffOn: on, extraStaff: on ? choice.extraStaff : [] }));
}

export function materializeExtraStaff(date: string, hours: number, rate: number) {
  patch(date, (choice) => ({
    ...choice,
    extraStaffOn: true,
    extraStaff: [{ id: "helper-1", hours: clampHours(hours), rate: clampRate(rate) }],
  }));
}

export function addExtraStaff(date: string) {
  patch(date, (choice) => {
    const used = new Set(choice.extraStaff.map((row) => row.id));
    let index = choice.extraStaff.length + 1;
    while (used.has(`extra-${index}`)) index += 1;
    return {
      ...choice,
      extraStaff: [...choice.extraStaff, { id: `extra-${index}`, hours: 1, rate: DEFAULT_EXTRA_HOURLY }],
    };
  });
}

export function updateExtraStaff(date: string, id: string, patchRow: { hours?: number; rate?: number }) {
  patch(date, (choice) => ({
    ...choice,
    extraStaff: choice.extraStaff.map((row) =>
      row.id === id
        ? {
            ...row,
            hours: patchRow.hours === undefined ? row.hours : clampHours(patchRow.hours),
            rate: patchRow.rate === undefined ? row.rate : clampRate(patchRow.rate),
          }
        : row,
    ),
  }));
}

export function removeExtraStaff(date: string, id: string) {
  patch(date, (choice) => ({ ...choice, extraStaff: choice.extraStaff.filter((row) => row.id !== id) }));
}
