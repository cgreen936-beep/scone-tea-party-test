"use client";

import { useDeskSaveStatus } from "@/lib/desk-save-status";

export default function DeskSaveStatus() {
  const status = useDeskSaveStatus();
  if (!status) return null;
  const tone = status.tone === "database" ? "text-[#1f6b45]" : "text-[#6b3208]";
  return (
    <p role="status" className={`mt-2 text-sm font-semibold ${tone}`}>
      {status.message}
    </p>
  );
}
