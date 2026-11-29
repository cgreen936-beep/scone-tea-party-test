import { SEED_INVOICES, sellUnitPrice, type CorporateInvoice } from "@/lib/corporate-accounts";
import type { CorporateSubmission } from "@/lib/corporate-submissions";
import { historicalOrderTotal, type CorporateAccount, type HistoricalCorporateOrder } from "@/lib/corporate-portal";
import { companyKey } from "@/lib/client-places";
import type { MenuItem, UnifiedOrder } from "@/lib/mock-data";
import type { OrderMark } from "@/lib/corporate-order-marks";

export interface DeskOrderLine {
  name: string;
  quantity: number;
  unitPrice: number;
  variant?: string;
  detail?: string;
}

export function wixCommitState(note: string): "uncommitted" | "snapshot" | "held" {
  const lower = note.toLowerCase();
  if (lower.includes("not committed") || lower.includes("waiting to accept")) return "uncommitted";
  if (lower.includes("saved snapshot") || lower.includes("was not changed")) return "snapshot";
  return "held";
}

export function wixCommitLabel(note: string): string {
  const state = wixCommitState(note);
  if (state === "uncommitted") return "Not committed to Wix";
  if (state === "snapshot") return "On saved snapshot";
  return "Wix commit held";
}

export interface DeskCorporateOrder {
  id: string;
  origin: "history" | "snapshot" | "saved" | "invoice";
  companyName: string;
  contactName: string;
  deliveryDate: string;
  deliveryWindow: string;
  lines: DeskOrderLine[];
  total: number;
  pending: boolean;
  confirmed: boolean;
  canceled: boolean;
  payment: "PAID" | "UNPAID";
  invoice: "not-issued" | "issued" | "reissued";
  invoiceId: string;
  reissueCount: number;
  invoiceNote: string;
  dueDate: string;
  overdue: boolean;
  poReference: string;
  /** Newest-first sort key: submission or booking day, otherwise the delivery day. */
  sortDate: string;
  wixNote: string;
  canCommit: boolean;
}

function money(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 100) / 100;
}

function pricedTotal(
  catalog: MenuItem[] | undefined,
  lines: Array<{ catalogItemId: string; name: string; variant?: string; quantity: number; unitPrice: number }>,
): number {
  const menu = catalog ?? [];
  return money(lines.reduce((sum, line) => sum + line.quantity * sellUnitPrice(menu, line), 0));
}

function namedCompany(order: UnifiedOrder, accounts: CorporateAccount[]): string {
  const blob = `${order.companyName ?? ""} ${order.contactEmail} ${order.deliveryAddress} ${order.contactName}`.toLowerCase();
  if (/biocomposit/.test(blob)) {
    return accounts.find((account) => companyKey(account.companyName) === "biocomposits")?.companyName || "Biocomposits";
  }
  const hit = accounts.find((account) => {
    const key = companyKey(account.companyName);
    return key.length > 3 && blob.includes(key);
  });
  if (hit) return hit.companyName;
  return order.companyName?.trim() || order.contactName;
}

function mentionsCompany(blob: string, accounts: CorporateAccount[]): boolean {
  const text = blob.toLowerCase();
  if (/biocomposit|codeweaver|\bleoni\b/.test(text)) return true;
  return accounts.some((account) => {
    const key = companyKey(account.companyName);
    return key.length > 3 && text.includes(key);
  });
}

function seedAssignments(historical: HistoricalCorporateOrder[]): Map<string, CorporateInvoice> {
  const groups = new Map<string, HistoricalCorporateOrder[]>();
  for (const order of historical) {
    const key = companyKey(order.companyName);
    const list = groups.get(key) ?? [];
    list.push(order);
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    list.sort((a, b) => b.deliveryDate.localeCompare(a.deliveryDate) || b.id.localeCompare(a.id));
  }
  const assigned = new Map<string, CorporateInvoice>();
  for (const invoice of SEED_INVOICES) {
    const list = groups.get(companyKey(invoice.companyName));
    const target = list?.shift();
    if (target) assigned.set(target.id, invoice);
  }
  return assigned;
}

