"use client";

import { useSyncExternalStore } from "react";

const KEY = "scone-sarah-suppliers";
const EMPTY: SupplierItem[] = [];

export interface SupplierItem {
  id: string;
  supplier: string;
  name: string;
  packLabel: string;
  cost: number;
  orderUrl: string;
}

let cacheRaw = "";
let cacheValue: SupplierItem[] = EMPTY;
const listeners = new Set<() => void>();

function clean(value: unknown, limit: number): string {
  return typeof value === "string" ? value.replace(/[—–]/g, " ").trim().slice(0, limit) : "";
}

function read(): SupplierItem[] {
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
    cacheValue = Array.isArray(parsed)
      ? parsed.slice(0, 40).flatMap((row) => {
          if (!row || typeof row !== "object") return [];
          const record = row as Partial<SupplierItem>;
          const supplier = clean(record.supplier, 80);
          const name = clean(record.name, 80);
          const id = clean(record.id, 60);
          const cost = Number(record.cost);
          if (!supplier || !name || !id || !Number.isFinite(cost)) return [];
          return [{
            id,
            supplier,
            name,
            packLabel: clean(record.packLabel, 80) || name,
            cost: Math.round(Math.max(0, cost) * 100) / 100,
            orderUrl: clean(record.orderUrl, 240),
          }];
        })
      : EMPTY;
  } catch {
    cacheValue = EMPTY;
  }
  return cacheValue;
}

let supplierSyncTimer = 0;

function scheduleSupplierSync() {
  if (typeof window === "undefined") return;
  window.clearTimeout(supplierSyncTimer);
  supplierSyncTimer = window.setTimeout(() => {
    void import("@/lib/desk-remote-sync").then((mod) => mod.syncSuppliers());
  }, 400);
}

function publish(next: SupplierItem[], sync = true) {
  cacheValue = next.slice(0, 40);
  cacheRaw = JSON.stringify(cacheValue);
  try {
    if (cacheValue.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, cacheRaw);
  } catch {
    /* The list stays in memory for this tab. */
  }
  listeners.forEach((listener) => listener());
  if (sync) scheduleSupplierSync();
}

export function useSupplierItems(): SupplierItem[] {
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

export function supplierNames(items: SupplierItem[] = read()): string[] {
  return [...new Set(items.map((item) => item.supplier))].sort((left, right) => left.localeCompare(right, "en-GB"));
}

export function addSupplierItem(input: Omit<SupplierItem, "id">): SupplierItem {
  const current = read();
  const item: SupplierItem = {
    ...input,
    supplier: clean(input.supplier, 80),
    name: clean(input.name, 80),
    packLabel: clean(input.packLabel, 80) || clean(input.name, 80),
    orderUrl: clean(input.orderUrl, 240),
    cost: Math.round(Math.max(0, input.cost) * 100) / 100,
    id: `supplier-${current.length + 1}-${clean(input.supplier, 24).toLowerCase().replace(/[^a-z0-9]+/g, "")}`,
  };
  publish([item, ...current]);
  return item;
}

export function removeSupplierItem(id: string) {
  publish(read().filter((item) => item.id !== id));
}

export function currentSupplierItems(): SupplierItem[] {
  return read();
}

export function replaceSupplierItems(value: unknown) {
  if (!Array.isArray(value)) {
    publish([], false);
    return;
  }
  const next = value.slice(0, 40).flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const record = row as Partial<SupplierItem>;
    const supplier = clean(record.supplier, 80);
    const name = clean(record.name, 80);
    const id = clean(record.id, 60);
    const cost = Number(record.cost);
    if (!supplier || !name || !id || !Number.isFinite(cost)) return [];
    return [{
      id,
      supplier,
      name,
      packLabel: clean(record.packLabel, 80) || name,
      cost: Math.round(Math.max(0, cost) * 100) / 100,
      orderUrl: clean(record.orderUrl, 240),
    }];
  });
  publish(next, false);
}
