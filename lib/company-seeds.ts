import { migrateClientRecord, addressKey, type ClientAddress, type ClientRecord } from "@/lib/client-places";
import { structuredAddress } from "@/lib/wix-order-fields";

export interface CompanySeed {
  key: string;
  contactName: string;
  email: string;
  phone: string;
  addresses: ClientAddress[];
}

function seededAddress(full: string, label?: string): ClientAddress {
  const structured = structuredAddress({ line: full });
  return {
    label,
    line: structured.addressLine,
    city: structured.city,
    postcode: structured.postalCode,
    country: "GB",
  };
}

/** Default sites and mock contacts. Saved names, emails, phones, and addresses are left as the user edited them. */
export const COMPANY_SEEDS: CompanySeed[] = [
  {
    key: "codeweavers",
    contactName: "Codeweavers Accounts",
    email: "accounts@codeweavers.test",
    phone: "01785 000016",
    addresses: [seededAddress("Unit 16 & 17 Waterfront Way, Stafford, ST16 2HQ")],
  },
  {
    key: "leoni",
    contactName: "Leoni Accounts",
    email: "accounts@leoni.test",
    phone: "01782 000005",
    addresses: [seededAddress("Lower Milehouse Lane, Newcastle-under-Lyme, Staffordshire, ST5 9BT")],
  },
  {
    key: "biocomposits",
    contactName: "BioComposites Accounts",
    email: "accounts@biocomposites.test",
    phone: "01782 000004",
    addresses: [
      seededAddress(
        "Innovation Centre 5 (IC5), Innovation Way, Keele University Science and Innovation Park, Keele, Newcastle-under-Lyme, ST5 5NL",
        "IC5",
      ),
      seededAddress(
        "Innovation Centre 4 (IC4), Keele University Science and Innovation Park, Keele, Newcastle-under-Lyme, ST5 5NL",
        "IC4",
      ),
    ],
  },
];

export function companyLabel(name: string): string {
  const key = name.trim().toLowerCase();
  if (key === "biocomposits" || key === "biocomposites") return "BioComposites";
  return name.trim();
}

function filled(value: string | undefined): string {
  return value?.trim() ?? "";
}

function samePlace(left: ClientAddress, right: ClientAddress): boolean {
  if (left.label && right.label && left.label.trim().toLowerCase() === right.label.trim().toLowerCase()) return true;
  if (addressKey(left) === addressKey(right)) return true;
  if (!left.postcode || left.postcode.toLowerCase() !== right.postcode.toLowerCase()) return false;
  const a = left.line.trim().toLowerCase();
  const b = right.line.trim().toLowerCase();
  return a.length > 0 && b.length > 0 && (a.includes(b) || b.includes(a));
}

function mergeSeed(seed: CompanySeed, saved?: ClientRecord): ClientRecord {
  if (saved?.profileEdited) return migrateClientRecord(saved);
  const addresses = (saved?.addresses ?? []).map((address) => {
    if (address.label?.trim()) return address;
    const match = seed.addresses.find((candidate) => samePlace(candidate, address));
    return match?.label ? { ...address, label: match.label } : address;
  });
  for (const address of seed.addresses) {
    if (addresses.some((current) => samePlace(current, address))) continue;
    addresses.push(address);
  }
  return migrateClientRecord({
    contactName: filled(saved?.contactName) || seed.contactName,
    firstName: filled(saved?.firstName),
    lastName: filled(saved?.lastName),
    email: filled(saved?.email) || seed.email,
    phone: filled(saved?.phone) || seed.phone,
    poReference: filled(saved?.poReference),
    dietaryNotes: filled(saved?.dietaryNotes),
    addresses: addresses.slice(0, 12),
  });
}

/** Fills missing company details in memory. It does not write localStorage. */
export function withCompanySeeds(stored: Record<string, ClientRecord>): Record<string, ClientRecord> {
  const next = { ...stored };
  for (const seed of COMPANY_SEEDS) {
    next[seed.key] = mergeSeed(seed, next[seed.key]);
  }
  return next;
}
