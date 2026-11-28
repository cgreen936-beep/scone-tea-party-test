import { extractPostcode } from "@/lib/delivery-route";
import { splitPersonName, structuredAddress } from "@/lib/wix-order-fields";

export interface ClientAddress {
  line: string;
  postcode: string;
  city?: string;
  country?: "GB";
  /** Short name such as IC5, so two sites at the same company stay easy to tell apart. */
  label?: string;
}

export interface ClientRecord {
  /** Name shown on the order form and invoices when Sarah has edited the company. */
  companyName?: string;
  contactName: string;
  firstName?: string;
  lastName?: string;
  email: string;
  phone: string;
  poReference: string;
  dietaryNotes: string;
  /** When true, saved contact details and addresses stay as Sarah left them. */
  profileEdited?: boolean;
  addresses: ClientAddress[];
}

export interface ClientOrderSource {
  companyName?: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  deliveryAddress: string;
  deliveryDate: string;
  fulfillment?: string;
  poReference?: string;
  dietaryNotes?: string;
}

export function companyKey(name: string): string {
  const key = name.trim().toLowerCase();
  if (key === "biocomposites") return "biocomposits";
  return key;
}

export function formatAddress(address: ClientAddress): string {
  const full = [address.line, address.city, address.postcode].filter((part) => part?.trim()).join(", ");
  const label = address.label?.trim();
  return label ? `${label}: ${full}` : full;
}

export function addressKey(address: ClientAddress): string {
  return `${address.line.trim().toLowerCase()}|${address.postcode.trim().toLowerCase()}`;
}

export function splitDeliveryAddress(value: string): ClientAddress | null {
  const trimmed = value.trim();
  if (!trimmed || /collection/i.test(trimmed)) return null;
  const postcode = extractPostcode(trimmed);
  const structured = structuredAddress({ line: trimmed, postcode });
  if (!structured.addressLine) return null;
  return {
    line: structured.addressLine,
    postcode: structured.postalCode,
    city: structured.city,
    country: "GB",
  };
}

/** Older saved clients only have contactName, line, and postcode. Name parts and city are filled here. */
export function migrateClientRecord(record: ClientRecord): ClientRecord {
  const names = splitPersonName(record.contactName);
  return {
    ...record,
    firstName: record.firstName?.trim() || names.firstName,
    lastName: record.lastName?.trim() || names.lastName,
    addresses: record.addresses.map((address) => {
      const structured = structuredAddress({ line: address.line, city: address.city, postcode: address.postcode });
      return {
        line: structured.addressLine || address.line,
        postcode: structured.postalCode || address.postcode,
        city: address.city?.trim() || structured.city,
        country: "GB" as const,
        label: address.label?.trim() || undefined,
      };
    }),
  };
}

function blankRecord(): ClientRecord {
  return { contactName: "", firstName: "", lastName: "", email: "", phone: "", poReference: "", dietaryNotes: "", addresses: [] };
}

export function detailsFromOrders(companyName: string, orders: ClientOrderSource[]): ClientRecord {
  const key = companyKey(companyName);
  if (!key) return blankRecord();
  const matches = orders
    .filter((order) => companyKey(order.companyName ?? "") === key)
    .sort((left, right) => right.deliveryDate.localeCompare(left.deliveryDate));
  const record = blankRecord();
  const seen = new Set<string>();
  for (const order of matches) {
    if (!record.contactName && order.contactName.trim()) {
      record.contactName = order.contactName.trim();
      const names = splitPersonName(record.contactName);
      record.firstName = names.firstName;
      record.lastName = names.lastName;
    }
    if (!record.email && order.contactEmail.trim()) record.email = order.contactEmail.trim();
    if (!record.phone && order.contactPhone.trim()) record.phone = order.contactPhone.trim();
    if (!record.poReference && order.poReference?.trim()) record.poReference = order.poReference.trim();
    if (!record.dietaryNotes && order.dietaryNotes?.trim()) record.dietaryNotes = order.dietaryNotes.trim();
    if (order.fulfillment === "COLLECTION") continue;
    const address = splitDeliveryAddress(order.deliveryAddress);
    if (!address) continue;
    const id = addressKey(address);
    if (seen.has(id)) continue;
    seen.add(id);
    record.addresses.push(address);
  }
  return record;
}

export function mergeDetails(fromOrders: ClientRecord, saved?: ClientRecord): ClientRecord {
  if (!saved) return fromOrders;
  if (saved.profileEdited) return migrateClientRecord(saved);
  const addresses: ClientAddress[] = [];
  const seen = new Set<string>();
  for (const address of [...saved.addresses, ...fromOrders.addresses]) {
    const id = addressKey(address);
    if (!address.line.trim() || seen.has(id)) continue;
    seen.add(id);
    addresses.push(address);
  }
  return migrateClientRecord({
    contactName: saved.contactName || fromOrders.contactName,
    firstName: saved.firstName || fromOrders.firstName,
    lastName: saved.lastName || fromOrders.lastName,
    email: saved.email || fromOrders.email,
    phone: saved.phone || fromOrders.phone,
    poReference: saved.poReference || fromOrders.poReference,
    dietaryNotes: saved.dietaryNotes || fromOrders.dietaryNotes,
    addresses: addresses.slice(0, 12),
  });
}
