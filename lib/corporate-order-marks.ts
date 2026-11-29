"use client";

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "scone-corporate-order-marks";
const EMPTY: Readonly<Record<string, OrderMark>> = Object.freeze({});

export interface OrderMark {
  payment?: "PAID" | "UNPAID";
  invoice?: "not-issued" | "issued" | "reissued";
  invoiceId?: string;
  reissueCount?: number;
  dueDate?: string;
  issueDate?: string;
  paidDate?: string;
  wixNote?: string;
}

let cached: Readonly<Record<string, OrderMark>> = EMPTY;
let cachedRaw: string | null = null;
const listeners = new Set<() => void>();

function cleanMark(value: unknown): OrderMark | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as OrderMark;
  const mark: OrderMark = {};
  if (row.payment === "PAID" || row.payment === "UNPAID") mark.payment = row.payment;
  if (row.invoice === "not-issued" || row.invoice === "issued" || row.invoice === "reissued") mark.invoice = row.invoice;
  if (typeof row.invoiceId === "string" && row.invoiceId.trim()) mark.invoiceId = row.invoiceId.trim().slice(0, 40);
  if (typeof row.reissueCount === "number" && Number.isFinite(row.reissueCount)) mark.reissueCount = Math.max(0, Math.round(row.reissueCount));
  if (typeof row.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.dueDate)) mark.dueDate = row.dueDate;
  if (typeof row.issueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.issueDate)) mark.issueDate = row.issueDate;
  if (typeof row.paidDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.paidDate)) mark.paidDate = row.paidDate;
  if (typeof row.wixNote === "string" && row.wixNote.trim()) mark.wixNote = row.wixNote.trim().slice(0, 240);
  return Object.keys(mark).length > 0 ? mark : null;
}

function readStored(): Readonly<Record<string, OrderMark>> {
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
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      cached = EMPTY;
      return cached;
    }
    const next: Record<string, OrderMark> = {};
    for (const [id, value] of Object.entries(parsed).slice(0, 200)) {
      const mark = cleanMark(value);
      if (id.trim() && mark) next[id.trim()] = mark;
    }
    cached = Object.keys(next).length > 0 ? next : EMPTY;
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

function write(next: Readonly<Record<string, OrderMark>>, sync = true) {
  cached = Object.keys(next).length > 0 ? next : EMPTY;
  const raw = JSON.stringify(cached);
  cachedRaw = raw;
  try {
    if (cached === EMPTY) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    /* The marks still update in this tab when storage is blocked. */
  }
  listeners.forEach((listener) => listener());
  if (sync) void import("@/lib/desk-remote-sync").then((mod) => mod.scheduleCorporateSync());
}

/** Server and the hydration render stay empty so saved marks cannot mismatch the HTML. */
export function orderMarksServer(): Readonly<Record<string, OrderMark>> {
  return EMPTY;
}

export function orderMarksClient(): Readonly<Record<string, OrderMark>> {
  return readStored();
}

export function useOrderMarks(): Readonly<Record<string, OrderMark>> {
  return useSyncExternalStore(subscribe, orderMarksClient, orderMarksServer);
}

export function saveOrderMark(id: string, patch: OrderMark) {
  const key = id.trim();
  if (!key) return;
  const current = readStored();
  const merged: OrderMark = { ...current[key], ...patch };
  if ("paidDate" in patch && !patch.paidDate) delete merged.paidDate;
  if ("issueDate" in patch && !patch.issueDate) delete merged.issueDate;
  write({ ...current, [key]: merged });
}

export function replaceOrderMarks(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    write(EMPTY, false);
    return;
  }
  const next: Record<string, OrderMark> = {};
  for (const [id, markValue] of Object.entries(value).slice(0, 200)) {
    const mark = cleanMark(markValue);
    if (id.trim() && mark) next[id.trim()] = mark;
  }
  write(Object.keys(next).length > 0 ? next : EMPTY, false);
}

export function orderMarkFor(id: string): OrderMark | undefined {
  return readStored()[id.trim()];
}

export function setOrderPayment(id: string, payment: "PAID" | "UNPAID", paidDate?: string) {
  saveOrderMark(id, {
    payment,
    paidDate: payment === "PAID" && paidDate && /^\d{4}-\d{2}-\d{2}$/.test(paidDate) ? paidDate : "",
  });
}

export function issueOrderMark(id: string, currentInvoice: "not-issued" | "issued" | "reissued", currentCount: number, currentId: string, dueDate: string, issueDate?: string) {
  const reissue = currentInvoice === "issued" || currentInvoice === "reissued";
  const count = reissue ? currentCount + 1 : 0;
  const patch: OrderMark = {
    invoice: reissue ? "reissued" : "issued",
    invoiceId: currentId || `INV-${id}`.slice(0, 40),
    reissueCount: count,
    dueDate: /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : undefined,
    issueDate: issueDate && /^\d{4}-\d{2}-\d{2}$/.test(issueDate) ? issueDate : undefined,
    payment: reissue ? "UNPAID" : undefined,
  };
  if (reissue) patch.paidDate = "";
  saveOrderMark(id, patch);
}
