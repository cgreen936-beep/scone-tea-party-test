"use client";

import { useState, type FormEvent } from "react";
import { saveCalendarBooking, useCalendarBookings, type CalendarBooking } from "@/lib/calendar-booking-store";
import { normalizeLocalOrder } from "@/lib/wix-order-fields";
import type { UnifiedOrder } from "@/lib/mock-data";

const controlClass =
  "w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c] outline-none focus:border-[#7d3044]";

function bookingSummary(clientName: string, deliveryDate: string, deliveryTime: string): string {
  return `${clientName}, ${deliveryDate}, ${deliveryTime}`;
}

function toOrder(booking: CalendarBooking): UnifiedOrder {
  return normalizeLocalOrder({
    id: booking.id,
    source: "CORPORATE_PORTAL",
    companyName: booking.clientName,
    contactName: booking.clientName,
    contactEmail: "",
    contactPhone: "",
    deliveryAddress: "",
    deliveryDate: booking.deliveryDate,
    deliveryWindow: booking.deliveryTime,
    paymentStatus: "NOT_PAID",
    orderStatus: booking.status === "canceled" ? "CANCELED" : undefined,
    fulfillment: "DELIVERY",
    lineItems: [],
  });
}

export default function QuickBooking({
  onBooked,
}: {
  onBooked: (order: UnifiedOrder, bookingId: string) => void;
}) {
  const bookings = useCalendarBookings();
  const [clientName, setClientName] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [deliveryTime, setDeliveryTime] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  async function push(booking: CalendarBooking) {
    const response = await fetch("/api/calendar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bookingId: booking.id,
        clientName: booking.clientName,
        deliveryDate: booking.deliveryDate,
        deliveryTime: booking.deliveryTime,
        lineNote: booking.lineNote,
        eventId: booking.eventId,
        canceled: booking.status === "canceled",
      }),
    });
    const payload = (await response.json()) as { eventId?: string; reason?: string; summary?: string };
    const next = {
      ...booking,
      eventId: payload.eventId || booking.eventId,
      summary: payload.summary || booking.summary,
    };
    saveCalendarBooking(next);
    setNote(payload.reason || "Saved on this desk.");
    return next;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const name = clientName.trim();
    const date = deliveryDate.trim();
    const time = deliveryTime.trim();
    if (!name || !date || !time) return;
    setPending(true);
    const booking: CalendarBooking = {
      id: `SCONE-${crypto.randomUUID()}`,
      clientName: name,
      deliveryDate: date,
      deliveryTime: time,
      summary: bookingSummary(name, date, time),
      lineNote: "",
      eventId: "",
      status: "active",
    };
    try {
      const saved = await push(booking);
      onBooked(toOrder(saved), saved.id);
      setClientName("");
      setDeliveryTime("");
    } finally {
      setPending(false);
    }
  }

  async function cancel(booking: CalendarBooking) {
    const next = { ...booking, status: "canceled" as const };
    const saved = await push(next);
    onBooked(toOrder(saved), saved.id);
  }

  return (
    <section className="mt-6 rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="Quick booking">
      <h2 className="text-lg font-semibold">Quick booking</h2>
      <p className="mt-1 text-sm leading-6 text-[#5c5146]">
        Saves the client, date, and delivery time on the Scone bookings calendar in Europe/London, then leaves the full item list to be entered here. The live Wix site is not changed.
      </p>
      <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-4">
        <label className="text-sm">
          Client
          <input className={`${controlClass} mt-1`} value={clientName} onChange={(event) => setClientName(event.target.value)} required />
        </label>
        <label className="text-sm">
          Date
          <input className={`${controlClass} mt-1`} type="date" value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)} required />
        </label>
        <label className="text-sm">
          Delivery time
          <input className={`${controlClass} mt-1`} value={deliveryTime} placeholder="09:00 to 09:30" onChange={(event) => setDeliveryTime(event.target.value)} required />
        </label>
        <div className="flex items-end">
          <button type="submit" className="rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white" disabled={pending}>
            {pending ? "Saving" : "Save booking"}
          </button>
        </div>
      </form>
      {note ? <p className="mt-3 text-sm text-[#5c5146]">{note}</p> : null}
      <ul className="mt-3 space-y-2">
        {bookings.map((booking) => (
          <li key={booking.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              {booking.summary}
              {booking.status === "canceled" ? " (canceled)" : ""}
            </span>
            {booking.status === "active" ? (
              <button type="button" className="font-semibold text-[#7d3044] underline" onClick={() => cancel(booking)}>
                Cancel booking
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

export async function syncBookingLines(bookingId: string, lineNote: string) {
  const { bookingById, saveCalendarBooking } = await import("@/lib/calendar-booking-store");
  const current = bookingById(bookingId);
  if (!current || current.status === "canceled") return;
  const response = await fetch("/api/calendar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      bookingId: current.id,
      clientName: current.clientName,
      deliveryDate: current.deliveryDate,
      deliveryTime: current.deliveryTime,
      lineNote,
      eventId: current.eventId,
      canceled: false,
    }),
  });
  const payload = (await response.json()) as { eventId?: string; summary?: string };
  saveCalendarBooking({
    ...current,
    lineNote,
    eventId: payload.eventId || current.eventId,
    summary: payload.summary || current.summary,
  });
}
