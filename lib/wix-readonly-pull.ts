/**
 * Read-only Wix pull for the desk.
 * Query and search only. Never writes a Wix record and never rewrites the saved snapshot files.
 */
import type { UnifiedOrder } from "@/lib/mock-data";
import { bookedOrdersFromSnapshot, WIX_DELIVERY_SLOT_UNTIL } from "@/lib/wix-orders";
import { assertWixReadOnly, WIX_SITE_ID, type ReadonlyPullResult } from "@/lib/wix-guard";

const MENUS_URL = "https://www.wixapis.com/restaurants/menus/v1/menus/query";
const ITEMS_URL = "https://www.wixapis.com/restaurants/menus/v1/items/query";
const ORDERS_URL = "https://www.wixapis.com/ecom/v1/orders/search";
const PLACEHOLDERS = new Set(["", "PASTE_YOUR_WIX_API_TOKEN_HERE", "PASTE_YOUR_WIX_API_KEY_HERE"]);
const PAGE_LIMIT = 100;
const MAX_PAGES = 20;

function fallback(reason: string): ReadonlyPullResult {
  return {
    pulled: false,
    mode: "read-only",
    source: "snapshot",
    reason,
    writesEnabled: false,
    orders: [],
  };
}

function paging(cursor?: string): { limit: number; cursor?: string } {
  return cursor ? { limit: PAGE_LIMIT, cursor } : { limit: PAGE_LIMIT };
}

function readCursor(record: Record<string, unknown>): string | undefined {
  const pagingMeta = record.pagingMetadata;
  const nested =
    pagingMeta && typeof pagingMeta === "object" && !Array.isArray(pagingMeta)
      ? (pagingMeta as Record<string, unknown>).cursors
      : undefined;
  const nestedCursor =
    nested && typeof nested === "object" && !Array.isArray(nested)
      ? (nested as Record<string, unknown>).next
      : undefined;
  const direct = record.nextCursor ?? nestedCursor;
  return typeof direct === "string" && direct.length > 0 ? direct : undefined;
}

function listFrom(record: Record<string, unknown>, listKey: string): unknown[] | null {
  const batch = record[listKey];
  if (Array.isArray(batch)) return batch;
  const data = record.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const nested = (data as Record<string, unknown>)[listKey];
  return Array.isArray(nested) ? nested : null;
}

async function queryAll(
  url: string,
  token: string,
  siteId: string,
  listKey: string,
  bodyForCursor: (cursor?: string) => Record<string, unknown>,
): Promise<unknown[]> {
  const collected: unknown[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const body = bodyForCursor(cursor);
    assertWixReadOnly(url, "POST", body);
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: token,
        "Content-Type": "application/json",
        "wix-site-id": siteId,
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Wix read returned ${response.status}.`);
    const json: unknown = await response.json();
    if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("Wix read returned an empty body.");
    const record = json as Record<string, unknown>;
    const rows = listFrom(record, listKey);
    if (!rows) throw new Error("Wix read did not include a list.");
    collected.push(...rows);
    const next = readCursor(record);
    if (!next || seen.has(next)) return collected;
    seen.add(next);
    cursor = next;
  }
  throw new Error("Wix read did not finish.");
}

function tagPulled(orders: UnifiedOrder[], syncedAt: string): UnifiedOrder[] {
  return orders.map((order) => ({
    ...order,
    wixOrderId: order.wixOrderId || order.id,
    lastSyncedAt: syncedAt,
  }));
}

export async function pullWixReadonly(): Promise<ReadonlyPullResult> {
  const token = process.env.WIX_API_TOKEN?.trim() ?? "";
  if (PLACEHOLDERS.has(token)) {
    return fallback("Wix read is not configured. The saved snapshot stays in place. No request was sent to Wix.");
  }
  const siteId = process.env.WIX_SITE_ID?.trim() || WIX_SITE_ID;
  const windowEnd = process.env.WIX_SNAPSHOT_WINDOW_END?.trim() || WIX_DELIVERY_SLOT_UNTIL;
  try {
    const [menus, items, orders] = await Promise.all([
      queryAll(MENUS_URL, token, siteId, "menus", (cursor) => ({ query: { cursorPaging: paging(cursor) } })),
      queryAll(ITEMS_URL, token, siteId, "items", (cursor) => ({ query: { cursorPaging: paging(cursor) } })),
      queryAll(ORDERS_URL, token, siteId, "orders", (cursor) => ({
        search: {
          filter: { fulfillmentStatus: { $eq: "NOT_FULFILLED" } },
          sort: [{ fieldName: "createdDate", order: "DESC" }],
          cursorPaging: paging(cursor),
        },
      })),
    ]);
    const syncedAt = new Date().toISOString();
    const booked = tagPulled(bookedOrdersFromSnapshot({ orders, windowEnd }), syncedAt);
    return {
      pulled: true,
      mode: "read-only",
      source: "wix-read",
      reason: `Read ${booked.length} orders, ${menus.length} menus, and ${items.length} items from Wix. The saved snapshot file was not changed.`,
      writesEnabled: false,
      orders: booked,
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Wix could not be reached.";
    return fallback(`${message} The saved snapshot stays in place.`);
  }
}
