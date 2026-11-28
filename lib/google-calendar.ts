/**
 * Google Calendar for the Scone bookings calendar only.
 * This module never calls Wix. It refuses the primary calendar and Unreal Bookings.
 */

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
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

export interface CalendarSyncBatch {
  configured: boolean;
  missing: string[];
  reason: string;
  created: number;
  updated: number;
  skipped: number;
}

export class CalendarRequestError extends Error {
  status: number;
  missing: string[];

  constructor(status: number, message: string, missing: string[] = []) {
    super(message);
    this.status = status;
    this.missing = missing;
  }
}

interface GoogleEvent {
  id?: string;
  status?: string;
  summary?: string;
  extendedProperties?: { private?: Record<string, string> };
}

function placeholder(value: string): boolean {
  if (!value) return true;
  if (/placeholder|changeme|your[-_ ]?key|todo|example|^xxx+$/i.test(value)) return true;
  return value.length < 12;
}

function missingKeys(): string[] {
  const required = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "GOOGLE_CALENDAR_ID"] as const;
  return required.filter((key) => placeholder((process.env[key] ?? "").trim()));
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
  if (!response.ok) {
    let code = "";
    try {
      const json = (await response.json()) as { error?: string };
      if (typeof json.error === "string" && /^[a-zA-Z0-9_]{1,40}$/.test(json.error)) code = json.error;
    } catch {
      code = "";
    }
    if (code === "invalid_grant") throw new CalendarRequestError(401, "Google rejected GOOGLE_REFRESH_TOKEN (invalid_grant).");
    if (code === "invalid_client") throw new CalendarRequestError(401, "Google rejected GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET (invalid_client).");
    throw new CalendarRequestError(401, code ? `Google rejected the OAuth token request (${code}).` : `Google rejected the OAuth token request (HTTP ${response.status}).`);
  }
  const json = (await response.json()) as { access_token?: string };
  if (!json.access_token) throw new CalendarRequestError(401, "Google token response had no access token.");
  return json.access_token;
}

async function googleFailure(response: Response, action: string): Promise<never> {
  let code = "";
  try {
    const body = (await response.json()) as { error?: string | { status?: string } };
    const raw = typeof body.error === "string" ? body.error : body.error?.status ?? "";
    if (/^[a-zA-Z0-9_]{1,40}$/.test(raw)) code = raw;
  } catch {
    code = "";
  }
  const status = response.status === 401 || response.status === 403 ? 401 : response.status === 404 ? 404 : 502;
  const detail = code ? `${action} (HTTP ${response.status} ${code}).` : `${action} (HTTP ${response.status}).`;
  throw new CalendarRequestError(status, detail);
}

async function googleGet<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) return googleFailure(response, "Google Calendar read failed");
  return (await response.json()) as T;
}

async function assertAccount(token: string): Promise<void> {
  const profile = await googleGet<{ email?: string }>(USERINFO_URL, token);
  const email = (profile.email ?? "").trim().toLowerCase();
  if (email !== ACCOUNT) {
    throw new CalendarRequestError(401, "The Google token is not for the Scone bookings account. No calendar was changed.");
  }
}

