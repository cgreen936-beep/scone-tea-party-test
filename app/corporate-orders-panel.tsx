"use client";

import { useMemo, useState } from "react";
import type { CorporateAccount, HistoricalCorporateOrder } from "@/lib/corporate-portal";
import type { CorporateSubmission } from "@/lib/corporate-submissions";
import { SESSION_TODAY } from "@/lib/corporate-accounts";
import { companyKey } from "@/lib/client-places";
import { buildCorporateDeskOrders, matchesCorporateFilter, matchesInvoiceSearch, wixCommitLabel, wixCommitState, type DeskCorporateOrder } from "@/lib/corporate-order-desk";
import { useClientPlaces } from "@/lib/client-places-store";
import { issueOrderMark, setOrderPayment, useOrderMarks } from "@/lib/corporate-order-marks";
import { deskOrderToInvoice } from "@/lib/invoice-view";
import { downloadDocumentPdf } from "@/lib/invoice-pdf";
import type { MenuItem, UnifiedOrder } from "@/lib/mock-data";
import DeskSaveStatus from "@/app/desk-save-status";
import { InvoiceDocument } from "@/app/invoice-document";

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
  return matchesCorporateFilter(row, filter);
}

function companyRank(row: DeskCorporateOrder): number {
  if (row.pending) return 0;
  if (wixCommitState(row.wixNote) === "uncommitted") return 1;
  if (row.overdue) return 2;
  return 3;
}

function commitLabel(row: DeskCorporateOrder): string {
  if (!row.confirmed) return "Confirm before commit";
  if (wixCommitState(row.wixNote) === "held") return "Committed in test mode";
  return "Commit to Wix";
}

function commitHint(row: DeskCorporateOrder): string {
  if (!row.confirmed) return "Confirm the order before Commit to Wix. Nothing is sent to Wix.";
  if (wixCommitState(row.wixNote) === "held") return "Already committed in test mode. Live Wix was not changed.";
  if (!row.canCommit) return "This order stays on the desk. Nothing is sent to Wix.";
  return "Test mode only. Nothing is sent to Wix.";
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

function InvoicePreview({ row, logo, onClose }: { row: DeskCorporateOrder; logo?: string; onClose: () => void }) {
  const model = deskOrderToInvoice(row);
  return (
    <div className="mt-4" aria-label="Invoice preview">
      <InvoiceDocument
        model={model}
        logo={logo}
        anchorId="desk-invoice"
        onClose={onClose}
        onDownload={(terms) => downloadDocumentPdf(model, terms)}
      />
    </div>
  );
}

function OrderCard({
  row,
  logo,
  showInvoice,
  onAccept,
  onCommit,
  onIssue,
  onView,
  onPayment,
  onCloseInvoice,
}: {
  row: DeskCorporateOrder;
  logo?: string;
  showInvoice: boolean;
  onAccept: (id: string) => void;
  onCommit: (id: string) => void;
  onIssue: (row: DeskCorporateOrder) => void;
  onView: (row: DeskCorporateOrder) => void;
  onPayment: (row: DeskCorporateOrder) => void;
  onCloseInvoice: () => void;
}) {
  const visible = row.lines.slice(0, 6);
  const hidden = row.lines.length - visible.length;
  const invoiceLabel = row.invoice === "reissued" ? "Reissued" : row.invoice === "issued" ? "Issued" : "Not issued yet";
  const paymentLabel = row.overdue ? "Overdue" : row.payment === "PAID" ? "Paid" : "Unpaid";
  const wixLabel = wixCommitLabel(row.wixNote);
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
        <button type="button" className={secondaryClass} onClick={() => onView(row)}>
          View invoice
        </button>
        <button type="button" className={secondaryClass} onClick={() => onPayment(row)}>
          {row.payment === "PAID" ? "Mark as unpaid" : "Mark as paid"}
        </button>
        {row.pending ? (
          <button type="button" className={primaryClass} onClick={() => onAccept(row.id)}>
            Confirm order
          </button>
        ) : null}
        <button type="button" className={secondaryClass} onClick={() => onIssue(row)}>
          {row.invoice === "not-issued" ? "Issue invoice" : "Reissue invoice"}
        </button>
        <button
          type="button"
          className={secondaryClass}
          disabled={!row.canCommit}
          title={commitHint(row)}
          onClick={() => {
            if (!row.canCommit) return;
            onCommit(row.id);
          }}
        >
          {commitLabel(row)}
        </button>
      </div>
      {showInvoice ? <InvoicePreview row={row} logo={logo} onClose={onCloseInvoice} /> : null}
    </article>
  );
}

