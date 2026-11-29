"use client";

import { useSyncExternalStore } from "react";

const STORAGE_KEY = "scone-supplier-orders";
const EMPTY: readonly SupplierOrder[] = Object.freeze([]);

export interface SupplierOrderLine {
  stockKey: string;
  name: string;
  unit: string;
  /** Amount added to stock when the order is confirmed arrived, in the ingredient unit. */
  quantity: number;
  packs: number;
}

export interface SupplierOrder {
  id: string;
  supplier: string;
  savedAt: string;
  arrivedAt: string;
  lines: SupplierOrderLine[];
}

let cached: readonly SupplierOrder[] = EMPTY;
let cachedRaw: string | null = null;
const listeners = new Set<() => void>();

function cleanLine(value: unknown): SupplierOrderLine | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as SupplierOrderLine;
  const stockKey = typeof row.stockKey === "string" ? row.stockKey.trim().slice(0, 160) : "";
  const name = typeof row.name === "string" ? row.name.trim().slice(0, 80) : "";
  const unit = typeof row.unit === "string" ? row.unit.trim().slice(0, 12) : "";
  const quantity = typeof row.quantity === "number" && Number.isFinite(row.quantity) ? Math.round(row.quantity * 1000) / 1000 : 0;
  const packs = typeof row.packs === "number" && Number.isFinite(row.packs) ? Math.max(0, Math.round(row.packs)) : 0;
  if (!stockKey || !name || quantity <= 0) return null;
  return { stockKey, name, unit: unit || "units", quantity, packs };
}

function cleanOrder(value: unknown): SupplierOrder | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as SupplierOrder;
  const id = typeof row.id === "string" ? row.id.trim().slice(0, 40) : "";
  const supplier = typeof row.supplier === "string" ? row.supplier.trim().slice(0, 80) : "";
  const savedAt = typeof row.savedAt === "string" && row.savedAt.trim() ? row.savedAt.trim().slice(0, 40) : "";
  const arrivedAt = typeof row.arrivedAt === "string" ? row.arrivedAt.trim().slice(0, 40) : "";
  if (!id || !supplier || !savedAt || !Array.isArray(row.lines)) return null;
  const lines = row.lines.map(cleanLine).filter((line): line is SupplierOrderLine => Boolean(line)).slice(0, 80);
  if (lines.length === 0) return null;
  return { id, supplier, savedAt, arrivedAt, lines };
}

function readStored(): readonly SupplierOrder[] {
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
    const next = parsed.map(cleanOrder).filter((order): order is SupplierOrder => Boolean(order)).slice(0, 40);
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

function write(next: readonly SupplierOrder[]) {
  cached = next.length > 0 ? next : EMPTY;
  const raw = JSON.stringify(cached);
  cachedRaw = raw;
  try {
    if (cached === EMPTY) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    /* The orders still update in this tab when storage is blocked. */
  }
  listeners.forEach((listener) => listener());
}

function sameLines(left: SupplierOrderLine[], right: SupplierOrderLine[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((line, index) => line.stockKey === right[index]?.stockKey && line.quantity === right[index]?.quantity);
}

/** Server and the hydration render stay empty so saved orders cannot mismatch the HTML. */
export function supplierOrdersServer(): readonly SupplierOrder[] {
  return EMPTY;
}

export function supplierOrdersClient(): readonly SupplierOrder[] {
  return readStored();
}

export function useSupplierOrders(): readonly SupplierOrder[] {
  return useSyncExternalStore(subscribe, supplierOrdersClient, supplierOrdersServer);
}

export function recordSupplierOrders(groups: Array<{ supplier: string; lines: SupplierOrderLine[] }>): string {
  const current = [...readStored()];
  const created: string[] = [];
  const skipped: string[] = [];
  for (const group of groups) {
    const supplier = group.supplier.trim().slice(0, 80) || "Other supplier";
    const lines = group.lines.map(cleanLine).filter((line): line is SupplierOrderLine => Boolean(line)).slice(0, 80);
    if (lines.length === 0) continue;
    const duplicate = current.find((order) => !order.arrivedAt && order.supplier === supplier && sameLines(order.lines, lines));
    if (duplicate) {
      skipped.push(supplier);
      continue;
    }
    current.unshift({
      id: `shop-${Date.now().toString(36)}-${created.length + skipped.length}`.slice(0, 40),
      supplier,
      savedAt: new Date().toISOString(),
      arrivedAt: "",
      lines,
    });
    created.push(supplier);
  }
  if (created.length > 0) write(current.slice(0, 40));
  if (created.length === 0 && skipped.length === 0) return "Nothing needs buying, so no supplier order was saved.";
  const saved = created.length > 0 ? `Saved supplier ${created.length === 1 ? "order" : "orders"} for ${created.join(", ")}.` : "";
  const already = skipped.length > 0 ? `${skipped.join(", ")} already has that order waiting to arrive.` : "";
  return [saved, already].filter(Boolean).join(" ");
}

/** Marks the order arrived. Returns null when it was already arrived so stock is not added twice. */
export function markSupplierOrderArrived(id: string): SupplierOrder | null {
  const key = id.trim();
  const current = readStored();
  const order = current.find((item) => item.id === key);
  if (!order || order.arrivedAt) return null;
  const arrived: SupplierOrder = { ...order, arrivedAt: new Date().toISOString() };
  write(current.map((item) => (item.id === key ? arrived : item)));
  return arrived;
}
