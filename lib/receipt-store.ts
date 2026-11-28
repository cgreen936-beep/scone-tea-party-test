"use client";

import { useSyncExternalStore } from "react";

const KEY = "scone-sarah-receipts";

export interface StoredReceipt {
  id: string;
  merchant: string;
  date: string;
  amount: number;
  place: string;
  reason: string;
  confirmed: boolean;
  extraId?: string;
  overheadId?: string;
  previousMonthly?: number;
  image: string;
}

const EMPTY: StoredReceipt[] = [];
let cacheRaw = "";
let cacheValue: StoredReceipt[] = EMPTY;
const listeners = new Set<() => void>();

function cleanText(value: unknown, limit: number): string {
  return typeof value === "string" ? value.replace(/[—–]/g, " ").trim().slice(0, limit) : "";
}

function fromRow(row: unknown): StoredReceipt | null {
  if (!row || typeof row !== "object") return null;
  const record = row as Partial<StoredReceipt>;
  const id = cleanText(record.id, 40);
  const amount = Number(record.amount);
  if (!id || !Number.isFinite(amount)) return null;
  return {
    id,
    merchant: cleanText(record.merchant, 80) || "Receipt",
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(record.date ?? "")) ? String(record.date) : "",
    amount: Math.round(Math.max(0, amount) * 100) / 100,
    place: cleanText(record.place, 40) || "extra:other",
    reason: cleanText(record.reason, 240),
    confirmed: record.confirmed === true,
    extraId: cleanText(record.extraId, 40) || undefined,
    overheadId: cleanText(record.overheadId, 40) || undefined,
    previousMonthly: Number.isFinite(Number(record.previousMonthly)) ? Number(record.previousMonthly) : undefined,
    image: typeof record.image === "string" && record.image.startsWith("data:image/") ? record.image.slice(0, 220000) : "",
  };
}

function read(): StoredReceipt[] {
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
    cacheValue = Array.isArray(parsed) ? parsed.slice(0, 20).flatMap((row) => {
      const receipt = fromRow(row);
      return receipt ? [receipt] : [];
    }) : EMPTY;
  } catch {
    cacheValue = EMPTY;
  }
  return cacheValue;
}

function publish(next: StoredReceipt[]) {
  cacheValue = next;
  cacheRaw = JSON.stringify(next);
  try {
    if (next.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, cacheRaw);
  } catch {
    cacheValue = next.map((receipt) => ({ ...receipt, image: "" }));
    cacheRaw = JSON.stringify(cacheValue);
    try {
      window.localStorage.setItem(KEY, cacheRaw);
    } catch {
      /* The list stays in memory for this tab. */
    }
  }
  listeners.forEach((listener) => listener());
}

export function useReceipts(): StoredReceipt[] {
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

export function saveReceipt(input: Omit<StoredReceipt, "id" | "confirmed">): StoredReceipt {
  const current = read();
  const nextNumber = current.reduce((max, receipt) => Math.max(max, Number(receipt.id.replace(/\D/g, "")) || 0), 0) + 1;
  const receipt: StoredReceipt = { ...input, id: `receipt-${nextNumber}`, confirmed: false, image: input.image.slice(0, 220000) };
  publish([receipt, ...current].slice(0, 20));
  return receipt;
}

export function updateReceipt(id: string, patch: Partial<StoredReceipt>) {
  publish(read().map((receipt) => (receipt.id === id ? { ...receipt, ...patch, id: receipt.id } : receipt)));
}
