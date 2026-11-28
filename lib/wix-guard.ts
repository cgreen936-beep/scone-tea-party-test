/**
 * Central Wix guard.
 * Live writes stay off. Read calls are limited to query and search URLs.
 * This module never calls fetch and never touches Google Calendar.
 */
import type { UnifiedOrder } from "@/lib/mock-data";

export const WIX_SITE_ID = "f60551ee-19a7-4963-973d-519aaeeac55e";

/** Flip only when a live Wix write has been explicitly approved. Default is off. */
export const WIX_LIVE_WRITES_ENABLED = false;

const writesFlag: boolean = WIX_LIVE_WRITES_ENABLED;

const READ_URLS = new Set([
  "https://www.wixapis.com/restaurants/menus/v1/menus/query",
  "https://www.wixapis.com/restaurants/menus/v1/items/query",
  "https://www.wixapis.com/ecom/v1/orders/search",
]);

export function wixWritesEnabled(): boolean {
  return writesFlag;
}

export function assertWixReadOnly(url: string, method: string, body: unknown): void {
  if (method.toUpperCase() !== "POST" || !READ_URLS.has(url)) {
    throw new Error("Blocked a Wix call that is not a read-only query. No request was sent.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Blocked a Wix call that is not a search or query. No request was sent.");
  }
  const keys = Object.keys(body);
  if (keys.length !== 1 || (keys[0] !== "search" && keys[0] !== "query")) {
    throw new Error("Blocked a Wix call that is not a search or query. No request was sent.");
  }
}

/** Any create, update, or delete URL is refused while this build keeps writes off. */
export function assertNoWixWrite(url: string, method: string): void {
  if (method.toUpperCase() === "POST" && READ_URLS.has(url)) return;
  if (!wixWritesEnabled()) {
    throw new Error("Live Wix writes are off. No request was sent to Wix.");
  }
  throw new Error("Live Wix writes are not connected in this build. No request was sent to Wix.");
}

export interface WixPushResult {
  status: "skipped";
  mode: "read-only";
  reason: string;
  wixOrderId: string;
  lastSyncedAt: string;
  order: UnifiedOrder;
}

export interface ReadonlyPullResult {
  pulled: boolean;
  mode: "read-only";
  source: "snapshot" | "wix-read";
  reason: string;
  writesEnabled: false;
  orders: UnifiedOrder[];
}

function skipped(order: UnifiedOrder, reason: string): WixPushResult {
  return {
    status: "skipped",
    mode: "read-only",
    reason,
    wixOrderId: order.wixOrderId ?? "",
    lastSyncedAt: order.lastSyncedAt ?? "",
    order,
  };
}

/** Shape used when a future live push has a real Wix id. It does not call Wix. */
export function stampWixSync(order: UnifiedOrder, wixOrderId: string, lastSyncedAt: string): UnifiedOrder {
  return { ...order, wixOrderId, lastSyncedAt, syncHold: false };
}

/**
 * Wired from corporate order save.
 * Returns a dry run while writes are off, and still refuses a write call if the flag is on.
 */
export function pushCorporateOrderToWix(order: UnifiedOrder): WixPushResult {
  if (wixWritesEnabled()) {
    try {
      assertNoWixWrite("https://www.wixapis.com/ecom/v1/orders", "POST");
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : "Live Wix writes are off. No request was sent to Wix.";
      return skipped(order, reason);
    }
    if (order.wixOrderId && order.lastSyncedAt) {
      return skipped(stampWixSync(order, order.wixOrderId, order.lastSyncedAt), "Live Wix writes are not connected in this build. No request was sent to Wix.");
    }
    return skipped(order, "Live Wix writes are not connected in this build. No request was sent to Wix.");
  }
  return skipped(order, "Live Wix writes are off. This order stays on the desk. No request was sent to Wix.");
}

function sameLine(left: UnifiedOrder["lineItems"][number], right: UnifiedOrder["lineItems"][number]): boolean {
  return left.catalogItemId === right.catalogItemId && left.name === right.name && (left.variant ?? "") === (right.variant ?? "");
}

function overlayPulledOrder(local: UnifiedOrder, remote: UnifiedOrder): UnifiedOrder {
  const lineItems =
    remote.lineItems.length > 0
      ? remote.lineItems.map((line) => {
          const kept = local.lineItems.find((entry) => sameLine(entry, line));
          return kept?.specialInstructions ? { ...line, specialInstructions: kept.specialInstructions } : line;
        })
      : local.lineItems;
  return {
    ...remote,
    id: local.id,
    wixOrderId: local.wixOrderId || remote.wixOrderId || remote.id,
    lastSyncedAt: remote.lastSyncedAt || local.lastSyncedAt,
    localMeta: local.localMeta,
    poReference: local.poReference || remote.poReference,
    companyName: local.companyName || remote.companyName,
    dietaryNotes: local.dietaryNotes || remote.dietaryNotes,
    lineItems,
    syncHold: false,
  };
}

/**
 * Pull rows update schedule fields.
 * A held local order is left as-is.
 * Catering notes, labour notes, and stock notes on the order stay on the local copy.
 * Desk stock, day labour, mileage, and recipes live in their own stores and are not touched here.
 */
export function mergePulledWixOrders(local: UnifiedOrder[], pulled: UnifiedOrder[]): UnifiedOrder[] {
  const localById = new Map(local.map((order) => [order.id, order]));
  const localByWix = new Map(
    local.flatMap((order) => (order.wixOrderId ? [[order.wixOrderId, order] as const] : [])),
  );
  const consumed = new Set<string>();
  const merged: UnifiedOrder[] = [];

  for (const remote of pulled) {
    const match =
      (remote.wixOrderId ? localByWix.get(remote.wixOrderId) : undefined) ||
      localById.get(remote.id) ||
      localByWix.get(remote.id);
    if (match) {
      if (consumed.has(match.id)) continue;
      consumed.add(match.id);
      merged.push(match.syncHold ? match : overlayPulledOrder(match, remote));
      continue;
    }
    const remoteKey = remote.wixOrderId || remote.id;
    if (!remoteKey || consumed.has(remoteKey)) continue;
    consumed.add(remoteKey);
    merged.push(remote);
  }

  for (const order of local) {
    if (!consumed.has(order.id)) merged.push(order);
  }
  return merged;
}
