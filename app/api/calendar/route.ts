import { connection } from "next/server";
import { calendarConfigStatus, listSconeBookings, upsertSconeBooking } from "@/lib/google-calendar";

const headers = { "Cache-Control": "no-store" };

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.replace(/[—–]/g, " ").trim().slice(0, limit) : "";
}

export async function GET() {
  await connection();
  try {
    const listed = await listSconeBookings();
    return Response.json(listed, { headers });
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : "Google Calendar could not be read.";
    return Response.json({ configured: calendarConfigStatus().configured, missing: calendarConfigStatus().missing, events: [], reason }, { status: 200, headers });
  }
}

export async function POST(request: Request) {
  await connection();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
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
    const reason = error instanceof Error ? error.message : "The Scone bookings event was not saved.";
    return Response.json({ configured: true, missing: [], reason, eventId: "", summary: "", status: "skipped" }, { status: 200, headers });
  }
}
