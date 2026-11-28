"use client";

import { useSyncExternalStore } from "react";
import { clearStoredMockBookings, isLocalMockBookingId } from "@/lib/mock-booking-reset";

const KEY = "scone-sarah-calendar-bookings";
const EMPTY: CalendarBooking[] = [];

export interface CalendarBooking {
  id: string;
  clientName: string;
  deliveryDate: string;
  deliveryTime: string;
  summary: string;
  lineNote: string;
  eventId: string;
  status: "active" | "canceled";
}

let cacheRaw = "";
let cacheValue: CalendarBooking[] = EMPTY;
let swept = false;
const listeners = new Set<() => void>();

function clean(value: unknown, limit: number): string {
  return typeof value === "string" ? value.replace(/[—–]/g, " ").trim().slice(0, limit) : "";
}

function parse(raw: string): CalendarBooking[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return EMPTY;
    return parsed.slice(0, 200).flatMap((row) => {
      if (!row || typeof row !== "object") return [];
      const record = row as Partial<CalendarBooking>;
      const id = clean(record.id, 80);
      if (!id || isLocalMockBookingId(id)) return [];
      const status = record.status === "canceled" ? "canceled" : "active";
      return [{
        id,
        clientName: clean(record.clientName, 120),
        deliveryDate: clean(record.deliveryDate, 10),
        deliveryTime: clean(record.deliveryTime, 40),
        summary: clean(record.summary, 240),
        lineNote: clean(record.lineNote, 2000),
        eventId: clean(record.eventId, 120),
        status,
      }];
    });
  } catch {
    return EMPTY;
  }
}

function read(): CalendarBooking[] {
  if (typeof window === "undefined") return EMPTY;
  const raw = window.localStorage.getItem(KEY) ?? "";
  if (raw === cacheRaw) return cacheValue;
  cacheRaw = raw;
  cacheValue = raw ? parse(raw) : EMPTY;
  return cacheValue;
}

function publish(next: CalendarBooking[]) {
  cacheValue = next.slice(0, 200);
  cacheRaw = JSON.stringify(cacheValue);
  try {
    if (cacheValue.length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, cacheRaw);
  } catch {
    /* The list stays in memory for this tab. */
  }
  listeners.forEach((listener) => listener());
}

export function useCalendarBookings(): CalendarBooking[] {
  return useSyncExternalStore(
    (listener) => {
      let cleared = false;
      if (!swept) {
        swept = true;
        cleared = clearStoredMockBookings() > 0;
        if (cleared) cacheRaw = "";
      }
      listeners.add(listener);
      if (cleared) listener();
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

export function saveCalendarBooking(booking: CalendarBooking) {
  const current = read().filter((item) => item.id !== booking.id);
  publish([booking, ...current]);
}

export function bookingById(id: string): CalendarBooking | undefined {
  return read().find((item) => item.id === id);
}