export default function CorporateOrdersPanel({
  historical,
  orders,
  submissions,
  accounts,
  catalog,
  logo,
  reviewNote,
  onAccept,
  onCommit,
}: {
  historical: HistoricalCorporateOrder[];
  orders: UnifiedOrder[];
  submissions: readonly CorporateSubmission[];
  accounts: CorporateAccount[];
  catalog: MenuItem[];
  logo?: string;
  reviewNote: string;
  onAccept: (id: string) => void;
  onCommit: (id: string) => void;
}) {
  const marks = useOrderMarks();
  const [actionNote, setActionNote] = useState("");
  const [filter, setFilter] = useState<OrderFilter>("all");
  const [company, setCompany] = useState("all");
  const [query, setQuery] = useState("");
  const [previewId, setPreviewId] = useState("");
  const places = useClientPlaces();
  const rows = useMemo(
    () => buildCorporateDeskOrders({ historical, orders, submissions, accounts, catalog, marks, places, today: SESSION_TODAY }),
    [historical, orders, submissions, accounts, catalog, marks, places],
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
  const matched = companyRows.filter((row) => matchesFilter(row, filter) && matchesInvoiceSearch(row, query));
  const visible = company === "all"
    ? matched
    : [...matched].sort((a, b) => {
        const rank = companyRank(a) - companyRank(b);
        if (rank !== 0) return rank;
        return b.sortDate.localeCompare(a.sortDate) || b.deliveryDate.localeCompare(a.deliveryDate) || b.id.localeCompare(a.id);
      });
  const preview = rows.find((row) => row.id === previewId) ?? null;

  function payment(row: DeskCorporateOrder) {
    const next = row.payment === "PAID" ? "UNPAID" : "PAID";
    setOrderPayment(row.id, next, next === "PAID" ? SESSION_TODAY : undefined);
    setActionNote(next === "PAID" ? `${row.id} is marked paid and leaves the unpaid and overdue lists.` : `${row.id} is marked unpaid.`);
  }

  function issue(row: DeskCorporateOrder) {
    issueOrderMark(row.id, row.invoice, row.reissueCount, row.invoiceId, addDays(SESSION_TODAY, 30), SESSION_TODAY);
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
        Corporate orders and the invoice book use the same saved records. Search matches company, invoice number, order reference, PO, amount, and status. With one company selected, unaccepted orders come first, then orders not pushed to Wix, then overdue orders, and the rest stay newest first. View invoice opens the branded invoice, with the saved address on Bill to and on Delivery or collection. Mark as paid and Mark as unpaid are saved in this browser and copied to the database when it is configured. Nothing is sent to the live Wix site. Unpaid invoices become overdue the day after the due date. The desk date for that check is {shortDate(SESSION_TODAY)}.
      </p>
      <DeskSaveStatus />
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
        <label className="block max-w-md text-sm">
          <span className="mb-1 block font-medium">Search invoices and orders</span>
          <input
            className="w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c]"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Company, invoice, order, PO, amount, or status"
            aria-label="Search invoices and orders"
          />
        </label>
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
        <p className="text-sm font-semibold text-[#5c5146]">
          {company === "all"
            ? `${visible.length} shown, newest first.`
            : `${visible.length} shown. Unaccepted first, then not pushed to Wix, then overdue, then newest first.`}
        </p>
        {visible.length === 0 ? (
          <p className="text-sm text-[#5c5146]">No corporate orders match this filter.</p>
        ) : (
          visible.map((row) => (
            <OrderCard
              key={row.id}
              row={row}
              logo={logo}
              showInvoice={preview?.id === row.id}
              onAccept={onAccept}
              onCommit={onCommit}
              onIssue={issue}
              onView={(item) => setPreviewId(item.id)}
              onPayment={payment}
              onCloseInvoice={() => setPreviewId("")}
            />
          ))
        )}
      </div>
    </section>
  );
}
