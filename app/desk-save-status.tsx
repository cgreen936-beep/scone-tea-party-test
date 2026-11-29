"use client";

import { useState } from "react";
import { useDeskSaveStatus } from "@/lib/desk-save-status";
import { pushLocalDeskToSupabase } from "@/lib/desk-remote-sync";

export default function DeskSaveStatus() {
  const status = useDeskSaveStatus();
  const [busy, setBusy] = useState(false);
  const tone = status?.tone === "database" ? "text-[#1f6b45]" : "text-[#6b3208]";

  async function push() {
    if (busy) return;
    setBusy(true);
    try {
      await pushLocalDeskToSupabase();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2">
      {status ? (
        <p role="status" className={`text-sm font-semibold ${tone}`}>
          {status.message}
        </p>
      ) : null}
      <button
        type="button"
        className="mt-2 inline-flex items-center rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold text-[#2c241c] hover:bg-[#faf6ef] disabled:cursor-not-allowed disabled:opacity-60"
        disabled={busy}
        onClick={() => void push()}
      >
        {busy ? "Pushing items and desk data" : "Push items and desk data to Supabase"}
      </button>
    </div>
  );
}
