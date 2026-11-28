/**
 * Removes local mock booking rows from JSON files in data/.
 * Does not call Wix. Does not change menu catalogs, recipes, or staff files.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { isLocalMockBookingId } from "../lib/mock-booking-reset";

const DATA = resolve(process.cwd(), "data");
const PROTECTED = new Set(["wix-menu-catalog.json", "morrisons-items.example.json", "public-site-assets.json"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function isBooking(value: unknown): boolean {
  const row = asRecord(value);
  if (!row || typeof row.id !== "string") return false;
  return Array.isArray(row.lineItems) || typeof row.deliveryDate === "string";
}

function clean(value: unknown): { next: unknown; removed: number } {
  if (Array.isArray(value)) {
    let removed = 0;
    const next = [];
    for (const entry of value) {
      if (isBooking(entry)) {
        const id = (entry as { id: string }).id;
        if (isLocalMockBookingId(id)) {
          removed += 1;
          continue;
        }
      }
      const nested = clean(entry);
      removed += nested.removed;
      next.push(nested.next);
    }
    return { next, removed };
  }
  const record = asRecord(value);
  if (!record) return { next: value, removed: 0 };
  let removed = 0;
  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(record)) {
    const nested = clean(entry);
    removed += nested.removed;
    next[key] = nested.next;
  }
  return { next, removed };
}

function main(): void {
  const files = readdirSync(DATA).filter((name) => name.endsWith(".json") && !PROTECTED.has(name));
  let total = 0;
  for (const name of files) {
    const path = resolve(DATA, name);
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    const result = clean(parsed);
    total += result.removed;
    if (result.removed > 0) {
      writeFileSync(path, `${JSON.stringify(result.next, null, 2)}\n`, "utf8");
      console.log(`${name}: removed ${result.removed} mock booking rows.`);
    } else {
      console.log(`${name}: no mock booking rows.`);
    }
  }
  console.log(`Browser booking keys to clear in the desk: scone-sarah-calendar-bookings. Staff, menu, stock, and costing keys are left in place. Removed ${total} JSON rows.`);
}

main();
