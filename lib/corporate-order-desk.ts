import { SEED_INVOICES, sellUnitPrice, type CorporateInvoice } from "@/lib/corporate-accounts";
import type { CorporateSubmission } from "@/lib/corporate-submissions";
import { historicalOrderTotal, type CorporateAccount, type HistoricalCorporateOrder } from "@/lib/corporate-portal";
import { companyKey, formatAddress, type ClientRecord } from "@/lib/client-places";
import { withCompanySeeds } from "@/lib/company-seeds";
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
  email: string;
  phone: string;
  billingLines: string[];
  deliveryLines: string[];
  issueDate: string;
  paidDate: string;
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

const NO_ADDRESS = "No saved address on this record.";

export type InvoiceBookStatus = "PAID" | "REISSUED" | "OVERDUE" | "ISSUED" | "NOT_ISSUED";

export type CorporateListFilter = "all" | "pending" | "unpaid" | "overdue" | "reissued" | "uncommitted" | "issued" | "paid";

export function invoiceBookStatus(row: DeskCorporateOrder): InvoiceBookStatus {
  if (row.payment === "PAID") return "PAID";
  if (row.invoice === "reissued") return "REISSUED";
  if (row.overdue) return "OVERDUE";
  if (row.invoice === "issued") return "ISSUED";
  return "NOT_ISSUED";
}

export function invoiceBookLabel(status: InvoiceBookStatus): string {
  if (status === "NOT_ISSUED") return "Not issued";
  if (status === "PAID") return "Paid";
  if (status === "REISSUED") return "Reissued";
  if (status === "OVERDUE") return "Overdue";
  return "Issued";
}

export function matchesCorporateFilter(row: DeskCorporateOrder, filter: CorporateListFilter): boolean {
  if (filter === "pending") return row.pending;
  if (filter === "unpaid") return row.payment !== "PAID";
  if (filter === "overdue") return row.overdue;
  if (filter === "reissued") return row.invoice === "reissued";
  if (filter === "uncommitted") return wixCommitState(row.wixNote) === "uncommitted";
  if (filter === "issued") return row.invoice === "issued" && row.payment !== "PAID" && !row.overdue;
  if (filter === "paid") return row.payment === "PAID";
  return true;
}

export function matchesInvoiceSearch(row: DeskCorporateOrder, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const status = invoiceBookStatus(row);
  const blob = [
    row.companyName,
    row.invoiceId,
    row.id,
    row.poReference,
    row.total.toFixed(2),
    String(row.total),
    invoiceBookLabel(status),
    status,
    row.payment,
    row.overdue ? "overdue unpaid" : "",
    wixCommitLabel(row.wixNote),
    row.email,
    row.contactName,
    row.phone,
    ...row.billingLines,
    ...row.deliveryLines,
  ].join(" ").toLowerCase();
  return blob.includes(needle);
}

function purchaseOrder(value: string): string {
  return value.match(/\bPO-[A-Za-z0-9-]+\b/)?.[0] ?? "";
}

function savedClient(companyName: string, places: Record<string, ClientRecord> | undefined): ClientRecord | undefined {
  const key = companyKey(companyName);
  if (!key) return undefined;
  const saved = places?.[key];
  if (saved && (saved.addresses.length > 0 || saved.email.trim() || saved.contactName.trim())) return saved;
  return withCompanySeeds({})[key];
}

function linesFromClient(record: ClientRecord | undefined): string[] {
  if (!record) return [];
  return record.addresses.slice(0, 2).map((address) => formatAddress(address)).filter((line) => line.trim().length > 0);
}

