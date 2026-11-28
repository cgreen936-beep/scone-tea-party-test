"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_INVOICE_TERMS, type InvoiceTerms } from "@/lib/invoice-view";

const KEY = "scone-sarah-invoice-templates";
export const GENERIC_TERMS_KEY = "__generic__";
const EMPTY: Record<string, InvoiceTerms> = {};

let cacheRaw = "";
let cacheValue: Record<string, InvoiceTerms> = EMPTY;
const listeners = new Set<() => void>();

function clean(value: unknown, limit: number): string {
  return typeof value === "string" ? value.replace(/[—–]/g, " ").trim().slice(0, limit) : "";
}

function companyKey(name: string): string {
  return name.trim().toLowerCase();
}

function read(): Record<string, InvoiceTerms> {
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
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      cacheValue = EMPTY;
      return cacheValue;
    }
    const next: Record<string, InvoiceTerms> = {};
    for (const [key, value] of Object.entries(parsed).slice(0, 40)) {
      if (!value || typeof value !== "object") continue;
      const row = value as Partial<InvoiceTerms>;
      next[companyKey(key)] = {
        footerNotes: clean(row.footerNotes, 500),
        bankDetails: clean(row.bankDetails, 300),
        paymentTerms: clean(row.paymentTerms, 400),
      };
    }
    cacheValue = next;
  } catch {
    cacheValue = EMPTY;
  }
  return cacheValue;
}

function publish(next: Record<string, InvoiceTerms>) {
  cacheValue = next;
  cacheRaw = JSON.stringify(next);
  try {
    if (Object.keys(next).length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, cacheRaw);
  } catch {
    /* The terms stay in memory for this tab. */
  }
  listeners.forEach((listener) => listener());
}

export function useInvoiceTemplates(): Record<string, InvoiceTerms> {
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

export function termsFor(companyName: string, saved: Record<string, InvoiceTerms> = read()): InvoiceTerms {
  const stored = saved[companyKey(companyName)] ?? saved[GENERIC_TERMS_KEY];
  if (!stored) return DEFAULT_INVOICE_TERMS;
  return {
    footerNotes: stored.footerNotes || DEFAULT_INVOICE_TERMS.footerNotes,
    bankDetails: stored.bankDetails,
    paymentTerms: stored.paymentTerms || DEFAULT_INVOICE_TERMS.paymentTerms,
  };
}

export function saveInvoiceTerms(companyName: string, terms: InvoiceTerms) {
  const key = companyKey(companyName);
  if (!key) return;
  const current = read();
  publish({
    ...current,
    [key]: {
      footerNotes: clean(terms.footerNotes, 500),
      bankDetails: clean(terms.bankDetails, 300),
      paymentTerms: clean(terms.paymentTerms, 400),
    },
  });
}
