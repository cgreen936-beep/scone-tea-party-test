/**
 * Local order fields aligned to the Wix eCom Create Order body.
 * This module never calls fetch. Live pushes stay off in wix-guard.
 */
import { WIX_REFERENCE, type UnifiedOrder } from "@/lib/mock-data";

export const WIX_CATALOG_APP_ID = WIX_REFERENCE.appId;

const WIX_GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BLOCKED_GUIDS = new Set(
  [
    WIX_REFERENCE.siteId,
    WIX_REFERENCE.locationId,
    WIX_REFERENCE.operationId,
    WIX_REFERENCE.appId,
    WIX_REFERENCE.classicMenuId,
  ].map((value) => value.toLowerCase()),
);

export interface WixMoneyAmount {
  amount: string;
}

export interface CleanWixOrderPayload {
  order: {
    currency: "GBP";
    weightUnit: "KG";
    status: "APPROVED";
    paymentStatus: "NOT_PAID" | "PAID";
    fulfillmentStatus: "NOT_FULFILLED";
    channelInfo: { type: "BACKOFFICE_MERCHANT" };
    buyerInfo: { email: string; contactId?: string };
    billingInfo: {
      contactDetails: { firstName: string; lastName: string; phone: string; company?: string };
      address: { addressLine: string; city: string; postalCode: string; country: "GB" };
    };
    shippingInfo: {
      logistics: {
        deliveryTime: string;
        instructions: string;
        shippingDestination: {
          contactDetails: { firstName: string; lastName: string; phone: string; company?: string };
          address: { addressLine: string; city: string; postalCode: string; country: "GB" };
        };
      };
    };
    buyerNote: string;
    lineItems: Array<{
      productName: { original: string };
      quantity: number;
      price: WixMoneyAmount;
      totalPriceBeforeTax: WixMoneyAmount;
      totalPriceAfterTax: WixMoneyAmount;
      taxDetails: { taxRate: "0"; totalTax: WixMoneyAmount };
      itemType: { preset: "PHYSICAL" };
      paymentOption: "FULL_PAYMENT_OFFLINE";
      catalogReference?: { catalogItemId: string; appId: typeof WIX_CATALOG_APP_ID };
    }>;
    priceSummary: {
      subtotal: WixMoneyAmount;
      shipping: WixMoneyAmount;
      tax: WixMoneyAmount;
      discount: WixMoneyAmount;
      total: WixMoneyAmount;
    };
  };
}

export function isWixGuid(value: string): boolean {
  const id = value.trim().toLowerCase();
  return WIX_GUID.test(id) && !BLOCKED_GUIDS.has(id);
}

export function isWixCatalogItemId(value: string): boolean {
  return isWixGuid(value);
}

export function splitPersonName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

export function structuredAddress(input: { line?: string; city?: string; postcode?: string }): {
  addressLine: string;
  city: string;
  postalCode: string;
  country: "GB";
} {
  let line = (input.line ?? "").trim();
  let city = (input.city ?? "").trim();
  let postalCode = (input.postcode ?? "").trim().toUpperCase();
  const found = line.match(/\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/i);
  if (!postalCode && found?.[1]) postalCode = found[1].toUpperCase().replace(/\s+/, " ");
  if (found) line = line.replace(found[0], "").replace(/[,\s]+$/g, "").trim();
  if (!city && line.includes(",")) {
    const parts = line.split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length >= 2) {
      city = parts[parts.length - 1] ?? "";
      line = parts.slice(0, -1).join(", ");
    }
  }
  return { addressLine: line, city, postalCode, country: "GB" };
}

/** Fills Wix name and address parts from older flat contactName and deliveryAddress values. */
export function normalizeLocalOrder(order: UnifiedOrder): UnifiedOrder {
  const names = splitPersonName(order.contactName);
  const fromFlat = structuredAddress({
    line: order.addressLine || order.deliveryAddress,
    city: order.city,
    postcode: order.postalCode,
  });
  const collection = order.fulfillment === "COLLECTION";
  const addressLine = collection ? order.addressLine || "Collection (Knutton)" : fromFlat.addressLine;
  const city = collection ? order.city || "Knutton" : fromFlat.city;
  const postalCode = collection ? order.postalCode || "" : fromFlat.postalCode;
  const deliveryAddress = collection
    ? "Collection (Knutton)"
    : [addressLine, city, postalCode].filter(Boolean).join(", ");
  return {
    ...order,
    contactFirstName: order.contactFirstName?.trim() || names.firstName,
    contactLastName: order.contactLastName?.trim() || names.lastName,
    addressLine,
    city,
    postalCode,
    country: "GB",
    deliveryAddress: deliveryAddress || order.deliveryAddress,
    wixContactId: order.wixContactId && isWixGuid(order.wixContactId) ? order.wixContactId : undefined,
  };
}