function invoiceFromSeed(invoice: CorporateInvoice | undefined, mark: OrderMark | undefined): Pick<DeskCorporateOrder, "payment" | "invoice" | "invoiceId" | "reissueCount" | "invoiceNote" | "dueDate"> {
  const seedKind = !invoice ? "not-issued" : invoice.reissueCount > 0 || invoice.status === "REISSUED" ? "reissued" : "issued";
  const seedPaid = invoice?.status === "PAID" || Boolean(invoice?.paidDate);
  const invoiceKind = mark?.invoice ?? seedKind;
  const payment = mark?.payment ?? (seedPaid ? "PAID" : "UNPAID");
  const invoiceId = mark?.invoiceId || invoice?.id || "";
  const reissueCount = mark?.reissueCount ?? invoice?.reissueCount ?? 0;
  const dueDate = mark?.dueDate || (invoiceKind === "not-issued" ? "" : invoice?.dueDate || "");
  let invoiceNote = "Not issued yet.";
  if (invoiceKind === "issued") invoiceNote = invoiceId ? `Issued as ${invoiceId}.` : "Issued.";
  if (invoiceKind === "reissued") invoiceNote = invoiceId ? `Reissued as ${invoiceId}. Reissue ${reissueCount || 1}.` : `Reissued. Reissue ${reissueCount || 1}.`;
  if (payment === "PAID" && invoice?.paidDate && !mark?.payment) invoiceNote = `${invoiceNote} Paid ${invoice.paidDate}.`;
  return { payment, invoice: invoiceKind, invoiceId, reissueCount, invoiceNote, dueDate };
}

function finishRow(row: Omit<DeskCorporateOrder, "overdue" | "canCommit">, today: string): DeskCorporateOrder {
  const overdue = row.payment === "UNPAID" && /^\d{4}-\d{2}-\d{2}$/.test(row.dueDate) && row.dueDate < today;
  const canCommit = row.confirmed && !row.canceled && row.origin !== "invoice" && wixCommitState(row.wixNote) !== "held";
  return { ...row, overdue, canCommit };
}

function deskLine(
  catalog: MenuItem[],
  line: { catalogItemId: string; name: string; variant?: string; quantity: number; unitPrice: number; modifiers?: Record<string, string> },
): DeskOrderLine {
  return {
    name: line.name,
    quantity: line.quantity,
    variant: line.variant,
    detail: lineDetail(line.variant, line.modifiers),
    unitPrice: money(sellUnitPrice(catalog, line)),
  };
}

function lineDetail(variant?: string, modifiers?: Record<string, string>): string {
  const parts = [variant && variant !== "Standard" ? variant : "", modifiers ? Object.entries(modifiers).map(([name, value]) => `${name}: ${value}`).join("; ") : ""].filter(Boolean);
  return parts.join(", ");
}

