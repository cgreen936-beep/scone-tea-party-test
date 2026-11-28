/** Local mock booking ids. Live Wix snapshot rows and saved desk bookings are kept. */

const SAMPLE_IDS = new Set(["WIX-10482", "CORP-2091"]);

export function isLocalMockBookingId(id: string): boolean {
  const value = id.trim();
  return value.startsWith("MOCK-") || SAMPLE_IDS.has(value);
}

/** Browser keys that hold bookings. Staff, menus, stock, and costing keys are not listed. */
export const BOOKING_STORAGE_KEYS = ["scone-sarah-calendar-bookings"] as const;

export function clearStoredMockBookings(): number {
  if (typeof window === "undefined") return 0;
  let removed = 0;
  for (const key of BOOKING_STORAGE_KEYS) {
    const raw = window.localStorage.getItem(key);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        window.localStorage.removeItem(key);
        removed += 1;
        continue;
      }
      const kept = parsed.filter((row) => {
        if (!row || typeof row !== "object") return false;
        const id = "id" in row && typeof row.id === "string" ? row.id : "";
        return id && !isLocalMockBookingId(id);
      });
      if (kept.length === parsed.length) continue;
      removed += parsed.length - kept.length;
      if (kept.length === 0) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, JSON.stringify(kept));
    } catch {
      window.localStorage.removeItem(key);
      removed += 1;
    }
  }
  return removed;
}
