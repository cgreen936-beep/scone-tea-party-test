"use client";

import { useEffect, useState } from "react";

export interface CalendarSyncOrder {
  bookingId: string;
  clientName: string;
  deliveryDate: string;
  deliveryTime: string;
  lineNote: string;
  canceled?: boolean;
}

const secondaryClass = "rounded-md border border-[#d7c4b0] bg-white px-3 py-2 text-sm font-semibold text-[#2c241c]";

export default function CalendarSyncCard({ orders }: { orders: CalendarSyncOrder[] }) {
  const [status, setStatus] = useState("Checking the Scone calendar.");
  const [missing, setMissing] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancel = false;
    void fetch("/api/calendar")
      .then(async (response) => ({ status: response.status, body: await response.json() }))
      .then(({ status: code, body }) => {
        if (cancel) return;
        const names = Array.isArray(body.missing) ? body.missing.filter((item: unknown): item is string => typeof item === "string") : [];
        setMissing(names);
        const reason = typeof body.reason === "string" ? body.reason : "The Scone calendar status is unavailable.";
        setStatus(code === 200 ? reason : `${reason} HTTP ${code}.`);
      })
      .catch(() => {
        if (!cancel) setStatus("The Scone calendar could not be reached from this desk.");
      });
    return () => {
      cancel = true;
    };
  }, []);

  async function sync() {
    setBusy(true);
    try {
      const response = await fetch("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync", orders }),
      });
      const body = (await response.json()) as { reason?: string; missing?: string[] };
      const names = Array.isArray(body.missing) ? body.missing.filter((item): item is string => typeof item === "string") : [];
      setMissing(names);
      const reason = typeof body.reason === "string" ? body.reason : "The Scone calendar sync did not return a status.";
      setStatus(response.ok ? reason : `${reason} HTTP ${response.status}.`);
    } catch {
      setStatus("The Scone calendar sync could not be reached from this desk.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="no-print rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="Scone calendar">
      <h3 className="text-lg font-semibold">Scone calendar</h3>
      <p className="mt-1 text-sm leading-6 text-[#5c5146]">
        Reads and updates matching Scone booking events on the Scone calendar in Europe/London. Unrelated events stay in place. Nothing here is sent to Wix.
      </p>
      <p className="mt-2 text-sm font-semibold leading-6" role="status">{status}</p>
      {missing.length > 0 ? <p className="mt-1 text-sm leading-6 text-[#8a2b2b]">{`Missing ${missing.join(", ")}.`}</p> : null}
      <button type="button" className={`${secondaryClass} mt-3`} onClick={() => void sync()} disabled={busy}>
        {busy ? "Syncing bookings" : "Sync bookings to the Scone calendar"}
      </button>
    </section>
  );
}
