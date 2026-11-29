import type { CorporateInvoice } from "@/lib/corporate-accounts";
import type { DeskCorporateOrder } from "@/lib/corporate-order-desk";
import { modifierChoiceLabel, type UnifiedOrder } from "@/lib/mock-data";
import { addIsoDays } from "@/lib/uk-date";

export interface InvoiceTerms {
  footerNotes: string;
  bankDetails: string;
  paymentTerms: string;
}

export const DEFAULT_INVOICE_TERMS: InvoiceTerms = {
  footerNotes: "Kitchen and van from Silverdale (ST5). Collections at Knutton.",
  bankDetails: "",
  paymentTerms: "Payment is due 14 days from the invoice date. Please quote the invoice number.",
};

export interface InvoiceLineView {
  description: string;
  quantity: number | null;
  price: number | null;
}

export interface InvoiceDocumentModel {
  id: string;
  companyName: string;
  billLines: string[];
  issueDate: string;
  dueDate: string;
  lines: InvoiceLineView[];
  /** Street, city, and postcode, or a collection note. Empty only when the record has no saved address. */
  deliveryLines?: string[];
  /** Used when the saved invoice has one amount and the items are not priced individually. */
  statedTotal?: number;
  /** Shown on the branded sheet when the desk knows whether this invoice is paid. */
  paymentStatus?: string;
  /** Overrides Amount due. Paid orders pass 0. Omit it to use the invoice total. */
  amountDue?: number;
}

export function lineAmount(line: InvoiceLineView): number {
  if (line.quantity == null || line.price == null) return 0;
  return Math.round(line.quantity * line.price * 100) / 100;
}

export function deskOrderToInvoice(row: DeskCorporateOrder): InvoiceDocumentModel {
  const lines = row.lines.map((line) => ({
    description: [line.name, line.detail].filter(Boolean).join(", ") || "Catering",
    quantity: line.quantity,
    price: line.unitPrice,
  }));
  const issueDate = /^\d{4}-\d{2}-\d{2}$/.test(row.issueDate) ? row.issueDate : /^\d{4}-\d{2}-\d{2}$/.test(row.sortDate) ? row.sortDate : row.deliveryDate;
  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(row.dueDate) ? row.dueDate : addIsoDays(issueDate, 14);
  const paid = row.payment === "PAID";
  const billLines = [
    row.companyName,
    row.contactName,
    row.email,
    row.phone,
    row.poReference ? `PO ${row.poReference}` : "",
    ...row.billingLines,
  ].map((line) => line.trim()).filter(Boolean);
  return {
    id: row.invoiceId || "Not issued yet",
    companyName: row.companyName,
    billLines: billLines.length > 0 ? billLines : [row.companyName || "Client"],
    deliveryLines: row.deliveryLines.length > 0 ? row.deliveryLines : ["No saved address on this record."],
    issueDate,
    dueDate,
    lines: lines.length > 0 ? lines : [{ description: "Catering", quantity: 1, price: row.total }],
    statedTotal: row.total,
    amountDue: paid ? 0 : row.total,
    paymentStatus: row.overdue ? "Overdue" : paid ? "Paid" : row.paidDate ? "Paid" : "Unpaid",
  };
}

export function invoiceTotal(lines: InvoiceLineView[], statedTotal?: number): number {
  if (typeof statedTotal === "number" && Number.isFinite(statedTotal)) {
    return Math.round(statedTotal * 100) / 100;
  }
  return Math.round(lines.reduce((sum, line) => sum + lineAmount(line), 0) * 100) / 100;
}

/** Turns a saved invoice note into one name per item. Notes and purchase-order codes are left out. */
export function summaryItemNames(summary: string): string[] {
  const purchaseOrder = summary.match(/\bPO-[A-Za-z0-9-]+\b/);
  let text = summary.trim();
  if (purchaseOrder) text = text.replace(purchaseOrder[0], "");
  text = text.replace(/^[\s.:]+/, "");
  text = text.replace(/\bon invoice-later terms\.?$/i, "");
  text = text.replace(/\.\s*Payment was due\b.*$/i, "");
  text = text.replace(/^Reissued after a purchase-order correction\.?\s*/i, "");
  text = text.replace(/\.$/, "").trim();
  const parts = text
    .split(/\s*,\s*(?:and\s+)?|\s+\band\b\s+/i)
    .map((part) => part.replace(/^[.\s]+|[.\s]+$/g, "").replace(/^(?:a|an)\s+/i, ""))
    .filter((part) => part.length > 1)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1));
  return parts.length > 0 ? parts : [summary.trim() || "Catering"];
}

function unitPrice(line: { name: string; unitPrice: number }, menuPrices: Map<string, number>): number {
  if (line.unitPrice > 0) return line.unitPrice;
  return menuPrices.get(line.name.trim().toLowerCase()) ?? 0;
}

export function orderToInvoice(order: UnifiedOrder, menuPrices: Map<string, number>): InvoiceDocumentModel {
  const lines = order.lineItems.map((line) => {
    const price = Math.round(unitPrice(line, menuPrices) * 100) / 100;
    const variant = line.variant && line.variant !== "Standard" ? line.variant : "";
    const choices = modifierChoiceLabel(line.modifiers);
    const description = [line.name, variant, choices].filter(Boolean).join(", ");
    return { description: description || "Catering", quantity: line.quantity, price };
  });
  const flat = order.deliveryAddress?.trim() ?? "";
  const collection = order.fulfillment === "COLLECTION" || /collection/i.test(flat);
  const structured = [order.addressLine, order.city, order.postalCode].map((part) => part?.trim() ?? "").filter(Boolean);
  const savedAddress = structured.length > 0 ? structured.join(", ") : flat && !/address not on the snapshot/i.test(flat) ? flat : "";
  const billLines = [order.companyName, order.contactName, order.contactEmail, order.contactPhone, collection ? "" : savedAddress]
    .map((line) => line?.trim() ?? "")
    .filter(Boolean);
  const deliveryLines = collection
    ? [flat || "Collection"]
    : [savedAddress || "No saved address on this record."];
  return {
    id: `INV-${order.id}`,
    companyName: order.companyName?.trim() || order.contactName,
    billLines: billLines.length > 0 ? billLines : [order.contactName],
    deliveryLines,
    issueDate: order.deliveryDate,
    dueDate: addIsoDays(order.deliveryDate, 14),
    lines: lines.length > 0 ? lines : [{ description: "Catering", quantity: 1, price: 0 }],
  };
}

export function bookInvoiceToDocument(invoice: CorporateInvoice): InvoiceDocumentModel {
  const purchaseOrder = invoice.summary.match(/\bPO-[A-Za-z0-9-]+\b/)?.[0];
  const billLines = [invoice.companyName, invoice.email, purchaseOrder ?? ""].filter(Boolean);
  const priced = invoice.lines.filter((line) => line.quantity > 0);
  return {
    id: invoice.id,
    companyName: invoice.companyName,
    billLines,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    lines:
      priced.length > 0
        ? priced.map((line) => ({ description: line.description, quantity: line.quantity, price: line.price }))
        : summaryItemNames(invoice.summary).map((description) => ({ description, quantity: null, price: null })),
    statedTotal: priced.length > 0 ? undefined : invoice.amount,
  };
}