function addressFor(input: {
  companyName: string;
  places?: Record<string, ClientRecord>;
  accounts: CorporateAccount[];
  order?: UnifiedOrder;
  email?: string;
  phone?: string;
  contactName?: string;
}): Pick<DeskCorporateOrder, "email" | "phone" | "contactName" | "billingLines" | "deliveryLines"> {
  const record = savedClient(input.companyName, input.places);
  const account = input.accounts.find((item) => companyKey(item.companyName) === companyKey(input.companyName));
  const savedLines = linesFromClient(record);
  const accountLine = [account?.area, account?.postcode].filter((part) => part?.trim()).join(", ");
  const fallback = savedLines.length > 0 ? savedLines : accountLine ? [accountLine] : [];
  const flat = input.order?.deliveryAddress?.trim() ?? "";
  const missingSnapshot = /address not on the snapshot/i.test(flat);
  const collection = input.order?.fulfillment === "COLLECTION" || /collection/i.test(flat);
  const structured = [input.order?.addressLine, input.order?.city, input.order?.postalCode].map((part) => part?.trim() ?? "").filter(Boolean);
  const orderLines = structured.length > 0 ? [structured.join(", ")] : flat && !missingSnapshot && !collection ? [flat] : [];
  const billing = fallback.length > 0 ? fallback : orderLines;
  const delivery = collection
    ? [flat && !missingSnapshot ? flat : "Collection"]
    : orderLines.length > 0 ? orderLines : fallback;
  return {
    email: input.email?.trim() || input.order?.contactEmail?.trim() || record?.email?.trim() || account?.email?.trim() || "",
    phone: input.phone?.trim() || input.order?.contactPhone?.trim() || record?.phone?.trim() || "",
    contactName: input.contactName?.trim() || input.order?.contactName?.trim() || record?.contactName?.trim() || account?.contactName?.trim() || input.companyName,
    billingLines: billing.length > 0 ? billing : [NO_ADDRESS],
    deliveryLines: delivery.length > 0 ? delivery : [NO_ADDRESS],
  };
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

function invoiceFromSeed(invoice: CorporateInvoice | undefined, mark: OrderMark | undefined): Pick<DeskCorporateOrder, "payment" | "invoice" | "invoiceId" | "reissueCount" | "invoiceNote" | "dueDate" | "issueDate" | "paidDate"> {
  const seedKind = !invoice ? "not-issued" : invoice.reissueCount > 0 || invoice.status === "REISSUED" ? "reissued" : "issued";
  const seedPaid = invoice?.status === "PAID" || Boolean(invoice?.paidDate);
  const invoiceKind = mark?.invoice ?? seedKind;
  const payment = mark?.payment ?? (seedPaid ? "PAID" : "UNPAID");
  const invoiceId = mark?.invoiceId || invoice?.id || "";
  const reissueCount = mark?.reissueCount ?? invoice?.reissueCount ?? 0;
  const dueDate = mark?.dueDate || (invoiceKind === "not-issued" ? "" : invoice?.dueDate || "");
  const issueDate = mark?.issueDate || invoice?.issueDate || "";
  const paidDate = payment === "PAID" ? mark?.paidDate || invoice?.paidDate || "" : "";
  let invoiceNote = "Not issued yet.";
  if (invoiceKind === "issued") invoiceNote = invoiceId ? `Issued as ${invoiceId}.` : "Issued.";
  if (invoiceKind === "reissued") invoiceNote = invoiceId ? `Reissued as ${invoiceId}. Reissue ${reissueCount || 1}.` : `Reissued. Reissue ${reissueCount || 1}.`;
  if (paidDate) invoiceNote = `${invoiceNote} Paid ${paidDate}.`;
  return { payment, invoice: invoiceKind, invoiceId, reissueCount, invoiceNote, dueDate, issueDate, paidDate };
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
  places?: Record<string, ClientRecord>;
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
    const companyName = order.companyName?.trim() || order.contactName;
    const sortDate = /^\d{4}-\d{2}-\d{2}/.test(entry.submittedAt) ? entry.submittedAt.slice(0, 10) : order.deliveryDate;
    const total = pricedTotal(input.catalog, order.lineItems);
    rows.push(finishRow({
      id: order.id,
      origin: "saved",
      companyName,
      ...addressFor({ companyName, places: input.places, accounts: input.accounts, order }),
      poReference: order.poReference?.trim() || purchaseOrder(assigned.get(order.id)?.summary ?? ""),
      sortDate,
      deliveryDate: order.deliveryDate,
      deliveryWindow: order.deliveryWindow,
      lines: order.lineItems.map((line) => deskLine(input.catalog, line)),
      total,
      pending: entry.review === "submitted",
      confirmed: entry.review === "confirmed",
      canceled: false,
      ...seeded,
      issueDate: seeded.issueDate || sortDate,
      wixNote: mark?.wixNote || entry.wixHoldNote || (entry.review === "confirmed" ? "Confirmed. Not committed to Wix." : "Waiting to accept. Not committed to Wix."),
    }, input.today));
  }

  for (const order of input.historical) {
    if (seen.has(order.id)) continue;
    seen.add(order.id);
    const mark = input.marks[order.id];
    const linked = assigned.get(order.id);
    const seeded = invoiceFromSeed(linked, mark);
    const sortDate = order.bookedDate || order.deliveryDate;
    rows.push(finishRow({
      id: order.id,
      origin: "history",
      companyName: order.companyName,
      ...addressFor({
        companyName: order.companyName,
        places: input.places,
        accounts: input.accounts,
        email: linked?.email,
      }),
      poReference: purchaseOrder(linked?.summary ?? ""),
      sortDate,
      deliveryDate: order.deliveryDate,
      deliveryWindow: "Saved history",
      lines: order.lineItems.map((line) => deskLine(input.catalog, line)),
      total: money(historicalOrderTotal(order)),
      pending: false,
      confirmed: true,
      canceled: false,
      ...seeded,
      issueDate: seeded.issueDate || sortDate,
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
    const companyName = namedCompany(order, input.accounts);
    const paid = mark?.payment ?? (order.paymentStatus === "PAID" ? "PAID" : "UNPAID");
    rows.push(finishRow({
      id: order.id,
      origin: "snapshot",
      companyName,
      ...addressFor({ companyName, places: input.places, accounts: input.accounts, order }),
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
      issueDate: seeded.issueDate || order.deliveryDate,
      payment: paid,
      paidDate: paid === "PAID" ? seeded.paidDate : "",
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
      ...addressFor({
        companyName: invoice.companyName,
        places: input.places,
        accounts: input.accounts,
        email: invoice.email,
      }),
      poReference: purchaseOrder(invoice.summary),
      sortDate: invoice.issueDate,
      deliveryDate: invoice.issueDate,
      deliveryWindow: "Seed invoice",
      lines: invoice.lines.map((line) => ({ name: line.description, quantity: line.quantity, unitPrice: money(line.price), detail: "" })),
      total: money(invoice.amount),
      pending: false,
      confirmed: true,
      canceled: false,
      ...seeded,
      issueDate: seeded.issueDate || invoice.issueDate,
      wixNote: mark?.wixNote || "Seed invoice. Not committed to Wix.",
    }, input.today));
  }

  return rows.sort((a, b) => b.sortDate.localeCompare(a.sortDate) || b.deliveryDate.localeCompare(a.deliveryDate) || b.id.localeCompare(a.id));
}
