import { connection } from "next/server";
import { CalendarRequestError, calendarConfigStatus, listSconeBookings, syncSconeOrders, upsertSconeBooking, type CalendarEventInput } from "@/lib/google-calendar";

const headers = { "Cache-Control": "no-store" };

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.replace(/[\u2014\u2013]/g, " ").trim().slice(0, limit) : "";
}

function failure(error: unknown) {
  if (error instanceof CalendarRequestError) {
    const status = error.status === 200 ? 200 : error.status;
    return Response.json({ configured: false, missing: error.missing, events: [], reason: error.message, eventId: "", summary: "", status: "skipped" }, { status, headers });
  }
  const reason = error instanceof Error ? error.message : "Google Calendar could not be reached.";
  return Response.json({ configured: calendarConfigStatus().configured, missing: calendarConfigStatus().missing, events: [], reason, eventId: "", summary: "", status: "skipped" }, { status: 502, headers });
}

export async function GET() {
  await connection();
  try {
    const listed = await listSconeBookings();
    return Response.json(listed, { headers });
  } catch (error: unknown) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  await connection();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.action === "sync") {
    const rows = Array.isArray(body.orders) ? body.orders.slice(0, 40) : [];
    const orders: CalendarEventInput[] = [];
    for (const row of rows) {
      if (!row || typeof row !== "object") continue;
      const record = row as Record<string, unknown>;
      const bookingId = text(record.bookingId, 80);
      const clientName = text(record.clientName, 120);
      const deliveryDate = text(record.deliveryDate, 10);
      const deliveryTime = text(record.deliveryTime, 40);
      if (!bookingId || !clientName || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate) || !deliveryTime) continue;
      orders.push({
        bookingId,
        clientName,
        deliveryDate,
        deliveryTime,
        lineNote: text(record.lineNote, 2000),
        eventId: text(record.eventId, 120),
        canceled: record.canceled === true,
      });
    }
    try {
      const result = await syncSconeOrders(orders);
      return Response.json(result, { status: result.configured ? 200 : 200, headers });
    } catch (error: unknown) {
      return failure(error);
    }
  }
  const bookingId = text(body?.bookingId, 80);
  const clientName = text(body?.clientName, 120);
  const deliveryDate = text(body?.deliveryDate, 10);
  const deliveryTime = text(body?.deliveryTime, 40);
  if (!bookingId || !clientName || !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate) || !deliveryTime) {
    return Response.json({ configured: false, missing: [], reason: "Client, date, and delivery time are required.", eventId: "", summary: "", status: "skipped" }, { status: 400, headers });
  }
  try {
    const result = await upsertSconeBooking({
      bookingId,
      clientName,
      deliveryDate,
      deliveryTime,
      lineNote: text(body?.lineNote, 2000),
      eventId: text(body?.eventId, 120),
      canceled: body?.canceled === true,
    });
    return Response.json(result, { headers });
  } catch (error: unknown) {
    return failure(error);
  }
}
