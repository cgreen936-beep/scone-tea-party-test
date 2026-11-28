"use client";

import { useMemo, useState } from "react";
import type { CorporateAccount, HistoricalCorporateOrder } from "@/lib/corporate-portal";
import type { CorporateSubmission } from "@/lib/corporate-submissions";
import { SESSION_TODAY } from "@/lib/corporate-accounts";
import { companyKey } from "@/lib/client-places";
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

function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

type OrderFilter = "all" | "pending" | "unpaid" | "overdue" | "reissued" | "uncommitted";

const FILTERS: Array<{ id: OrderFilter; label: string }> = [
  { id: "all", label: "All corporate orders" },
  { id: "pending", label: "Pending acceptance" },
  { id: "unpaid", label: "Unpaid" },
  { id: "overdue", label: "Overdue" },
  { id: "reissued", label: "Reissued" },
  { id: "uncommitted", label: "Not yet committed to Wix" },
];

function matchesFilter(row: DeskCorporateOrder, filter: OrderFilter): boolean {
  if (filter === "pending") return row.pending;
  if (filter === "unpaid") return row.payment !== "PAID";
  if (filter === "overdue") return row.overdue;
  if (filter === "reissued") return row.invoice === "reissued";
  if (filter === "uncommitted") return wixBadge(row.wixNote) === "Not committed to Wix";
  return true;
}

function wixBadge(note: string): string {
  const lower = note.toLowerCase();
  if (lower.includes("not committed") || lower.includes("waiting to accept")) return "Not committed to Wix";
  if (lower.includes("saved snapshot") || lower.includes("was not changed")) return "On saved snapshot";
  return "Wix commit held";
}

function Badge({ tone, children }: { tone: "good" | "wait" | "alert" | "plain"; children: string }) {
  const toneClass =
    tone === "good"
      ? "bg-[#e5f4ea] text-[#1f6b45]"
      : tone === "alert"
        ? "bg-[#f8d7da] text-[#8a2b2b]"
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
  const paymentLabel = row.overdue ? "Overdue" : row.payment === "PAID" ? "Paid" : "Unpaid";
  const wixLabel = wixBadge(row.wixNote);
  const orderDate = shortDate(row.sortDate);
  const delivery = shortDate(row.deliveryDate);
  return (
    <article className="rounded-lg border border-[#e4d5c3] bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{row.companyName}</h3>
          <p className="text-sm text-[#5c5146]">
            {row.sortDate === row.deliveryDate
              ? `${row.id} · Delivery ${delivery} · ${row.deliveryWindow}`
              : `${row.id} · Ordered ${orderDate} · Delivery ${delivery} · ${row.deliveryWindow}`}
          </p>
          <p className="text-sm text-[#5c5146]">{row.poReference ? `PO ${row.poReference}` : "No PO reference"}</p>
          <p className="text-sm text-[#5c5146]">{`${originLabel(row.origin)} · ${row.contactName}`}</p>
        </div>
        <p className="text-sm font-semibold">{gbp(row.total)}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Badge tone={row.overdue ? "alert" : row.payment === "PAID" ? "good" : "wait"}>{paymentLabel}</Badge>
        <Badge tone={row.invoice === "not-issued" ? "wait" : "plain"}>{invoiceLabel}</Badge>
        <Badge tone={row.confirmed ? "good" : "wait"}>{row.confirmed ? "Confirmed" : "Waiting to accept"}</Badge>
        <Badge tone={wixLabel === "Not committed to Wix" ? "wait" : "plain"}>{wixLabel}</Badge>
        {row.canceled ? <Badge tone="wait">Canceled</Badge> : null}
      </div>
      <p className="mt-2 text-sm text-[#5c5146]">
        {row.invoice === "not-issued"
          ? "No due date until the invoice is issued."
          : row.dueDate
            ? `Due ${shortDate(row.dueDate)}${row.overdue ? `. Overdue against ${shortDate(SESSION_TODAY)}.` : "."}`
            : "Invoice issued. No due date was recorded."}
      </p>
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
            Confirm order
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
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [company, setCompany] = useState("all");
  const rows = useMemo(
    () => buildCorporateDeskOrders({ historical, orders, submissions, accounts, catalog, marks, today: SESSION_TODAY }),
    [historical, orders, submissions, accounts, catalog, marks],
  );
  const companies = useMemo(() => {
    const names = new Map<string, string>();
    for (const row of rows) {
      const key = companyKey(row.companyName);
      if (!names.has(key)) names.set(key, row.companyName);
    }
    return [...names.entries()].sort((a, b) => a[1].localeCompare(b[1], "en-GB"));
  }, [rows]);
  const companyRows = rows.filter((row) => company === "all" || companyKey(row.companyName) === company);
  const visible = companyRows.filter((row) => matchesFilter(row, filter));

  function issue(row: DeskCorporateOrder) {
    issueOrderMark(row.id, row.invoice, row.reissueCount, row.invoiceId, addDays(SESSION_TODAY, 30));
    setActionNote(
      row.invoice === "not-issued"
        ? `Invoice details issued for ${row.id}. Due ${shortDate(addDays(SESSION_TODAY, 30))}.`
        : `Invoice details reissued for ${row.id}. Due ${shortDate(addDays(SESSION_TODAY, 30))}.`,
    );
  }

  return (
    <section className="mt-6" aria-label="Corporate orders">
      <h2 className="text-xl font-semibold">Corporate orders</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
        Saved history, snapshot bookings, seed invoices, and portal submissions are listed newest first. Choose a status or a company and the matching orders appear underneath. Confirm a waiting order before Commit to Wix. Commit stays in test mode and does not change the live Wix site. Unpaid invoices become overdue the day after the due date. The desk date for that check is {shortDate(SESSION_TODAY)}.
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
      <div className="mt-4 flex flex-col gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Corporate order status">
          {FILTERS.map((item) => {
            const count = companyRows.filter((row) => matchesFilter(row, item.id)).length;
            const selected = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ${selected ? "bg-[#7d3044] text-white" : "border border-[#e4d5c3] bg-white text-[#2c241c] hover:bg-[#faf6ef]"}`}
                onClick={() => setFilter(item.id)}
              >
                {`${item.label} (${count})`}
              </button>
            );
          })}
        </div>
        <label className="block max-w-sm text-sm">
          <span className="mb-1 block font-medium">Company</span>
          <select
            className="w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c]"
            value={company}
            onChange={(event) => setCompany(event.target.value)}
          >
            <option value="all">All companies</option>
            {companies.map(([key, name]) => (
              <option key={key} value={key}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4 space-y-3">
        <p className="text-sm font-semibold text-[#5c5146]">{`${visible.length} shown, newest first.`}</p>
        {visible.length === 0 ? (
          <p className="text-sm text-[#5c5146]">No corporate orders match this filter.</p>
        ) : (
          visible.map((row) => <OrderCard key={row.id} row={row} onAccept={onAccept} onCommit={onCommit} onIssue={issue} />)
        )}
      </div>
    </section>
  );
}