function money(value: number): WixMoneyAmount {
  const safe = Number.isFinite(value) ? value : 0;
  const amount = Math.max(safe, 0.01).toFixed(2);
  return { amount };
}

function zeroMoney(): WixMoneyAmount {
  return { amount: "0.00" };
}

function contactDetails(order: UnifiedOrder): { firstName: string; lastName: string; phone: string; company?: string } {
  const details: { firstName: string; lastName: string; phone: string; company?: string } = {
    firstName: order.contactFirstName ?? "",
    lastName: order.contactLastName ?? "",
    phone: order.contactPhone,
  };
  if (order.companyName?.trim()) details.company = order.companyName.trim();
  return details;
}

function addressOf(order: UnifiedOrder): { addressLine: string; city: string; postalCode: string; country: "GB" } {
  return {
    addressLine: order.addressLine ?? "",
    city: order.city ?? "",
    postalCode: order.postalCode ?? "",
    country: "GB",
  };
}

/**
 * Allowlist for POST https://www.wixapis.com/ecom/v1/orders.
 * Labour, mileage, driver flags, oven plans, box counts, and stock notes are not copied.
 * A zero merchandise price is sent as 0.01 so Wix does not mark the order paid.
 */
export function buildCleanWixOrderPayload(localOrder: UnifiedOrder): CleanWixOrderPayload {
  const order = normalizeLocalOrder(localOrder);
  const people = contactDetails(order);
  const address = addressOf(order);
  let subtotal = 0;
  const lineItems: CleanWixOrderPayload["order"]["lineItems"] = order.lineItems.map((line) => {
    const quantity = Math.max(1, Math.round(Number.isFinite(line.quantity) ? line.quantity : 1));
    const unit = Math.max(Number.isFinite(line.unitPrice) ? line.unitPrice : 0, 0.01);
    const lineTotal = unit * quantity;
    subtotal += lineTotal;
    const product = line.variant?.trim() ? `${line.name} (${line.variant.trim()})` : line.name;
    const item: CleanWixOrderPayload["order"]["lineItems"][number] = {
      productName: { original: product },
      quantity,
      price: money(unit),
      totalPriceBeforeTax: money(lineTotal),
      totalPriceAfterTax: money(lineTotal),
      taxDetails: { taxRate: "0", totalTax: zeroMoney() },
      itemType: { preset: "PHYSICAL" },
      paymentOption: "FULL_PAYMENT_OFFLINE",
    };
    if (isWixCatalogItemId(line.catalogItemId)) {
      item.catalogReference = { catalogItemId: line.catalogItemId, appId: WIX_CATALOG_APP_ID };
    }
    return item;
  });
  const merchandise = lineItems.length === 0 ? 0.01 : Math.max(subtotal, 0.01);
  const buyerNote = [
    order.deliveryDate ? `Delivery date: ${order.deliveryDate}` : "",
    order.deliveryWindow ? `Delivery window: ${order.deliveryWindow}` : "",
    order.poReference?.trim() ? `Purchase order: ${order.poReference.trim()}` : "",
    order.dietaryNotes?.trim() ? `Notes: ${order.dietaryNotes.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const buyerInfo: CleanWixOrderPayload["order"]["buyerInfo"] = { email: order.contactEmail };
  if (order.wixContactId && isWixGuid(order.wixContactId)) buyerInfo.contactId = order.wixContactId;
  const zero = zeroMoney();
  return {
    order: {
      currency: "GBP",
      weightUnit: "KG",
      status: "APPROVED",
      paymentStatus: order.paymentStatus === "PAID" ? "PAID" : "NOT_PAID",
      fulfillmentStatus: "NOT_FULFILLED",
      channelInfo: { type: "BACKOFFICE_MERCHANT" },
      buyerInfo,
      billingInfo: { contactDetails: people, address },
      shippingInfo: {
        logistics: {
          deliveryTime: `${order.deliveryDate} ${order.deliveryWindow}`.trim(),
          instructions: order.fulfillment === "COLLECTION" ? "Collection from Knutton" : "Local delivery",
          shippingDestination: { contactDetails: people, address },
        },
      },
      buyerNote,
      lineItems,
      priceSummary: {
        subtotal: money(merchandise),
        shipping: zero,
        tax: zero,
        discount: zero,
        total: money(merchandise),
      },
    },
  };
}
