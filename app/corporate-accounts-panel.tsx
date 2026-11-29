"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import {
  customerProfits,
  customersIn,
  invoiceMessage,
  mailtoHref,
  ordersForCustomer,
  REISSUE_DUE,
  SESSION_TODAY,
  summariseAccounts,
  type CorporateInvoice,
} from "@/lib/corporate-accounts";
import type { BakeSettings, CatalogueItem, EditableRecipe } from "@/lib/costing";
import type { HistoricalCorporateOrder } from "@/lib/corporate-portal";
import type { MenuItem, RecipeMatrixItem, UnifiedOrder } from "@/lib/mock-data";
import { downloadDocumentPdf, downloadInvoicePdf } from "@/lib/invoice-pdf";
import { deskOrderToInvoice, orderToInvoice, type InvoiceDocumentModel } from "@/lib/invoice-view";
import { termsFor } from "@/lib/invoice-template-store";
import DeskSaveStatus from "@/app/desk-save-status";
import { InvoiceDocument, InvoiceTemplateButton } from "@/app/invoice-document";
import { useCompanyAccounts } from "@/lib/company-registry";
import { useClientPlaces } from "@/lib/client-places-store";
import { companyKey } from "@/lib/client-places";
import { useCorporateSubmissions } from "@/lib/corporate-submissions";
import { issueOrderMark, setOrderPayment, useOrderMarks } from "@/lib/corporate-order-marks";
import {
  buildCorporateDeskOrders,
  invoiceBookLabel,
  invoiceBookStatus,
  matchesCorporateFilter,
  matchesInvoiceSearch,
  type DeskCorporateOrder,
} from "@/lib/corporate-order-desk";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function weekdayIndex(year: number, month: number, day: number): number {
  const offsets = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const adjustedYear = month < 3 ? year - 1 : year;
  return (
    (adjustedYear +
      Math.floor(adjustedYear / 4) -
      Math.floor(adjustedYear / 100) +
      Math.floor(adjustedYear / 400) +
      offsets[month - 1] +
      day) %
    7
  );
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return `${WEEKDAYS[weekdayIndex(year, month, day)]} ${day} ${MONTHS[month - 1]} ${year}`;
}

function gbp(value: number): string {
  return `£${(Number.isFinite(value) ? value : 0).toFixed(2)}`;
}

