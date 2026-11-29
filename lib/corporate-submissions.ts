"use client";

import { useSyncExternalStore } from "react";
import type { OrderLineItem, UnifiedOrder } from "@/lib/mock-data";

const STORAGE_KEY = "scone-corporate-submissions";
const EMPTY: readonly CorporateSubmission[] = Object.freeze([]);

export type CorporateReview = "submitted" | "confirmed";

export interface CorporateSubmission {
  order: UnifiedOrder;
  review: CorporateReview;
  submittedAt: string;
  confirmedAt?: string;
  wixHoldNote?: string;
}

let cached: readonly CorporateSubmission[] = EMPTY;
let cachedRaw: string | null = null;
const listeners = new Set<() => void>();

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function lineItems(value: unknown): OrderLineItem[] | null {
  if (!Array.isArray(value)) return null;
  const lines: OrderLineItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return null;
    const row = entry as Record<string, unknown>;
    if (typeof row.catalogItemId !== "string" || typeof row.name !== "string" || typeof row.quantity !== "number") return null;
    let modifiers: Record<string, string> | undefined;
    if (row.modifiers && typeof row.modifiers === "object" && !Array.isArray(row.modifiers)) {
      const picked = Object.entries(row.modifiers).filter((pair): pair is [string, string] => typeof pair[1] === "string");
      if (picked.length > 0) modifiers = Object.fromEntries(picked);
    }
    lines.push({
      catalogItemId: row.catalogItemId,
      name: row.name,
      variant: text(row.variant),
      quantity: row.quantity,
      unitPrice: typeof row.unitPrice === "number" && Number.isFinite(row.unitPrice) ? row.unitPrice : 0,
      modifiers,
      specialInstructions: text(row.specialInstructions),
    });
  }
  return lines;
}

function asOrder(value: unknown): UnifiedOrder | null {
  if (!value || typeof value !== "object") return null;
  const row = value as UnifiedOrder;
  const lineItemsValue = lineItems(row.lineItems);
  if (!lineItemsValue || typeof row.id !== "string" || typeof row.contactName !== "string") return null;
  if (typeof row.contactEmail !== "string" || typeof row.deliveryDate !== "string" || typeof row.deliveryWindow !== "string") return null;
  return { ...row, lineItems: lineItemsValue, source: "CORPORATE_PORTAL", paymentStatus: row.paymentStatus === "PAID" ? "PAID" : "NOT_PAID" };
}

function asSubmission(value: unknown): CorporateSubmission | null {
  if (!value || typeof value !== "object") return null;
  const row = value as CorporateSubmission;
  const order = asOrder(row.order);
  if (!order || (row.review !== "submitted" && row.review !== "confirmed")) return null;
  if (typeof row.submittedAt !== "string") return null;
  return {
    order,
    review: row.review,
    submittedAt: row.submittedAt,
    confirmedAt: text(row.confirmedAt),
    wixHoldNote: text(row.wixHoldNote),
  };
}

function readStored(): readonly CorporateSubmission[] {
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
    return cached;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      cached = EMPTY;
      return cached;
    }
    const next = parsed.map(asSubmission).filter((entry): entry is CorporateSubmission => Boolean(entry)).slice(0, 40);
    cached = next.length > 0 ? next : EMPTY;
    return cached;
  } catch {
    cached = EMPTY;
    return cached;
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

function write(next: readonly CorporateSubmission[], sync = true) {
  const list = next.slice(0, 40);
  cached = list.length > 0 ? list : EMPTY;
  const raw = JSON.stringify(cached);
  cachedRaw = raw;
  try {
    if (cached.length === 0) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    /* The queue still updates in this tab when storage is blocked. */
  }
  listeners.forEach((listener) => listener());
  if (sync) void import("@/lib/desk-remote-sync").then((mod) => mod.scheduleCorporateSync());
}

/** Server and the hydration render stay empty so saved orders cannot mismatch the HTML. */
export function corporateSubmissionsServer(): readonly CorporateSubmission[] {
  return EMPTY;
}

export function corporateSubmissionsClient(): readonly CorporateSubmission[] {
  return readStored();
}

export function useCorporateSubmissions(): readonly CorporateSubmission[] {
  return useSyncExternalStore(subscribe, corporateSubmissionsClient, corporateSubmissionsServer);
}

export function replaceCorporateSubmissions(value: unknown) {
  if (!Array.isArray(value)) {
    write(EMPTY, false);
    return;
  }
  const next = value.slice(0, 40).flatMap((entry) => {
    const parsed = asSubmission(entry);
    return parsed ? [parsed] : [];
  });
  write(next, false);
}

export function saveCorporateSubmission(order: UnifiedOrder) {
  const submission: CorporateSubmission = {
    order: { ...order, source: "CORPORATE_PORTAL", syncHold: true },
    review: "submitted",
    submittedAt: new Date().toISOString(),
  };
  write([submission, ...readStored().filter((entry) => entry.order.id !== order.id)]);
}

export function confirmCorporateSubmission(id: string): UnifiedOrder | null {
  const current = readStored();
  const found = current.find((entry) => entry.order.id === id && entry.review === "submitted");
  if (!found) return null;
  const order: UnifiedOrder = { ...found.order, syncHold: true };
  write(
    current.map((entry) =>
      entry.order.id === id
        ? { ...entry, order, review: "confirmed" as const, confirmedAt: new Date().toISOString() }
        : entry,
    ),
  );
  return order;
}

/** Records that Commit to Wix was chosen. It does not call Wix. */
export function noteCorporateWixHold(id: string, note: string) {
  const next = readStored().map((entry) =>
    entry.order.id === id && entry.review === "confirmed" ? { ...entry, wixHoldNote: note } : entry,
  );
  write(next);
}