export function buildCorporateDeskOrders(input: {
  historical: HistoricalCorporateOrder[];
  orders: UnifiedOrder[];
  submissions: readonly CorporateSubmission[];
  accounts: CorporateAccount[];
  catalog: MenuItem[];
  marks: Readonly<Record<string, OrderMark>>;
  today: string;
}): DeskCorporateOrder[] {
  const assigned = seedAssignments(input.historical);
  const rows: DeskCorporateOrder[] = [];
  const seen = new Set<string>();

  for (const entry of input.submissions) {
    const order = entry.order;
    seen.add(order.id);
    const mark = input.marks[order.id];
    const seeded = invoiceFromSeed(assigned.get(order.id), mark);
    const total = pricedTotal(input.catalog, order.lineItems);
    rows.push(finishRow({
      id: order.id,
      origin: "saved",
      companyName: order.companyName?.trim() || order.contactName,
      contactName: order.contactName,
      poReference: order.poReference?.trim() || "",
      sortDate: /^\d{4}-\d{2}-\d{2}/.test(entry.submittedAt) ? entry.submittedAt.slice(0, 10) : order.deliveryDate,
      deliveryDate: order.deliveryDate,
      deliveryWindow: order.deliveryWindow,
      lines: order.lineItems.map((line) => deskLine(input.catalog, line)),
      total,
      pending: entry.review === "submitted",
      confirmed: entry.review === "confirmed",
      canceled: false,
      ...seeded,
      wixNote: mark?.wixNote || entry.wixHoldNote || (entry.review === "confirmed" ? "Confirmed. Not committed to Wix." : "Waiting to accept. Not committed to Wix."),
    }, input.today));
  }

  for (const order of input.historical) {
    if (seen.has(order.id)) continue;
    seen.add(order.id);
    const mark = input.marks[order.id];
    const seeded = invoiceFromSeed(assigned.get(order.id), mark);
    rows.push(finishRow({
      id: order.id,
      origin: "history",
      companyName: order.companyName,
      contactName: order.companyName,
      poReference: "",
      sortDate: order.bookedDate || order.deliveryDate,
      deliveryDate: order.deliveryDate,
      deliveryWindow: "Saved history",
      lines: order.lineItems.map((line) => deskLine(input.catalog, line)),
      total: money(historicalOrderTotal(order)),
      pending: false,
      confirmed: true,
      canceled: false,
      ...seeded,
      wixNote: mark?.wixNote || "Confirmed from saved history. Not committed to Wix.",
    }, input.today));
  }

  for (const order of input.orders) {
    if (seen.has(order.id)) continue;
    const blob = `${order.companyName ?? ""} ${order.contactEmail} ${order.deliveryAddress} ${order.contactName}`;
    const corporate = order.source === "CORPORATE_PORTAL" || mentionsCompany(blob, input.accounts);
    if (!corporate) continue;
    seen.add(order.id);
    const mark = input.marks[order.id];
    const seeded = invoiceFromSeed(undefined, mark);
    const paid = mark?.payment ?? (order.paymentStatus === "PAID" ? "PAID" : "UNPAID");
    rows.push(finishRow({
      id: order.id,
      origin: "snapshot",
      companyName: namedCompany(order, input.accounts),
      contactName: order.contactName,
      poReference: order.poReference?.trim() || "",
      sortDate: order.deliveryDate,
      deliveryDate: order.deliveryDate,
      deliveryWindow: order.deliveryWindow,
      lines: order.lineItems.map((line) => deskLine(input.catalog, line)),
      total: pricedTotal(input.catalog, order.lineItems),
      pending: false,
      confirmed: order.orderStatus !== "CANCELED",
      canceled: order.orderStatus === "CANCELED",
      ...seeded,
      payment: paid,
      wixNote: mark?.wixNote || "On the saved Wix snapshot. Live Wix was not changed.",
    }, input.today));
  }

  for (const invoice of SEED_INVOICES) {
    if ([...assigned.values()].some((item) => item.id === invoice.id)) continue;
    if (seen.has(invoice.id)) continue;
    const mark = input.marks[invoice.id];
    const seeded = invoiceFromSeed(invoice, mark);
    rows.push(finishRow({
      id: invoice.id,
      origin: "invoice",
      companyName: invoice.companyName,
      contactName: invoice.email,
      poReference: "",
      sortDate: invoice.issueDate,
      deliveryDate: invoice.issueDate,
      deliveryWindow: "Seed invoice",
      lines: invoice.lines.map((line) => ({ name: line.description, quantity: line.quantity, unitPrice: money(line.price), detail: "" })),
      total: money(invoice.amount),
      pending: false,
      confirmed: true,
      canceled: false,
      ...seeded,
      wixNote: mark?.wixNote || "Seed invoice. Not committed to Wix.",
    }, input.today));
  }

  return rows.sort((a, b) => b.sortDate.localeCompare(a.sortDate) || b.deliveryDate.localeCompare(a.deliveryDate) || b.id.localeCompare(a.id));
}