const controlClass =
  "w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c] shadow-sm outline-none focus:border-[#7d3044] focus:ring-2 focus:ring-[#7d3044]/30";

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white hover:bg-[#682736] disabled:cursor-not-allowed disabled:bg-[#c9b2b8]";

const secondaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold text-[#2c241c] hover:bg-[#faf6ef] disabled:cursor-not-allowed disabled:opacity-60";

const STATUS_CLASS: Record<string, string> = {
  ISSUED: "bg-[#fff1d6] text-[#8a4b12]",
  OVERDUE: "bg-[#fff1ef] text-[#8a2b2b]",
  PAID: "bg-[#e5f4ea] text-[#1f6b45]",
  REISSUED: "bg-[#f3e4ea] text-[#7d3044]",
  NOT_ISSUED: "bg-[#efe7dc] text-[#5c5146]",
};

function rowAsInvoice(row: DeskCorporateOrder): CorporateInvoice {
  const status = invoiceBookStatus(row);
  return {
    id: row.invoiceId || row.id,
    companyName: row.companyName,
    email: row.email,
    issueDate: row.issueDate,
    dueDate: row.dueDate || row.issueDate,
    amount: row.total,
    status: status === "NOT_ISSUED" ? "ISSUED" : status,
    paidDate: row.paidDate || undefined,
    reissueCount: row.reissueCount,
    summary: row.invoiceNote,
    lines: row.lines.map((line) => ({
      description: [line.name, line.detail].filter(Boolean).join(", "),
      quantity: line.quantity,
      price: line.unitPrice,
    })),
  };
}

interface EmailDraft {
  invoiceId: string;
  to: string;
  subject: string;
  body: string;
}

interface EmailLogEntry {
  id: string;
  invoiceId: string;
  to: string;
  subject: string;
  body: string;
}

export default function CorporateAccountsPanel({
  view = "summary",
  onOpenBook,
  orders,
  historicalOrders,
  catalog,
  matrix,
  catalogue,
  recipes,
  bakeSettings,
  defaultFrom,
  defaultTo,
  menuPrices,
  logo,
  pendingOrderId,
  part = "all",
}: {
  view?: "summary" | "book";
  onOpenBook?: () => void;
  orders: UnifiedOrder[];
  historicalOrders: HistoricalCorporateOrder[];
  catalog: MenuItem[];
  matrix: RecipeMatrixItem[];
  catalogue: CatalogueItem[];
  recipes: EditableRecipe[];
  bakeSettings: BakeSettings;
  defaultFrom: string;
  defaultTo: string;
  menuPrices?: Map<string, number>;
  logo?: string;
  pendingOrderId?: string | null;
  part?: "all" | "invoices" | "ledger";
}) {
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ISSUED" | "OVERDUE" | "PAID" | "REISSUED">("ALL");
  const [invoiceQuery, setInvoiceQuery] = useState("");
  const [invoiceCompany, setInvoiceCompany] = useState("all");
  const [emailDraft, setEmailDraft] = useState<EmailDraft | null>(null);
  const [emailNotice, setEmailNotice] = useState("");
  const [emailLog, setEmailLog] = useState<EmailLogEntry[]>([]);
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [customerQuery, setCustomerQuery] = useState("");
  const [sortKey, setSortKey] = useState<"customer" | "orders" | "gross" | "supplyCost" | "profit" | "margin">("profit");
  const [sortAsc, setSortAsc] = useState(false);
  const [bookPreview, setBookPreview] = useState<InvoiceDocumentModel | null>(null);
  const priceMap = menuPrices ?? new Map(catalog.map((item) => [item.name.trim().toLowerCase(), item.priceVariants[0]?.price ?? 0]));
  const pendingOrder = pendingOrderId ? orders.find((order) => order.id === pendingOrderId) ?? null : null;
  const pendingModel = pendingOrder ? orderToInvoice(pendingOrder, priceMap) : null;
  const shownInvoice = bookPreview ?? pendingModel;

  const report = useMemo(
    () => summariseAccounts(orders, historicalOrders, catalog, from, to, matrix, catalogue, recipes, bakeSettings),
    [bakeSettings, catalog, catalogue, from, historicalOrders, matrix, orders, recipes, to],
  );
  const customers = useMemo(() => customersIn(report.rows), [report.rows]);
  const profits = useMemo(() => customerProfits(report.rows), [report.rows]);
  const visibleProfits = useMemo(() => {
    const needle = customerQuery.trim().toLowerCase();
    const filtered = needle ? profits.filter((row) => row.customer.toLowerCase().includes(needle)) : profits;
    const sorted = [...filtered].sort((a, b) => {
      const left = a[sortKey];
      const right = b[sortKey];
      const compared = typeof left === "string" ? left.localeCompare(String(right), "en-GB") : Number(left) - Number(right);
      return sortAsc ? compared : -compared;
    });
    return sorted;
  }, [customerQuery, profits, sortAsc, sortKey]);
  const customerOrders = useMemo(() => ordersForCustomer(report.rows, customerQuery), [customerQuery, report.rows]);
  const customerExact = customers.some((name) => name.toLowerCase() === customerQuery.trim().toLowerCase());
  const customerTotal = customerOrders.reduce((sum, order) => sum + order.total, 0);
  const customerSupply = customerOrders.reduce((sum, order) => sum + order.supplyCost, 0);
  const accounts = useCompanyAccounts();
  const marks = useOrderMarks();
  const submissions = useCorporateSubmissions();
  const places = useClientPlaces();
  const invoiceRows = useMemo(
    () => buildCorporateDeskOrders({
      historical: historicalOrders,
      orders,
      submissions,
      accounts,
      catalog,
      marks,
      places,
      today: SESSION_TODAY,
    }),
    [accounts, catalog, historicalOrders, marks, orders, places, submissions],
  );
  const invoiceCompanies = useMemo(() => {
    const names = new Map<string, string>();
    for (const row of invoiceRows) {
      const key = companyKey(row.companyName);
      if (!names.has(key)) names.set(key, row.companyName);
    }
    return [...names.entries()].sort((a, b) => a[1].localeCompare(b[1], "en-GB"));
  }, [invoiceRows]);
  const invoiceCompanyRows = invoiceRows.filter((row) => invoiceCompany === "all" || companyKey(row.companyName) === invoiceCompany);
  const visibleInvoices = invoiceCompanyRows.filter((row) => {
    const filter = statusFilter === "ALL" ? "all" : statusFilter === "ISSUED" ? "issued" : statusFilter === "OVERDUE" ? "overdue" : statusFilter === "PAID" ? "paid" : "reissued";
    return matchesCorporateFilter(row, filter) && matchesInvoiceSearch(row, invoiceQuery);
  });
  const rangeInvalid = Boolean(from && to && from > to);
  const templateCompanies = useMemo(() => {
    const names = new Set(accounts.map((account) => account.companyName));
    for (const order of orders) {
      const name = order.companyName?.trim();
      if (name) names.add(name);
    }
    return [...names].sort((left, right) => left.localeCompare(right, "en-GB"));
  }, [accounts, orders]);

  function markPaid(row: DeskCorporateOrder) {
    const next = row.payment === "PAID" ? "UNPAID" : "PAID";
    setOrderPayment(row.id, next, next === "PAID" ? SESSION_TODAY : undefined);
  }

  function reissue(row: DeskCorporateOrder) {
    issueOrderMark(row.id, row.invoice, row.reissueCount, row.invoiceId, REISSUE_DUE, SESSION_TODAY);
  }

  useEffect(() => {
    if (!pendingOrderId) return;
    document.getElementById("live-invoice")?.scrollIntoView({ block: "start" });
  }, [pendingOrderId]);

  function openEmail(invoice: CorporateInvoice) {
    downloadInvoicePdf(invoice, termsFor(invoice.companyName));
    const message = invoiceMessage(invoice);
    const body = `${message.body}\n\nThe invoice PDF has downloaded. Attach that file before you send.`;
    setEmailDraft({ invoiceId: invoice.id, ...message, body });
    setEmailNotice("The invoice PDF has downloaded. Attach that file to the email. This desk cannot place the file on the email by itself.");
    window.location.href = mailtoHref({ ...message, body });
  }

  function saveEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!emailDraft) return;
    const entry: EmailLogEntry = {
      id: `email-${emailLog.length + 1}`,
      invoiceId: emailDraft.invoiceId,
      to: emailDraft.to.trim(),
      subject: emailDraft.subject.trim(),
      body: emailDraft.body,
    };
    setEmailLog((current) => [entry, ...current]);
    setEmailNotice(`Saved ${entry.invoiceId} for ${entry.to} in this session. No message left this browser.`);
  }

  const rangedInvoices = invoiceRows.filter((row) => (!from || row.issueDate >= from) && (!to || row.issueDate <= to));
  const billed = rangedInvoices.reduce((sum, row) => sum + row.total, 0);
  const paid = rangedInvoices.filter((row) => row.payment === "PAID").reduce((sum, row) => sum + row.total, 0);
  const outstanding = rangedInvoices.filter((row) => row.payment !== "PAID").reduce((sum, row) => sum + row.total, 0);

  if (view === "summary") {
    return (
      <section className="mt-6" role="tabpanel" aria-label="Account overview">
        <h2 className="text-xl font-semibold">Account and business overview</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
          Totals for the selected dates. Invoices, receipts, and the full cost pages are under Backend analytics and modeling.
        </p>
        <div className="mt-3 grid max-w-xl gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium">From</span>
            <input className={controlClass} type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">To</span>
            <input className={controlClass} type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
        </div>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-[#e4d5c3] bg-white p-4">
            <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Total billed</dt>
            <dd className="text-2xl font-semibold">{gbp(billed)}</dd>
          </div>
          <div className="rounded-lg border border-[#e4d5c3] bg-white p-4">
            <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Total paid</dt>
            <dd className="text-2xl font-semibold">{gbp(paid)}</dd>
          </div>
          <div className="rounded-lg border border-[#e4d5c3] bg-white p-4">
            <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Outstanding payments</dt>
            <dd className="text-2xl font-semibold">{gbp(outstanding)}</dd>
          </div>
        </dl>
        <p className="mt-4 max-w-3xl text-sm leading-6 text-[#5c5146]">
          {`In this range, ingredient packs come to ${gbp(report.summary.morrisons)} across ${report.summary.orderCount} orders. Margin after those packs is ${gbp(report.summary.margin)}${report.summary.costPercent === null ? "" : `, about ${report.summary.costPercent}% of sales in ingredients`}.`}
        </p>
        {onOpenBook ? (
          <button type="button" className={`${secondaryClass} mt-4`} onClick={onOpenBook}>
            Open invoices
          </button>
        ) : null}
      </section>
    );
  }

  return (
    <section className="mt-6 space-y-8" role="tabpanel" aria-label="Corporate accounts">
      {part !== "ledger" && shownInvoice ? (
        <InvoiceDocument
          model={shownInvoice}
          logo={logo}
          onDownload={(terms) => downloadDocumentPdf(shownInvoice, terms)}
        />
      ) : null}
      {part !== "ledger" ? <div>
        <InvoiceTemplateButton companies={templateCompanies} />
        <h2 className="mt-4 text-xl font-semibold">Invoices (Issued & Overdue)</h2>
        <p className="mt-1 text-sm leading-6 text-[#5c5146]">
          This book uses the same corporate invoice records as Corporate orders. Paid, unpaid, overdue, reissued, and Wix states stay together in this browser and are copied to the database when it is configured. Nothing is sent to Wix.
        </p>
        <DeskSaveStatus />
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Invoice status">
          {(["ALL", "ISSUED", "OVERDUE", "PAID", "REISSUED"] as const).map((status) => {
            const filter = status === "ALL" ? "all" : status === "ISSUED" ? "issued" : status === "OVERDUE" ? "overdue" : status === "PAID" ? "paid" : "reissued";
            const count = invoiceCompanyRows.filter((row) => matchesCorporateFilter(row, filter) && matchesInvoiceSearch(row, invoiceQuery)).length;
            return (
              <button
                key={status}
                type="button"
                className={statusFilter === status ? primaryClass : secondaryClass}
                onClick={() => setStatusFilter(status)}
              >
                {status === "ALL" ? `All (${count})` : `${status} (${count})`}
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row">
          <label className="block max-w-md flex-1 text-sm">
            <span className="mb-1 block font-medium">Search invoices and orders</span>
            <input
              className={controlClass}
              value={invoiceQuery}
              onChange={(event) => setInvoiceQuery(event.target.value)}
              placeholder="Company, invoice, order, PO, amount, or status"
              aria-label="Search invoices and orders"
            />
          </label>
          <label className="block max-w-sm text-sm">
            <span className="mb-1 block font-medium">Company</span>
            <select className={controlClass} value={invoiceCompany} onChange={(event) => setInvoiceCompany(event.target.value)}>
              <option value="all">All companies</option>
              {invoiceCompanies.map(([key, name]) => (
                <option key={key} value={key}>{name}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-4 overflow-x-auto rounded-lg border border-[#e4d5c3] bg-white">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[#fffaf3] text-xs tracking-wide text-[#5c5146] uppercase">
              <tr>
                <th className="px-3 py-2 font-semibold">Invoice</th>
                <th className="px-3 py-2 font-semibold">Company</th>
                <th className="px-3 py-2 font-semibold">Due</th>
                <th className="px-3 py-2 font-semibold">Amount</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleInvoices.map((row) => {
                const status = invoiceBookStatus(row);
                return (
                <tr key={row.id} className="border-t border-[#eadfce] align-top">
                  <td className="px-3 py-3">
                    <p className="font-semibold">{row.invoiceId || "Not issued yet"}</p>
                    <p className="text-xs text-[#5c5146]">{row.id}</p>
                    <p className="text-xs text-[#5c5146]">Issued {formatDate(row.issueDate)}</p>
                    {row.reissueCount > 0 ? (
                      <p className="text-xs text-[#5c5146]">Reissue {row.reissueCount}</p>
                    ) : null}
                    {row.paidDate ? <p className="text-xs text-[#1f6b45]">Paid {formatDate(row.paidDate)}</p> : null}
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-medium">{row.companyName}</p>
                    <div className="max-w-xs text-xs leading-5 text-[#5c5146]">
                      {row.lines.map((line, index) => (
                        <p key={`${row.id}-${index}`}>{`${line.quantity} x ${[line.name, line.detail].filter(Boolean).join(", ")} @ £${line.unitPrice.toFixed(2)}`}</p>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{row.dueDate ? formatDate(row.dueDate) : "Not issued"}</td>
                  <td className="px-3 py-3 font-semibold whitespace-nowrap">{gbp(row.total)}</td>
                  <td className="px-3 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold tracking-wide ${STATUS_CLASS[status]}`}>
                      {invoiceBookLabel(status)}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={secondaryClass} onClick={() => markPaid(row)}>
                        {row.payment === "PAID" ? "Mark as unpaid" : "Mark as paid"}
                      </button>
                      <button type="button" className={secondaryClass} onClick={() => reissue(row)}>
                        {row.invoice === "not-issued" ? "Issue invoice" : "Reissue"}
                      </button>
                      <button
                        type="button"
                        className={secondaryClass}
                        onClick={() => {
                          setBookPreview(deskOrderToInvoice(row));
                          window.setTimeout(() => document.getElementById("live-invoice")?.scrollIntoView({ block: "start" }), 50);
                        }}
                      >
                        View invoice
                      </button>
                      <button type="button" className={secondaryClass} onClick={() => openEmail(rowAsInvoice(row))}>
                        <Mail aria-hidden="true" size={16} />
                        Send via email
                      </button>
                    </div>
                  </td>
                </tr>
                );
              })}
              {visibleInvoices.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-[#5c5146]" colSpan={6}>No invoices match this search.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {emailLog.length > 0 ? (
          <div className="mt-4 rounded-lg border border-[#e4d5c3] bg-[#fffaf3] p-4">
            <h3 className="font-semibold">Session email log</h3>
            <ul className="mt-2 space-y-2 text-sm">
              {emailLog.map((entry) => (
                <li key={entry.id}>
                  <span className="font-semibold">{entry.invoiceId}</span> to {entry.to}: {entry.subject}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div> : null}

      {part !== "invoices" ? <>
      <div>
        <h2 className="text-xl font-semibold">Account overview</h2>
        <p className="mt-1 text-sm leading-6 text-[#5c5146]">
          Orders in this range, including Wix bookings and company history, set against the Morrisons packs those
          recipes need. Bookings without a stored price use the shop list price. Canceled orders are left out.
        </p>
        <div className="mt-3 grid max-w-xl gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block font-medium">From</span>
            <input className={controlClass} type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">To</span>
            <input className={controlClass} type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
        </div>
        {rangeInvalid ? (
          <p className="mt-3 text-sm text-[#8a2b2b]" role="alert">
            From is after To. Choose a range that starts on the earlier date.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-lg border border-[#e4d5c3] bg-white p-4">
              <p className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Orders</p>
              <p className="mt-1 text-2xl font-semibold">{report.summary.orderCount}</p>
              <p className="text-sm text-[#5c5146]">Gross {gbp(report.summary.gross)}</p>
            </article>
            <article className="rounded-lg border border-[#e4d5c3] bg-white p-4">
              <p className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Morrisons spend</p>
              <p className="mt-1 text-2xl font-semibold">{gbp(report.summary.morrisons)}</p>
              <p className="text-sm text-[#5c5146]">{report.summary.packCount} packs</p>
            </article>
            <article className="rounded-lg border border-[#e4d5c3] bg-white p-4">
              <p className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Ingredient cost</p>
              <p className="mt-1 text-2xl font-semibold">
                {report.summary.costPercent === null ? "n/a" : `${report.summary.costPercent}%`}
              </p>
              <p className="text-sm text-[#5c5146]">of order value</p>
            </article>
            <article className="rounded-lg border border-[#e4d5c3] bg-white p-4">
              <p className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Gross margin</p>
              <p className="mt-1 text-2xl font-semibold">{gbp(report.summary.margin)}</p>
              <p className="text-sm text-[#5c5146]">Order value minus Morrisons packs</p>
            </article>
          </div>
        )}
      </div>

      <div>
        <h2 className="text-xl font-semibold">Customer profit and margin</h2>
        <p className="mt-1 text-sm leading-6 text-[#5c5146]">
          Gross spend is the order value in this date range. Ingredient cost uses each line&apos;s recipe,
          including Morrisons packs and other supplier items. Search, or click a column, to compare customers.
        </p>
        <div className="mt-3 overflow-x-auto rounded-lg border border-[#e4d5c3] bg-white">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[#fffaf3] text-xs tracking-wide text-[#5c5146] uppercase">
              <tr>
                {(
                  [
                    ["customer", "Customer"],
                    ["orders", "Orders"],
                    ["gross", "Gross spend"],
                    ["supplyCost", "Ingredient cost"],
                    ["profit", "Gross profit"],
                    ["margin", "Margin"],
                  ] as const
                ).map(([key, label]) => (
                  <th key={key} className="px-3 py-2 font-semibold">
                    <button
                      type="button"
                      className="font-semibold"
                      onClick={() => {
                        if (sortKey === key) setSortAsc((current) => !current);
                        else {
                          setSortKey(key);
                          setSortAsc(key === "customer");
                        }
                      }}
                    >
                      {label}
                      {sortKey === key ? (sortAsc ? " ↑" : " ↓") : ""}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleProfits.map((row) => (
                <tr key={row.customer} className="border-t border-[#eadfce]">
                  <td className="px-3 py-2">
                    <button type="button" className="font-medium text-[#7d3044]" onClick={() => setCustomerQuery(row.customer)}>
                      {row.customer}
                    </button>
                  </td>
                  <td className="px-3 py-2">{row.orders}</td>
                  <td className="px-3 py-2">{gbp(row.gross)}</td>
                  <td className="px-3 py-2">{gbp(row.supplyCost)}</td>
                  <td className="px-3 py-2">{gbp(row.profit)}</td>
                  <td className="px-3 py-2">{row.margin}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h2 className="mt-8 text-xl font-semibold">Individual customer spend</h2>
        <p className="mt-1 text-sm leading-6 text-[#5c5146]">
          Search or pick a company or customer inside the date range above.
        </p>
        <label className="mt-3 block max-w-md text-sm">
          <span className="mb-1 block font-medium">Customer or company</span>
          <input
            className={controlClass}
            list="account-customers"
            value={customerQuery}
            onChange={(event) => setCustomerQuery(event.target.value)}
            placeholder="Biocomposits, Leoni, or a booking name"
          />
        </label>
        <datalist id="account-customers">
          {customers.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        {customerQuery.trim() && customerOrders.length === 0 ? (
          <p className="mt-3 text-sm text-[#5c5146]">No orders for that customer in this range.</p>
        ) : null}
        {customerQuery.trim() && customerOrders.length > 0 && !customerExact && new Set(customerOrders.map((order) => order.customer)).size > 1 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {[...new Set(customerOrders.map((order) => order.customer))].map((name) => (
              <button key={name} type="button" className={secondaryClass} onClick={() => setCustomerQuery(name)}>
                {name}
              </button>
            ))}
          </div>
        ) : null}
        {customerQuery.trim() && customerOrders.length > 0 && (customerExact || new Set(customerOrders.map((order) => order.customer)).size === 1) ? (
          <div className="mt-4 rounded-lg border border-[#e4d5c3] bg-white p-4">
            <p className="text-lg font-semibold">{customerOrders[0].customer}</p>
            <dl className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
              <div>
                <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Orders</dt>
                <dd className="text-xl font-semibold">{customerOrders.length}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Gross spend</dt>
                <dd className="text-xl font-semibold">{gbp(customerTotal)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Average order</dt>
                <dd className="text-xl font-semibold">{gbp(customerTotal / customerOrders.length)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Ingredient cost</dt>
                <dd className="text-xl font-semibold">{gbp(customerSupply)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Gross profit</dt>
                <dd className="text-xl font-semibold">{gbp(customerTotal - customerSupply)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Profit margin</dt>
                <dd className="text-xl font-semibold">
                  {customerTotal > 0 ? `${Math.round(((customerTotal - customerSupply) / customerTotal) * 1000) / 10}%` : "0%"}
                </dd>
              </div>
            </dl>
            <h3 className="mt-4 font-semibold">Recent orders</h3>
            <ul className="mt-2 space-y-3">
              {customerOrders.slice(0, 8).map((order) => (
                <li key={order.id} className="border-t border-[#eadfce] pt-3 text-sm">
                  <p className="font-semibold">
                    {formatDate(order.deliveryDate)} · {order.id} · {gbp(order.total)}
                  </p>
                  <p className="text-[#5c5146]">{order.summary}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      </> : null}

      {emailDraft && part !== "ledger" ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center p-4 sm:items-center">
          <button
            type="button"
            className="absolute inset-0 bg-[#2c241c]/50"
            aria-label="Close email preview"
            onClick={() => setEmailDraft(null)}
          />
          <form
            onSubmit={saveEmail}
            role="dialog"
            aria-labelledby="invoice-email-title"
            className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-auto rounded-lg bg-white p-5 shadow-xl"
          >
            <h3 id="invoice-email-title" className="text-lg font-semibold">
              Email {emailDraft.invoiceId}
            </h3>
            <p className="mt-1 text-sm text-[#5c5146]">
              Preview the note, open it in your email app, or keep a copy in this session.
            </p>
            <label className="mt-4 block text-sm">
              <span className="mb-1 block font-medium">To</span>
              <input
                className={controlClass}
                type="email"
                value={emailDraft.to}
                onChange={(event) => setEmailDraft({ ...emailDraft, to: event.target.value })}
                required
              />
            </label>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium">Subject</span>
              <input
                className={controlClass}
                value={emailDraft.subject}
                onChange={(event) => setEmailDraft({ ...emailDraft, subject: event.target.value })}
                required
              />
            </label>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium">Message</span>
              <textarea
                className={`${controlClass} min-h-40`}
                value={emailDraft.body}
                onChange={(event) => setEmailDraft({ ...emailDraft, body: event.target.value })}
              />
            </label>
            {emailNotice ? (
              <p className="mt-3 text-sm text-[#1f6b45]" role="status">
                {emailNotice}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <a className={primaryClass} href={mailtoHref(emailDraft)}>
                Open in email app
              </a>
              <button type="submit" className={secondaryClass}>
                Save to session log
              </button>
              <button type="button" className={secondaryClass} onClick={() => setEmailDraft(null)}>
                Close
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  );
}
