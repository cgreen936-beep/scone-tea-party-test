"use client";

import { useSyncExternalStore } from "react";

export interface DeskSaveStatus {
  message: string;
  tone: "database" | "local";
}

let current: DeskSaveStatus | null = null;
const listeners = new Set<() => void>();

function emit(next: DeskSaveStatus | null) {
  if (next?.message === current?.message && next?.tone === current?.tone) return;
  current = next;
  listeners.forEach((listener) => listener());
}

export function setDeskSaveStatus(message: string, tone: DeskSaveStatus["tone"]) {
  const trimmed = message.trim().slice(0, 420);
  emit(trimmed ? { message: trimmed, tone } : null);
}

export function noteDatabaseSave(loaded = false) {
  setDeskSaveStatus(loaded ? "Loaded saved records from the database." : "Saved to the database.", "database");
}

export function noteLocalSave() {
  setDeskSaveStatus("Saved in this browser. The database is not configured, so this copy stays on this device.", "local");
}

export function noteDatabaseReady() {
  setDeskSaveStatus("The database is ready. Saves are stored there and in this browser.", "database");
}

export function noteDatabaseMissing() {
  setDeskSaveStatus("The database is not configured. Changes stay in this browser.", "local");
}

export function noteDatabaseUnreachable() {
  setDeskSaveStatus("The database could not be reached. This copy stays in this browser.", "local");
}

export function noteDatabaseError(message: string) {
  const trimmed = message.trim().slice(0, 420);
  setDeskSaveStatus(trimmed || "The database did not store this copy.", "local");
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDeskSaveStatus(): DeskSaveStatus | null {
  return useSyncExternalStore(subscribe, () => current, () => null);
}
