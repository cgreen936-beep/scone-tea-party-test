/**
 * Google Calendar for the Scone bookings calendar only.
 * This module never calls Wix. It refuses the primary calendar and Unreal Bookings.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const CALENDAR_LIST = "https://www.googleapis.com/calendar/v3/users/me/calendarList";
const ACCOUNT = "cgreen936@googlemail.com";
const CALENDAR_NAME = "Scone bookings";
const BLOCKED_NAMES = new Set(["unreal bookings", "primary"]);
const TIME_ZONE = "Europe/London";

export interface CalendarEventInput {
  bookingId: string;
  clientName: string;
  deliveryDate: string;
  deliveryTime: string;
  lineNote: string;
  eventId?: string;
  canceled?: boolean;
}

export interface CalendarSyncResult {
  configured: boolean;
  missing: string[];
  reason: string;
  eventId: string;
  summary: string;
  status: "active" | "canceled" | "skipped";
}

interface GoogleEvent {
  id?: string;
  status?: string;
  summary?: string;
  extendedProperties?: { private?: Record<string, string> };
}

function missingKeys(): string[] {
  const required = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"] as const;
  return required.filter((key) => !(process.env[key] ?? "").trim());
}

export function calendarConfigStatus(): { configured: boolean; missing: string[] } {
  const missing = missingKeys();
  return { configured: missing.length === 0, missing };
}

async function accessToken(): Promise<string> {
  const body = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID?.trim() ?? "",
    client_secret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "",
    refresh_token: process.env.GOOGLE_REFRESH_TOKEN?.trim() ?? "",
    grant_type: "refresh_token",
  });
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!response.ok) throw new Error("Google did not issue an access token. Check the refresh token and client secret.");
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) throw new Error("Google token response had no access token.");
  return json.access_token;
}

async function googleGet<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Google Calendar read failed (${response.status}).`);
  return (await response.json()) as T;
}

async function assertAccount(token: string): Promise<void> {
  const profile = await googleGet<{ email?: string }>(USERINFO_URL, token);
  const email = (profile.email ?? "").trim().toLowerCase();
  if (email !== ACCOUNT) {
    throw new Error("The Google token is not for the Scone bookings account. No calendar was changed.");
  }
}

async function sconeCalendarId(token: string): Promise<string> {
  const pinned = (process.env.GOOGLE_CALENDAR_ID ?? "").trim();
  const listed = await googleGet<{ items?: Array<{ id?: string; summary?: string; primary?: boolean }> }>(CALENDAR_LIST, token);
  const items = listed.items ?? [];
  const match = items.find((item) => (item.summary ?? "").trim() === CALENDAR_NAME && item.primary !== true);
  if (!match?.id) throw new Error("The Scone bookings calendar was not found on this Google account.");
  const summary = (match.summary ?? "").trim().toLowerCase();
  if (BLOCKED_NAMES.has(summary) || match.primary) {
    throw new Error("Refusing to write the primary calendar or Unreal Bookings.");
  }
  if (pinned && pinned !== match.id) {
    throw new Error("GOOGLE_CALENDAR_ID does not match the Scone bookings calendar. No event was written.");
  }
  if (match.id === "primary") throw new Error("Refusing to write the primary calendar.");
  return match.id;
}

function windowTimes(date: string, time: string): { start: string; end: string } {
  const match = time.match(/(\d{1,2}):(\d{2})(?:\s*(?:to|-)\s*(\d{1,2}):(\d{2}))?/);
  const startHour = match ? match[1].padStart(2, "0") : "09";
  const startMinute = match ? match[2] : "00";
  let endHour = startHour;
  let endMinute = startMinute;
  if (match?.[3] && match[4]) {
    endHour = match[3].padStart(2, "0");
    endMinute = match[4];
  } else {
    const total = Number(startHour) * 60 + Number(startMinute) + 30;
    endHour = String(Math.floor(total / 60) % 24).padStart(2, "0");
    endMinute = String(total % 60).padStart(2, "0");
  }
  return {
    start: `${date}T${startHour}:${startMinute}:00`,
    end: `${date}T${endHour}:${endMinute}:00`,
  };
}

function eventBody(input: CalendarEventInput) {
  const times = windowTimes(input.deliveryDate, input.deliveryTime);
  const summary = `Scone booking: ${input.clientName}`;
  const lines = input.lineNote.trim();
  const description = [
    `Client: ${input.clientName}`,
    `Date: ${input.deliveryDate}`,
    `Delivery time: ${input.deliveryTime}`,
    lines ? `Items:\n${lines}` : "Items are entered on the Scone Tea Party desk after this booking is saved.",
    "This event does not change the live Wix site.",
  ].join("\n");
  return {
    summary,
    description,
    start: { dateTime: times.start, timeZone: TIME_ZONE },
    end: { dateTime: times.end, timeZone: TIME_ZONE },
    extendedProperties: { private: { sconeBookingId: input.bookingId, sconeAccount: ACCOUNT } },
  };
}

async function findEvent(token: string, calendarId: string, bookingId: string, eventId?: string): Promise<GoogleEvent | null> {
  if (eventId) {
    const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.ok) return (await response.json()) as GoogleEvent;
  }
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?privateExtendedProperty=${encodeURIComponent(`sconeBookingId=${bookingId}`)}&singleEvents=true&showDeleted=true`;
  const listed = await googleGet<{ items?: GoogleEvent[] }>(url, token);
  return listed.items?.[0] ?? null;
}

export async function upsertSconeBooking(input: CalendarEventInput): Promise<CalendarSyncResult> {
  const missing = missingKeys();
  if (missing.length > 0) {
    return {
      configured: false,
      missing,
      reason: "Google Calendar is not connected. The booking stays on this desk only.",
      eventId: input.eventId ?? "",
      summary: `Scone booking: ${input.clientName}`,
      status: "skipped",
    };
  }
  const token = await accessToken();
  await assertAccount(token);
  const calendarId = await sconeCalendarId(token);
  const existing = await findEvent(token, calendarId, input.bookingId, input.eventId);
  const body = eventBody(input);
  const status = input.canceled ? "cancelled" : "confirmed";
  const payload = { ...body, status };
  const target = existing?.id
    ? `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(existing.id)}`
    : `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
  const response = await fetch(target, {
    method: existing?.id ? "PATCH" : "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error("Google Calendar did not save the Scone bookings event.");
  const saved = (await response.json()) as GoogleEvent;
  return {
    configured: true,
    missing: [],
    reason: input.canceled ? "The Scone bookings event was canceled." : existing?.id ? "The Scone bookings event was updated." : "The Scone bookings event was created.",
    eventId: saved.id ?? existing?.id ?? "",
    summary: saved.summary ?? body.summary,
    status: input.canceled ? "canceled" : "active",
  };
}

export async function listSconeBookings(): Promise<{ configured: boolean; missing: string[]; events: GoogleEvent[]; reason: string }> {
  const missing = missingKeys();
  if (missing.length > 0) {
    return { configured: false, missing, events: [], reason: "Google Calendar is not connected." };
  }
  const token = await accessToken();
  await assertAccount(token);
  const calendarId = await sconeCalendarId(token);
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - 30);
  const end = new Date();
  end.setUTCDate(end.getUTCDate() + 180);
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?singleEvents=true&showDeleted=true&timeMin=${encodeURIComponent(start.toISOString())}&timeMax=${encodeURIComponent(end.toISOString())}&timeZone=${TIME_ZONE}`;
  const listed = await googleGet<{ items?: GoogleEvent[] }>(url, token);
  const events = (listed.items ?? []).filter((event) => event.extendedProperties?.private?.sconeBookingId);
  return { configured: true, missing: [], events, reason: `${events.length} Scone bookings events were read.` };
}
