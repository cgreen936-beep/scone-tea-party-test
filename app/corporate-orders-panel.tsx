"use client";

import { useMemo, useState } from "react";
import type { CorporateAccount, HistoricalCorporateOrder } from "@/lib/corporate-portal";
import type { CorporateSubmission } from "@/lib/corporate-submissions";
import { buildCorporateDeskOrders, type DeskCorporateOrder } from "@/lib/corporate-order-desk";
import { issueOrderMark, useOrderMarks } from "@/lib/corporate-order-marks";
import type { MenuItem, UnifiedOrder } from "@/lib/mock-data";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white hover:bg-[#682736] disabled:cursor-not-allowed disabled:bg-[#c9b2b8]";

const secondaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold text-[#2c241c] hover:bg-[#faf6ef] disabled:cursor-not-allowed disabled:opacity-50";

function gbp(value: number): string {
  return `£${(Number.isFinite(value) ? value : 0).toFixed(2)}`;
}

function shortDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function originLabel(origin: DeskCorporateOrder["origin"]): string {
  if (origin === "history") return "Saved history";
  if (origin === "snapshot") return "Wix snapshot";
  if (origin === "invoice") return "Seed invoice";
  return "Portal submission";
}

function wixBadge(note: string): string {
  const lower = note.toLowerCase();
  if (lower.includes("not committed") || lower.includes("waiting to accept")) return "Not committed to Wix";
  if (lower.includes("saved snapshot") || lower.includes("was not changed")) return "On saved snapshot";
  return "Wix commit held";
}

function Badge({ tone, children }: { tone: "good" | "wait" | "plain"; children: string }) {
  const toneClass =
    tone === "good"
      ? "bg-[#e5f4ea] text-[#1f6b45]"
      : tone === "wait"
        ? "bg-[#fff1d6] text-[#8a4b12]"
        : "bg-[#efe7dc] text-[#5c5146]";
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold tracking-wide ${toneClass}`}>{children}</span>;
}

function OrderCard({
  row,
  onAccept,
  onCommit,
  onIssue,
}: {
  row: DeskCorporateOrder;
  onAccept: (id: string) => void;
  onCommit: (id: string) => void;
  onIssue: (row: DeskCorporateOrder) => void;
}) {
  const visible = row.lines.slice(0, 6);
  const hidden = row.lines.length - visible.length;
  const invoiceLabel = row.invoice === "reissued" ? "Reissued" : row.invoice === "issued" ? "Issued" : "Not issued yet";
  const wixLabel = wixBadge(row.wixNote);
  return (
    <article className="rounded-lg border border-[#e4d5c3] bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{row.companyName}</h3>
          <p className="text-sm text-[#5c5146]">
            {`${row.id} · ${shortDate(row.deliveryDate)} · ${row.deliveryWindow}`}
          </p>
          <p className="text-sm text-[#5c5146]">{`${originLabel(row.origin)} · ${row.contactName}`}</p>
        </div>
        <p className="text-sm font-semibold">{gbp(row.total)}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Badge tone={row.payment === "PAID" ? "good" : "wait"}>{row.payment === "PAID" ? "Paid" : "Unpaid"}</Badge>
        <Badge tone={row.invoice === "not-issued" ? "wait" : "plain"}>{invoiceLabel}</Badge>
        <Badge tone={row.confirmed ? "good" : "wait"}>{row.confirmed ? "Confirmed" : "Waiting to accept"}</Badge>
        <Badge tone={wixLabel === "Not committed to Wix" ? "wait" : "plain"}>{wixLabel}</Badge>
        {row.canceled ? <Badge tone="wait">Canceled</Badge> : null}
      </div>
      <p className="mt-2 text-sm text-[#5c5146]">{row.invoiceNote}</p>
      <p className="mt-1 text-sm text-[#5c5146]">{row.wixNote}</p>
      {visible.length > 0 ? (
        <ul className="mt-3 space-y-1 text-sm">
          {visible.map((line, index) => (
            <li key={`${row.id}-${index}`}>
              {`${line.quantity}× ${line.name}${line.detail ? `, ${line.detail}` : ""}`}
            </li>
          ))}
          {hidden > 0 ? <li className="text-[#5c5146]">{`And ${hidden} more lines.`}</li> : null}
        </ul>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {row.pending ? (
          <button type="button" className={primaryClass} onClick={() => onAccept(row.id)}>
            Accept order
          </button>
        ) : null}
        <button type="button" className={secondaryClass} onClick={() => onIssue(row)}>
          {row.invoice === "not-issued" ? "Issue invoice" : "Reissue invoice"}
        </button>
        <button type="button" className={secondaryClass} disabled={!row.canCommit} onClick={() => onCommit(row.id)}>
          Commit to Wix
        </button>
      </div>
    </article>
  );
}

export default function CorporateOrdersPanel({
  historical,
  orders,
  submissions,
  accounts,
  catalog,
  reviewNote,
  onAccept,
  onCommit,
}: {
  historical: HistoricalCorporateOrder[];
  orders: UnifiedOrder[];
  submissions: readonly CorporateSubmission[];
  accounts: CorporateAccount[];
  catalog: MenuItem[];
  reviewNote: string;
  onAccept: (id: string) => void;
  onCommit: (id: string) => void;
}) {
  const marks = useOrderMarks();
  const [actionNote, setActionNote] = useState("");
  const rows = useMemo(
    () => buildCorporateDeskOrders({ historical, orders, submissions, accounts, catalog, marks }),
    [historical, orders, submissions, accounts, catalog, marks],
  );
  const pending = rows.filter((row) => row.pending);

  function issue(row: DeskCorporateOrder) {
    issueOrderMark(row.id, row.invoice, row.reissueCount, row.invoiceId);
    setActionNote(row.invoice === "not-issued" ? `Invoice details issued for ${row.id}.` : `Invoice details reissued for ${row.id}.`);
  }

  return (
    <section className="mt-6" aria-label="Corporate orders">
      <h2 className="text-xl font-semibold">Corporate orders</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
        Saved history, snapshot bookings, seed invoices, and portal submissions are listed here. Accept a waiting order before Commit to Wix. Commit stays in test mode and does not change the live Wix site.
      </p>
      {reviewNote ? (
        <p role="status" className="mt-3 rounded-md border border-[#b7d7c4] bg-[#f1faf4] px-3 py-2 text-sm text-[#1f6b45]">
          {reviewNote}
        </p>
      ) : null}
      {actionNote ? (
        <p role="status" className="mt-3 rounded-md border border-[#b7d7c4] bg-[#f1faf4] px-3 py-2 text-sm text-[#1f6b45]">
          {actionNote}
        </p>
      ) : null}
      <details open className="mt-4 rounded-lg border border-[#e4d5c3] bg-[#faf6ef]">
        <summary className="cursor-pointer px-4 py-3 text-base font-semibold">
          {`Corporate orders pending to be accepted (${pending.length})`}
        </summary>
        <div className="space-y-3 px-4 pb-4">
          {pending.length === 0 ? (
            <p className="text-sm text-[#5c5146]">No orders are waiting to be accepted.</p>
          ) : (
            pending.map((row) => <OrderCard key={row.id} row={row} onAccept={onAccept} onCommit={onCommit} onIssue={issue} />)
          )}
        </div>
      </details>
      <details open className="mt-4 rounded-lg border border-[#e4d5c3] bg-[#faf6ef]">
        <summary className="cursor-pointer px-4 py-3 text-base font-semibold">
          {`All corporate orders (${rows.length})`}
        </summary>
        <div className="space-y-3 px-4 pb-4">
          {rows.length === 0 ? (
            <p className="text-sm text-[#5c5146]">No corporate orders are saved yet.</p>
          ) : (
            rows.map((row) => <OrderCard key={row.id} row={row} onAccept={onAccept} onCommit={onCommit} onIssue={issue} />)
          )}
        </div>
      </details>
    </section>
  );
}