async function sconeCalendarId(token: string): Promise<string> {
  const pinned = (process.env.GOOGLE_CALENDAR_ID ?? "").trim();
  if (!pinned || placeholder(pinned)) throw new CalendarRequestError(200, "GOOGLE_CALENDAR_ID is missing or still a placeholder.", ["GOOGLE_CALENDAR_ID"]);
  if (pinned.toLowerCase() === "primary") throw new CalendarRequestError(400, "Refusing to write the primary calendar.");
  let calendar: { id?: string; summary?: string; primary?: boolean };
  try {
    calendar = await googleGet<{ id?: string; summary?: string; primary?: boolean }>(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(pinned)}`,
      token,
    );
  } catch (error: unknown) {
    if (error instanceof CalendarRequestError && error.status === 404) {
      throw new CalendarRequestError(404, "Google rejected GOOGLE_CALENDAR_ID (HTTP 404). No event was written.");
    }
    throw error;
  }
  const summary = (calendar.summary ?? "").trim().toLowerCase();
  if (calendar.primary || pinned.toLowerCase() === "primary" || BLOCKED_NAMES.has(summary) || summary !== CALENDAR_NAME.toLowerCase()) {
    throw new CalendarRequestError(400, "GOOGLE_CALENDAR_ID is not the Scone bookings calendar. No event was written.");
  }
  return pinned;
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

async function findEvent(token: string, calendarId: string, input: CalendarEventInput): Promise<GoogleEvent | null> {
  if (input.eventId) {
    const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(input.eventId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.ok) return (await response.json()) as GoogleEvent;
  }
  const byId = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?privateExtendedProperty=${encodeURIComponent(`sconeBookingId=${input.bookingId}`)}&singleEvents=true&showDeleted=true`;
  const owned = await googleGet<{ items?: GoogleEvent[] }>(byId, token);
  if (owned.items?.[0]) return owned.items[0];
  const summary = `Scone booking: ${input.clientName}`;
  const dayStart = `${input.deliveryDate}T00:00:00Z`;
  const dayEndDate = new Date(`${input.deliveryDate}T00:00:00Z`);
  dayEndDate.setUTCDate(dayEndDate.getUTCDate() + 1);
  const byTitle = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?q=${encodeURIComponent(summary)}&singleEvents=true&timeMin=${encodeURIComponent(dayStart)}&timeMax=${encodeURIComponent(dayEndDate.toISOString())}`;
  const titled = await googleGet<{ items?: GoogleEvent[] }>(byTitle, token);
  const reusable = (titled.items ?? []).filter((event) => {
    if ((event.summary ?? "") !== summary) return false;
    const owner = event.extendedProperties?.private?.sconeBookingId;
    return !owner || owner === input.bookingId;
  });
  return reusable[0] ?? null;
}

export async function upsertSconeBooking(input: CalendarEventInput): Promise<CalendarSyncResult> {
  const missing = missingKeys();
  if (missing.length > 0) {
    return {
      configured: false,
      missing,
      reason: `Google Calendar is not connected. Missing ${missing.join(", ")}. The booking stays on this desk only.`,
      eventId: input.eventId ?? "",
      summary: `Scone booking: ${input.clientName}`,
      status: "skipped",
    };
  }
  const token = await accessToken();
  await assertAccount(token);
  const calendarId = await sconeCalendarId(token);
  const existing = await findEvent(token, calendarId, input);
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
  if (!response.ok) return googleFailure(response, "Google Calendar did not save the Scone bookings event");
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
    return { configured: false, missing, events: [], reason: `Google Calendar is not connected. Missing ${missing.join(", ")}.` };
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
  return { configured: true, missing: [], events, reason: `${events.length} Scone bookings events were read. Europe/London. Unrelated events were not changed.` };
}

export async function syncSconeOrders(inputs: CalendarEventInput[]): Promise<CalendarSyncBatch> {
  const missing = missingKeys();
  const batch = inputs.slice(0, 40);
  if (missing.length > 0) {
    return {
      configured: false,
      missing,
      reason: `Google Calendar is not connected. Missing ${missing.join(", ")}. No event was written.`,
      created: 0,
      updated: 0,
      skipped: batch.length,
    };
  }
  let created = 0;
  let updated = 0;
  let skipped = 0;
  for (const input of batch) {
    const result = await upsertSconeBooking(input);
    if (result.status === "skipped") skipped += 1;
    else if (result.reason.includes("created")) created += 1;
    else updated += 1;
  }
  return {
    configured: true,
    missing: [],
    reason: `Synced ${created + updated} Scone bookings on the Scone calendar. ${created} created, ${updated} updated. Unrelated calendar events were left in place.`,
    created,
    updated,
    skipped,
  };
}
