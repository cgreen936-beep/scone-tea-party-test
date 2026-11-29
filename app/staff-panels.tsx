"use client";

import { useEffect, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import {
  buildAssistantWeek,
  localAssistantReply,
  type AssistantCatalogueItem,
  type AssistantOrder,
  type AssistantRecipe,
} from "@/lib/assistant-week";
import { ideasFor, saveIdeas, useIngredientIdeas } from "@/lib/ingredient-idea-store";
import type { IngredientIdea } from "@/lib/ingredient-ideas";
import { localGuardian, localMarketing, type MarketingDrafts } from "@/lib/marketing-copy";
import { saveMorrisonsSetup, useMorrisonsSetup } from "@/lib/morrisons-setup";
import { summariseWixOrders } from "@/lib/wix-analytics";
import { addIsoDays } from "@/lib/uk-date";
import type { CatalogueItem, EditableRecipe } from "@/lib/costing";
import type { UnifiedOrder } from "@/lib/mock-data";

const secondaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold text-[#2c241c] hover:bg-[#faf6ef]";

function orderSale(order: UnifiedOrder, menuPrices: Map<string, number>): number {
  return Math.round(order.lineItems.reduce((sum, line) => {
    const menuPrice = menuPrices.get(line.name.trim().toLowerCase()) ?? 0;
    const unit = line.unitPrice > 0 ? line.unitPrice : menuPrice;
    return sum + line.quantity * unit;
  }, 0) * 100) / 100;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const PRINT_CARDS_PER_COLUMN = 4;

function visibleOrders(orders: UnifiedOrder[], warned: Set<string>, query: string, warningsOnly: boolean): UnifiedOrder[] {
  const needle = query.trim().toLowerCase();
  return orders.filter((order) => {
    if (warningsOnly && !warned.has(order.id)) return false;
    if (!needle) return true;
    const haystack = `${order.id} ${order.deliveryDate} ${order.deliveryWindow} ${order.contactName} ${order.lineItems.map((line) => line.name).join(" ")}`.toLowerCase();
    return haystack.includes(needle);
  });
}

function dayHeading(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return `${String(utc.getUTCDate()).padStart(2, "0")} ${WEEKDAYS[utc.getUTCDay()]}`;
}

function clockLabel(value: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return value.trim();
  const hour = Number(match[1]);
  if (!Number.isFinite(hour)) return value.trim();
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${match[2]} ${suffix}`;
}

function windowLabel(value: string): string {
  const parts = value.split(/\s*-\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length === 2) return `${clockLabel(parts[0])} - ${clockLabel(parts[1])}`;
  return value.trim() || "No time slot";
}

function fulfillmentLabel(order: UnifiedOrder): string {
  return order.fulfillment === "COLLECTION" ? "Pickup" : "Delivery";
}

function customerName(order: UnifiedOrder): string {
  return order.contactName.trim() || order.companyName?.trim() || "Customer";
}

function OrderCardBody({ order, menuPrices, warned }: { order: UnifiedOrder; menuPrices: Map<string, number>; warned: Set<string> }) {
  const warning = warned.has(order.id);
  return (
    <>
      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${warning ? "bg-[#fff4e5] text-[#8a4b12]" : "bg-[#e5f4ea] text-[#1f6b45]"}`}>
        {warning ? "Warning" : "Accepted"}
      </span>
      <p className="mt-1 text-sm font-bold text-[#2c241c]">{customerName(order)}</p>
      <p className="text-xs text-[#5c5146]">{fulfillmentLabel(order)}</p>
      <p className="text-xs text-[#2c241c]">{windowLabel(order.deliveryWindow)}</p>
      <p className="text-sm font-semibold text-[#2c241c]">{`£${orderSale(order, menuPrices).toFixed(2)}`}</p>
    </>
  );
}

function WeekCalendar({
  todayIso,
  orders,
  menuPrices,
  warned,
  query,
  warningsOnly,
  onOpenOrder,
}: {
  todayIso: string;
  orders: UnifiedOrder[];
  menuPrices: Map<string, number>;
  warned: Set<string>;
  query: string;
  warningsOnly: boolean;
  onOpenOrder: (order: UnifiedOrder) => void;
}) {
  const [printing, setPrinting] = useState(false);
  const visible = visibleOrders(orders, warned, query, warningsOnly);
  const total = Math.round(visible.reduce((sum, order) => sum + orderSale(order, menuPrices), 0) * 100) / 100;
  const days = Array.from({ length: 7 }, (_, index) => {
    const iso = todayIso ? addIsoDays(todayIso, index) : "";
    const rows = visible
      .filter((order) => order.deliveryDate === iso)
      .sort((left, right) => left.deliveryWindow.localeCompare(right.deliveryWindow) || left.id.localeCompare(right.id));
    return { iso, heading: iso ? dayHeading(iso) : "", orders: rows };
  });
  const pageCount = Math.max(1, Math.ceil(Math.max(0, ...days.map((day) => day.orders.length)) / PRINT_CARDS_PER_COLUMN));
  const pages = Array.from({ length: todayIso ? pageCount : 0 }, (_, page) =>
    days.map((day) => ({
      ...day,
      orders: day.orders.slice(page * PRINT_CARDS_PER_COLUMN, (page + 1) * PRINT_CARDS_PER_COLUMN),
      showEmpty: page === 0 && day.orders.length === 0,
    })),
  );

  function printWeek() {
    flushSync(() => setPrinting(true));
    document.body.dataset.print = "week";
    const clear = () => {
      delete document.body.dataset.print;
      setPrinting(false);
      window.removeEventListener("afterprint", clear);
    };
    window.addEventListener("afterprint", clear);
    window.print();
  }

  return (
    <section className="rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="Next 7 days">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h3 className="text-lg font-semibold">Next 7 days</h3>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-[#5c5146]">{`${visible.length} orders, sales £${total.toFixed(2)}`}</p>
          <button type="button" className={secondaryClass} onClick={printWeek}>Print / PDF (A4)</button>
        </div>
      </div>
      <p className="mt-1 text-sm text-[#5c5146]">Today through the next 6 days.</p>
      {todayIso ? (
        <div className="mt-3 overflow-x-auto">
          <div className="grid grid-cols-7 gap-2" style={{ minWidth: "64rem" }}>
            {days.map((day) => (
              <div key={day.iso} className="min-w-0 rounded-md bg-[#f6f1e8] p-2">
                <p className="mb-2 text-center text-sm font-semibold">{day.heading}</p>
                {day.orders.length === 0 ? <p className="px-1 py-6 text-center text-xs text-[#5c5146]">No orders</p> : null}
                <div className="space-y-2">
                  {day.orders.map((order) => (
                    <button
                      key={order.id}
                      type="button"
                      className="week-order-card w-full rounded-md border border-[#e4d5c3] bg-white p-2 text-left shadow-sm hover:border-[#7d3044]"
                      onClick={() => onOpenOrder(order)}
                    >
                      <OrderCardBody order={order} menuPrices={menuPrices} warned={warned} />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-3 text-sm text-[#5c5146]">No bookings in this view.</p>
      )}
      {printing && typeof document !== "undefined"
        ? createPortal(
          <div id="week-print-holder">
            {pages.map((page, index) => (
              <section className="week-print-page" key={`week-page-${index}`}>
                <h2 style={{ margin: "0 0 1mm", fontSize: "16pt" }}>Snapshot / Overview</h2>
                <p style={{ margin: "0 0 4mm", fontSize: "11pt" }}>
                  {pages.length > 1 ? `Next 7 days, page ${index + 1} of ${pages.length}` : "Next 7 days"}
                </p>
                <div className="week-print-grid">
                  {page.map((day) => (
                    <div key={day.iso}>
                      <p className="week-print-day">{day.heading}</p>
                      {day.orders.map((order) => (
                        <div key={order.id} className="week-order-card">
                          <OrderCardBody order={order} menuPrices={menuPrices} warned={warned} />
                        </div>
                      ))}
                      {day.showEmpty ? <p className="week-print-empty">No orders</p> : null}
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>,
          document.body,
        )
        : null}
    </section>
  );
}

function BookingBand({
  title,
  detail,
  orders,
  menuPrices,
  warned,
  query,
  warningsOnly,
  collapsed = false,
  onOpenOrder,
  onOpenWarning,
}: {
  title: string;
  detail: string;
  orders: UnifiedOrder[];
  menuPrices: Map<string, number>;
  warned: Set<string>;
  query: string;
  warningsOnly: boolean;
  collapsed?: boolean;
  onOpenOrder: (order: UnifiedOrder) => void;
  onOpenWarning: (date: string) => void;
}) {
  const [open, setOpen] = useState(!collapsed);
  const needle = query.trim().toLowerCase();
  const visible = visibleOrders(orders, warned, query, warningsOnly);
  const total = Math.round(visible.reduce((sum, order) => sum + orderSale(order, menuPrices), 0) * 100) / 100;
  const byDate = new Map<string, UnifiedOrder[]>();
  for (const order of visible) {
    const rows = byDate.get(order.deliveryDate) ?? [];
    rows.push(order);
    byDate.set(order.deliveryDate, rows);
  }
  const expanded = !collapsed || open || needle.length > 0 || warningsOnly;
  const summary = `${visible.length} orders, sales £${total.toFixed(2)}`;
  return (
    <section className="rounded-lg border border-[#e4d5c3] bg-white p-4">
      {collapsed ? (
        <button type="button" className="flex w-full flex-wrap items-end justify-between gap-2 text-left" aria-expanded={expanded} onClick={() => setOpen((current) => !current)}>
          <h3 className="text-lg font-semibold">{title}</h3>
          <p className="text-sm text-[#5c5146]">{expanded ? `Hide. ${summary}` : `Show. ${summary}`}</p>
        </button>
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h3 className="text-lg font-semibold">{title}</h3>
          <p className="text-sm text-[#5c5146]">{summary}</p>
        </div>
      )}
      {expanded ? (
        <>
          <p className="mt-1 text-sm text-[#5c5146]">{detail}</p>
          <div className="mt-3 space-y-3">
            {[...byDate.entries()].map(([date, rows]) => {
              const dayWarned = rows.some((order) => warned.has(order.id));
              return (
                <div key={date}>
                  <p className="text-sm font-semibold">
                    <span style={dayWarned ? { color: "#8a2b2b" } : undefined}>{date}</span>
                    {dayWarned ? (
                      <button type="button" className="ml-2 font-semibold text-[#7d3044] underline" onClick={() => onOpenWarning(date)}>
                        Warning
                      </button>
                    ) : null}
                  </p>
                  <ul className="mt-1 space-y-1">
                    {rows.map((order) => (
                      <li key={order.id}>
                        <button
                          type="button"
                          className="text-left text-sm font-semibold text-[#7d3044] underline"
                          onClick={() => onOpenOrder(order)}
                        >
                          {`${order.id}, ${order.deliveryWindow || "no window"}, £${orderSale(order, menuPrices).toFixed(2)}, ${order.lineItems.length} lines`}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {visible.length === 0 ? <p className="text-sm text-[#5c5146]">No bookings in this view.</p> : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

export function DashboardHome({
  todayIso,
  orders,
  menuPrices,
  warnedOrderIds,
  warningCount,
  warningsSoon,
  lowMargin,
  onOpen,
  onOpenOrder,
}: {
  todayIso: string;
  orders: UnifiedOrder[];
  menuPrices: Map<string, number>;
  warnedOrderIds: string[];
  warningCount: number;
  warningsSoon: boolean;
  lowMargin: Array<{ id: string; name: string; margin: number }>;
  onOpen: (id: "schedule" | "warnings" | "menu" | "accounts" | "backend") => void;
  onOpenOrder: (order: UnifiedOrder) => void;
}) {
  const [query, setQuery] = useState("");
  const [warningsOnly, setWarningsOnly] = useState(false);
  const [showMargins, setShowMargins] = useState(false);
  const warned = new Set(warnedOrderIds);
  const future = todayIso
    ? orders.filter((order) => order.orderStatus !== "CANCELED" && order.deliveryDate >= todayIso).sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate) || a.id.localeCompare(b.id))
    : [];
  const weekEnd = todayIso ? addIsoDays(todayIso, 6) : "";
  const monthEnd = todayIso ? addIsoDays(todayIso, 29) : "";
  const next7 = future.filter((order) => order.deliveryDate <= weekEnd);
  const next30 = future.filter((order) => order.deliveryDate <= monthEnd);
  return (
    <section className="mt-6 space-y-4" aria-label="Snapshot / Overview">
      <div>
        <h2 className="text-xl font-semibold">Snapshot / Overview</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
          Next 7 days stays open. Next 30 days and all future bookings open when the heading is clicked. Open an order to put that day on the schedule so its ingredients propagate. On the longer lists, a date with a warning is shown in red, and the warning link beside it opens the warnings list.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[16rem] flex-1 text-sm">
          Search bookings
          <input
            className="mt-1 w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2"
            value={query}
            placeholder="Order, date, or item"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" checked={warningsOnly} onChange={(event) => setWarningsOnly(event.target.checked)} />
          Show only warnings
        </label>
      </div>
      <WeekCalendar todayIso={todayIso} orders={next7} menuPrices={menuPrices} warned={warned} query={query} warningsOnly={warningsOnly} onOpenOrder={onOpenOrder} />
      <BookingBand title="Next 30 days" detail="Today through the next 29 days. This includes the next 7 days." orders={next30} menuPrices={menuPrices} warned={warned} query={query} warningsOnly={warningsOnly} collapsed onOpenOrder={onOpenOrder} onOpenWarning={() => onOpen("warnings")} />
      <BookingBand title="All future bookings" detail="Every booking from today onward, including the next 7 and 30 days." orders={future} menuPrices={menuPrices} warned={warned} query={query} warningsOnly={warningsOnly} collapsed onOpenOrder={onOpenOrder} onOpenWarning={() => onOpen("warnings")} />
      <button
        type="button"
        onClick={() => onOpen("warnings")}
        className="w-full rounded-lg border p-4 text-left"
        style={warningsSoon ? { borderColor: "#8a2b2b", backgroundColor: "#fff1ef", color: "#8a2b2b" } : { borderColor: "#e4d5c3", backgroundColor: "#fff" }}
      >
        <p className="text-xs font-semibold tracking-wide uppercase">Warnings</p>
        <p className="mt-1 text-2xl font-semibold">{warningCount}</p>
        <p className="text-sm">{warningsSoon ? "A warning sits inside the next 7 days." : "Stock, clashes, and heavy days. This count does not include low margin items."}</p>
      </button>
      <section className="rounded-lg border border-[#e4d5c3] bg-white p-4">
        <button type="button" className="text-left" onClick={() => setShowMargins((current) => !current)}>
          <p className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Menu items under 50% margin</p>
          <p className="mt-1 text-sm text-[#5c5146]">{`${lowMargin.length} items. This list is separate from the warning total. ${showMargins ? "Hide the list." : "Show the list."}`}</p>
        </button>
        {showMargins ? (
          <ul className="mt-3 space-y-1">
            {lowMargin.map((item) => (
              <li key={item.id}>
                <button type="button" className="text-sm font-semibold text-[#7d3044] underline" onClick={() => onOpen("menu")}>
                  {`${item.name}, ${item.margin.toFixed(1)}%`}
                </button>
              </li>
            ))}
            {lowMargin.length === 0 ? <li className="text-sm text-[#5c5146]">No menu item is under 50%.</li> : null}
          </ul>
        ) : null}
      </section>
    </section>
  );
}

export function WixAnalyticsCard({
  orders,
  menuPrices,
  syncNote = "",
  syncPending = false,
  onSync,
}: {
  orders: UnifiedOrder[];
  menuPrices?: Map<string, number>;
  syncNote?: string;
  syncPending?: boolean;
  onSync?: () => void;
}) {
  const view = summariseWixOrders(orders, menuPrices);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  async function syncMenu() {
    if (onSync) {
      onSync();
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/wix-readonly-sync", { method: "POST" });
      const payload = (await response.json()) as { reason?: string };
      setNote(payload.reason ?? "The saved snapshot stays in place. No request was sent to Wix.");
    } catch {
      setNote("Wix could not be reached. The saved snapshot stays in place. No write was sent.");
    } finally {
      setPending(false);
    }
  }

  const busy = pending || syncPending;
  const status = syncNote || note;

  return (
    <section className="rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="Wix analytics">
      <h3 className="text-lg font-semibold">Saved Wix orders</h3>
      <p className="mt-1 text-sm leading-6 text-[#5c5146]">{view.trafficNote}</p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Orders</dt>
          <dd className="text-xl font-semibold">{view.orderCount}</dd>
          <dd className="text-xs text-[#5c5146]">{`${view.activeCount} active, ${view.canceledCount} canceled`}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Sales on stored prices</dt>
          <dd className="text-xl font-semibold">{`£${view.sales.toFixed(2)}`}</dd>
          {view.missingPrice > 0 ? <dd className="text-xs text-[#5c5146]">{`${view.missingPrice} lines have no stored price and no menu price, so they add £0.00.`}</dd> : <dd className="text-xs text-[#5c5146]">Lines without a stored price use the menu price.</dd>}
        </div>
        <div>
          <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Popular items</dt>
          <dd className="text-sm text-[#5c5146]">{view.popular.length === 0 ? "No line names in the saved file." : view.popular.map((item) => `${item.name} (${item.quantity})`).join(", ")}</dd>
        </div>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={secondaryClass} onClick={() => void syncMenu()} disabled={busy}>
          {busy ? "Reading Wix" : "Read Wix or the saved snapshot"}
        </button>
        <button type="button" className={`${secondaryClass} cursor-not-allowed opacity-60`} disabled>
          Push orders to Wix
        </button>
      </div>
      <p className="mt-2 text-sm text-[#5c5146]">Live Wix writes are off. The push button stays locked. No order is sent to Wix.</p>
      {status ? <p className="mt-2 text-sm text-[#5c5146]">{status}</p> : null}
    </section>
  );
}

export function SiteAdvicePanel({
  orders,
  menuPrices,
  quietDates,
}: {
  orders: UnifiedOrder[];
  menuPrices?: Map<string, number>;
  quietDates: string[];
}) {
  const view = summariseWixOrders(orders, menuPrices);
  const wixOrders = orders.filter((order) => order.source === "WIX_BOOKING");
  const unpaid = wixOrders.filter((order) => order.paymentStatus === "NOT_PAID" && order.orderStatus !== "CANCELED").length;
  const collections = wixOrders.filter((order) => order.fulfillment === "COLLECTION").length;
  const top = view.popular[0];
  const points = [
    top
      ? `${top.name} is the strongest saved seller, with ${top.quantity} on the booked lines. Feature that on the home menu.`
      : "The saved order file has no item names to rank yet.",
    `${view.activeCount} saved bookings are still active and ${view.canceledCount} ${view.canceledCount === 1 ? "is" : "are"} canceled.`,
    unpaid > 0
      ? `${unpaid} saved Wix bookings are not paid. Check those before treating the sale as banked.`
      : "The saved Wix bookings on this file are marked paid.",
    collections > 0
      ? `${collections} saved bookings are collections. Keep the Knutton collection time easy to find on the site.`
      : "None of the saved bookings are marked as a collection.",
    quietDates.length > 0
      ? `Quiet days in the next week from this file: ${quietDates.join(", ")}. A short post on one of those days can fill a gap.`
      : "The next week in this file has a booking on each day shown.",
    view.trafficNote,
    "This advice uses the saved Wix order file already on this desk. It does not contact Wix.",
  ];
  return (
    <section className="rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="Site advice">
      <h3 className="text-lg font-semibold">Site advice from saved Wix orders</h3>
      <p className="mt-1 text-sm leading-6 text-[#5c5146]">
        {`The saved file has ${view.orderCount} Wix bookings and £${view.sales.toFixed(2)} in sales where a price or menu price exists.`}
      </p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6">
        {points.map((point) => <li key={point}>{point}</li>)}
      </ul>
    </section>
  );
}

export function MarketingPanel({ menuNames, quietDates }: { menuNames: string[]; quietDates: string[] }) {
  const [drafts, setDrafts] = useState<MarketingDrafts>(() => localMarketing({ menuNames, quietDates }));
  const [note, setNote] = useState(drafts.sourceNote);

  async function refresh() {
    const local = localMarketing({ menuNames, quietDates });
    setDrafts(local);
    try {
      const response = await fetch("/api/desk-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task: "marketing", menuNames, quietDates }),
      });
      const payload = (await response.json()) as { drafts?: MarketingDrafts; text?: string; geminiStatus?: string };
      if (payload.drafts) setDrafts(payload.drafts);
      setNote(payload.geminiStatus || payload.text || local.sourceNote);
    } catch {
      setNote(local.sourceNote);
    }
  }

  return (
    <section className="rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="AI marketing">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">AI marketing</h3>
        <button type="button" className={secondaryClass} onClick={() => void refresh()}>Refresh drafts</button>
      </div>
      <p className="mt-1 text-sm text-[#5c5146]">{note}</p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6">
        {drafts.plan.map((line) => <li key={line}>{line}</li>)}
      </ul>
      <h4 className="mt-3 text-sm font-semibold">Facebook</h4>
      <p className="text-sm leading-6">{drafts.facebook}</p>
      <h4 className="mt-3 text-sm font-semibold">Instagram</h4>
      <p className="text-sm leading-6 whitespace-pre-wrap">{drafts.instagram}</p>
      <h4 className="mt-3 text-sm font-semibold">Gmail</h4>
      <p className="text-sm leading-6 whitespace-pre-wrap">{drafts.gmail}</p>
    </section>
  );
}

const GUARDIAN_GROUPS: Array<{ id: "staff" | "stock" | "delivery" | "margin"; label: string }> = [
  { id: "staff", label: "Staff" },
  { id: "stock", label: "Stock" },
  { id: "delivery", label: "Delivery clashes" },
  { id: "margin", label: "Margin" },
];

export function GuardianPanel({
  warnings,
  orderCount,
  shortStock,
}: {
  warnings: Array<{ id: string; category: "staff" | "stock" | "delivery" | "margin"; title: string; detail: string }>;
  orderCount: number;
  shortStock: number;
}) {
  const [open, setOpen] = useState(false);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const warningLines = warnings.map((warning) => `${warning.title}. ${warning.detail}`);
  const sentWarnings = JSON.stringify(warningLines.slice(0, 8));
  const stamp = `${orderCount}|${shortStock}|${sentWarnings}`;
  const [live, setLive] = useState<{ stamp: string; source: "local" | "gemini"; geminiStatus: string; text: string } | null>(null);
  const local = localGuardian({ warnings: warningLines, orderCount, shortStock });
  const fresh = live && live.stamp === stamp ? live : null;
  const source = fresh?.source ?? "local";
  const status = fresh?.geminiStatus ?? "Local desk data was used. This check uses the warnings already on the desk. Nothing is sent to Wix.";

  useEffect(() => {
    if (!open) return;
    let cancel = false;
    const requestStamp = stamp;
    const lines = JSON.parse(sentWarnings) as string[];
    void fetch("/api/gemini-desk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        task: "guardian",
        warnings: lines,
        orderCount,
        shortStock,
      }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("status");
        return await response.json() as { source?: string; geminiStatus?: string; text?: string };
      })
      .then((body) => {
        if (cancel) return;
        setLive({
          stamp: requestStamp,
          source: body.source === "gemini" ? "gemini" : "local",
          geminiStatus: typeof body.geminiStatus === "string" && body.geminiStatus.trim()
            ? body.geminiStatus
            : "Local desk data was used. This check uses the warnings already on the desk. Nothing is sent to Wix.",
          text: typeof body.text === "string" ? body.text : "",
        });
      })
      .catch(() => {
        if (cancel) return;
        setLive({
          stamp: requestStamp,
          source: "local",
          geminiStatus: "Local desk data was used. The guardian could not be reached. Nothing is sent to Wix.",
          text: "",
        });
      });
    return () => {
      cancel = true;
    };
  }, [open, stamp, sentWarnings, orderCount, shortStock]);

  return (
    <section className="rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="AI guardian">
      <button type="button" className="flex w-full items-center justify-between gap-3 text-left" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span>
          <h3 className="text-lg font-semibold">AI guardian</h3>
          <p className="mt-1 text-sm text-[#5c5146]">{`${warnings.length} ${warnings.length === 1 ? "warning" : "warnings"} across staff, stock, delivery clashes, and margin.`}</p>
        </span>
        <span className="text-sm font-semibold text-[#7d3044]">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? (
        <div className="mt-3 space-y-3">
          <p role="status" className={`text-sm leading-6 ${source === "gemini" ? "text-[#1f6b45]" : "text-[#6b3208]"}`}>{status}</p>
          {source === "gemini" && fresh?.text ? <p className="text-sm leading-6 text-[#5c5146]">{fresh.text}</p> : null}
          {local.paragraphs.map((paragraph) => (
            <p key={paragraph} className="text-sm leading-6 text-[#5c5146]">{paragraph}</p>
          ))}
          <ul className="list-disc space-y-1 pl-5 text-sm leading-6">
            {local.points.map((point) => <li key={point}>{point}</li>)}
          </ul>
          {GUARDIAN_GROUPS.map((group) => {
            const rows = warnings.filter((warning) => warning.category === group.id);
            const shown = openGroup === group.id;
            return (
              <div key={group.id} className="rounded-md border border-[#eadfce]">
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left"
                  aria-expanded={shown}
                  onClick={() => setOpenGroup((current) => (current === group.id ? null : group.id))}
                >
                  <span className="text-sm font-semibold">{`${group.label} (${rows.length})`}</span>
                  <span className="text-sm font-semibold text-[#7d3044]">{shown ? "Hide" : "Show"}</span>
                </button>
                {shown ? (
                  <ul className="space-y-1 border-t border-[#eadfce] px-3 py-2">
                    {rows.length === 0 ? <li className="text-sm text-[#5c5146]">Nothing in this group.</li> : null}
                    {rows.map((warning) => (
                      <li key={warning.id}>
                        <button
                          type="button"
                          className="text-left text-sm font-semibold text-[#7d3044] underline"
                          aria-expanded={openItem === warning.id}
                          onClick={() => setOpenItem((current) => (current === warning.id ? null : warning.id))}
                        >
                          {warning.title}
                        </button>
                        {openItem === warning.id ? <p className="mt-1 text-sm leading-6 text-[#5c5146]">{warning.detail}</p> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

function assistantOrders(orders: UnifiedOrder[]): AssistantOrder[] {
  return orders.map((order) => ({
    id: order.id,
    deliveryDate: order.deliveryDate,
    deliveryWindow: order.deliveryWindow,
    fulfillment: order.fulfillment ?? "",
    status: order.orderStatus ?? "",
    lines: order.lineItems.map((line) => ({
      catalogItemId: line.catalogItemId,
      name: line.name,
      quantity: line.quantity,
    })),
  }));
}

function assistantRecipes(recipes: EditableRecipe[]): AssistantRecipe[] {
  return recipes.map((recipe) => ({
    itemId: recipe.itemId,
    itemName: recipe.itemName,
    boxType: recipe.boxType,
    coversUnits: recipe.coversUnits,
    potSize: recipe.potSize,
    potCount: recipe.potCount,
    lines: recipe.lines.map((line) => ({ catalogueId: line.catalogueId, quantity: line.quantity })),
  }));
}

function assistantCatalogue(catalogue: CatalogueItem[]): AssistantCatalogueItem[] {
  return catalogue.map((item) => ({
    id: item.id,
    name: item.name,
    packLabel: item.packLabel,
    unit: item.unit,
  }));
}

export function AssistantPanel({
  todayIso,
  orders,
  recipes,
  catalogue,
  stock,
}: {
  todayIso: string;
  orders: UnifiedOrder[];
  recipes: EditableRecipe[];
  catalogue: CatalogueItem[];
  stock: Record<string, number>;
}) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("How many orders are in the next 7 days, and what stock is short?");
  const [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState<boolean | null>(null);
  const deskStamp = `${todayIso}|${orders.length}|${recipes.length}|${catalogue.length}|${Math.round(Object.values(stock).reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0))}`;
  const [reply, setReply] = useState<{ stamp: string; source: "local" | "gemini"; geminiStatus: string; text: string; points: string[] } | null>(null);
  const payload = {
    todayIso,
    orders: assistantOrders(orders),
    recipes: assistantRecipes(recipes),
    catalogue: assistantCatalogue(catalogue),
    stock,
  };
  const local = localAssistantReply(buildAssistantWeek(payload), question);
  const idleStatus = configured === true
    ? "Live Gemini is configured. Ask the desk when you want it to answer. The figures below are calculated here until then. Nothing is sent to Wix."
    : configured === false
      ? "Live Gemini is not configured. The 7 day figures below are calculated on this desk. Nothing is sent to Wix."
      : "The 7 day figures below are calculated on this desk. Nothing is sent to Wix.";
  const fresh = reply && reply.stamp === deskStamp ? reply : null;
  const shown = fresh ?? {
    source: "local" as const,
    geminiStatus: idleStatus,
    text: local.text,
    points: local.points,
  };

  useEffect(() => {
    if (!open) return;
    let cancel = false;
    void fetch("/api/gemini-desk")
      .then(async (response) => {
        if (!response.ok) throw new Error("status");
        return await response.json() as { configured?: boolean };
      })
      .then((body) => {
        if (!cancel) setConfigured(body.configured === true);
      })
      .catch(() => {
        if (!cancel) setConfigured(false);
      });
    return () => {
      cancel = true;
    };
  }, [open]);

  async function ask() {
    setBusy(true);
    const missed = { stamp: deskStamp, source: "local" as const, geminiStatus: "Local desk data was used. The assistant could not be reached. Nothing is sent to Wix.", text: local.text, points: local.points };
    try {
      const response = await fetch("/api/gemini-desk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task: "assistant", question, ...payload }),
      });
      if (!response.ok) {
        setReply(missed);
        return;
      }
      const body = (await response.json()) as { source?: string; geminiStatus?: string; text?: string; points?: string[] };
      const points = Array.isArray(body.points) && body.points.every((point) => typeof point === "string") ? body.points : local.points;
      setReply({
        stamp: deskStamp,
        source: body.source === "gemini" ? "gemini" : "local",
        geminiStatus: typeof body.geminiStatus === "string" && body.geminiStatus.trim() ? body.geminiStatus : idleStatus,
        text: typeof body.text === "string" && body.text.trim() ? body.text : local.text,
        points,
      });
    } catch {
      setReply(missed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="Desk assistant">
      <button type="button" className="flex w-full items-center justify-between gap-3 text-left" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span>
          <h3 className="text-lg font-semibold">Desk assistant</h3>
          <p className="mt-1 text-sm text-[#5c5146]">Ask about the next 7 days. Orders and stock stay hidden until this is opened.</p>
        </span>
        <span className="text-sm font-semibold text-[#7d3044]">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? (
        <>
          <p className="mt-3 text-sm leading-6 text-[#5c5146]">
            Questions about the next 7 days use the orders, boxes, pots, and ingredient stock on this desk. Nothing here is sent to Wix.
          </p>
          <label className="mt-3 block text-sm">
            Question
            <textarea
              className="mt-1 min-h-20 w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2"
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value);
                setReply(null);
              }}
            />
          </label>
          <button type="button" className={secondaryClass} onClick={() => void ask()} disabled={busy}>
            {busy ? "Checking the desk" : "Ask the desk"}
          </button>
          <p role="status" className={`mt-3 text-sm leading-6 ${shown.source === "gemini" ? "text-[#1f6b45]" : "text-[#6b3208]"}`}>{shown.geminiStatus}</p>
          <p className="mt-2 text-sm leading-6">{shown.text}</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6">
            {shown.points.map((point) => <li key={point}>{point}</li>)}
          </ul>
        </>
      ) : null}
    </section>
  );
}

export function IngredientIdeas({ items }: { items: Array<{ id: string; name: string }> }) {
  const saved = useIngredientIdeas();
  const [itemId, setItemId] = useState(items[0]?.id ?? "");
  const [draftName, setDraftName] = useState("");
  const item = items.find((entry) => entry.id === itemId) ?? items[0];
  const rows = item ? ideasFor(saved, item.id, item.name) : [];

  function update(next: IngredientIdea[]) {
    if (!item) return;
    saveIdeas(item.id, next);
  }

  return (
    <section className="rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="Ingredient ideas">
      <h3 className="text-lg font-semibold">Ingredient ideas</h3>
      <p className="mt-1 text-sm leading-6 text-[#5c5146]">
        Suggestions come from the menu name. Add, edit, or remove a line. Saved changes stay in this browser.
      </p>
      <label className="mt-3 block text-sm">
        Menu item
        <select className="mt-1 w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2" value={item?.id ?? ""} onChange={(event) => setItemId(event.target.value)}>
          {items.map((entry) => (
            <option key={entry.id} value={entry.id}>{entry.name}</option>
          ))}
        </select>
      </label>
      <ul className="mt-3 space-y-2">
        {rows.map((row, index) => (
          <li key={`${row.name}-${index}`} className="flex flex-wrap items-end gap-2">
            <label className="text-sm">
              Ingredient
              <input className="mt-1 block w-48 rounded-md border border-[#e4d5c3] px-3 py-2" value={row.name} onChange={(event) => update(rows.map((line, lineIndex) => lineIndex === index ? { ...line, name: event.target.value } : line))} />
            </label>
            <label className="text-sm">
              Quantity
              <input className="mt-1 block w-24 rounded-md border border-[#e4d5c3] px-3 py-2" type="number" min={0} value={row.quantity} onChange={(event) => update(rows.map((line, lineIndex) => lineIndex === index ? { ...line, quantity: Number(event.target.value) } : line))} />
            </label>
            <label className="text-sm">
              Unit
              <select className="mt-1 block rounded-md border border-[#e4d5c3] px-3 py-2" value={row.unit} onChange={(event) => update(rows.map((line, lineIndex) => lineIndex === index ? { ...line, unit: event.target.value } : line))}>
                <option value="g">g</option>
                <option value="ml">ml</option>
                <option value="units">units</option>
              </select>
            </label>
            <button type="button" className={secondaryClass} onClick={() => update(rows.filter((_, lineIndex) => lineIndex !== index))}>Remove</button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <input className="rounded-md border border-[#e4d5c3] px-3 py-2 text-sm" value={draftName} placeholder="New ingredient" onChange={(event) => setDraftName(event.target.value)} />
        <button
          type="button"
          className={secondaryClass}
          onClick={() => {
            const name = draftName.trim();
            if (!name) return;
            update([...rows, { name, quantity: 100, unit: "g" }]);
            setDraftName("");
          }}
        >
          Add ingredient
        </button>
      </div>
    </section>
  );
}

export function MorrisonsWizard({ forceOpen = false }: { forceOpen?: boolean }) {
  const setup = useMorrisonsSetup();
  const [open, setOpen] = useState(false);
  const visible = open || forceOpen || !setup.done;
  if (!visible && setup.done) {
    return (
      <button type="button" className={secondaryClass} onClick={() => setOpen(true)}>
        Morrisons setup
      </button>
    );
  }
  return (
    <section className="rounded-lg border border-[#e4d5c3] bg-[#fffaf3] p-4" aria-label="Morrisons setup">
      <h3 className="text-base font-semibold">{setup.done ? "Morrisons setup" : "First-time Morrisons setup"}</h3>
      <p className="mt-1 text-sm leading-6 text-[#5c5146]">
        Choose whether each row opens a saved product or a search. Pack prices stay on the imported list. The helper never stores a Morrisons password and never checks out.
      </p>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={setup.preferSearch} onChange={(event) => saveMorrisonsSetup({ ...setup, preferSearch: event.target.checked })} />
        Prefer a Morrisons search link when a product URL is missing
      </label>
      <label className="mt-3 block text-sm">
        Pack note
        <input className="mt-1 w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2" value={setup.packNote} onChange={(event) => saveMorrisonsSetup({ ...setup, packNote: event.target.value })} />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={secondaryClass} onClick={() => { saveMorrisonsSetup({ ...setup, done: true }); setOpen(false); }}>
          Save setup
        </button>
        <a className="text-sm font-semibold text-[#7d3044] underline" href="/morrisons-helper-test">Open the local dry run</a>
      </div>
    </section>
  );
}
