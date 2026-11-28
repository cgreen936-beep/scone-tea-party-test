import type { ExtraCategory } from "@/lib/business-records";

export type ReceiptPlace =
  | { kind: "extra"; category: ExtraCategory }
  | { kind: "overhead"; overheadId: string };

export interface ReceiptDraft {
  merchant: string;
  date: string;
  amount: number | null;
  place: ReceiptPlace;
  reason: string;
}

export const RECEIPT_PLACES: Array<{ id: string; label: string; place: ReceiptPlace }> = [
  { id: "extra:extra-fuel", label: "Extra fuel and delivery runs", place: { kind: "extra", category: "extra-fuel" } },
  { id: "extra:extra-electricity", label: "Extra electricity", place: { kind: "extra", category: "extra-electricity" } },
  { id: "extra:cleaning", label: "Cleaning products and consumables", place: { kind: "extra", category: "cleaning" } },
  { id: "extra:machinery", label: "Machinery, equipment, or repairs", place: { kind: "extra", category: "machinery" } },
  { id: "extra:other", label: "Other extras, including shop receipts", place: { kind: "extra", category: "other" } },
  { id: "overhead:fuel", label: "Monthly overhead: Fuel", place: { kind: "overhead", overheadId: "fuel" } },
  { id: "overhead:car", label: "Monthly overhead: Car", place: { kind: "overhead", overheadId: "car" } },
  { id: "overhead:rent", label: "Monthly overhead: Rent", place: { kind: "overhead", overheadId: "rent" } },
  { id: "overhead:insurance", label: "Monthly overhead: Insurance", place: { kind: "overhead", overheadId: "insurance" } },
  { id: "overhead:telephone", label: "Monthly overhead: Telephone", place: { kind: "overhead", overheadId: "telephone" } },
  { id: "overhead:website", label: "Monthly overhead: Website", place: { kind: "overhead", overheadId: "website" } },
  { id: "overhead:accountancy", label: "Monthly overhead: Accountancy", place: { kind: "overhead", overheadId: "accountancy" } },
];

export function placeId(place: ReceiptPlace): string {
  return place.kind === "extra" ? `extra:${place.category}` : `overhead:${place.overheadId}`;
}

export function placeFromId(id: string): ReceiptPlace {
  return RECEIPT_PLACES.find((entry) => entry.id === id)?.place ?? { kind: "extra", category: "other" };
}

export function placeLabel(place: ReceiptPlace): string {
  return RECEIPT_PLACES.find((entry) => entry.id === placeId(place))?.label ?? "Other extras, including shop receipts";
}

function moneyOn(line: string): number | null {
  const matches = [...line.matchAll(/£\s*(\d{1,6}(?:[.,]\d{2})?)/g)];
  if (matches.length === 0) return null;
  const raw = matches[matches.length - 1][1].replace(",", ".");
  const amount = Number(raw);
  return Number.isFinite(amount) ? Math.round(amount * 100) / 100 : null;
}

function pickAmount(text: string): number | null {
  const lines = text.split(/\r?\n/);
  const totals = lines.filter((line) => /\btotal\b/i.test(line) && !/sub\s*total|vat/i.test(line));
  for (const line of totals.reverse()) {
    const amount = moneyOn(line);
    if (amount !== null) return amount;
  }
  const any = lines.map(moneyOn).filter((amount): amount is number => amount !== null);
  return any.length > 0 ? any[any.length - 1] : null;
}

function pickDate(text: string): string {
  const match = text.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (!match) return "";
  const day = match[1].padStart(2, "0");
  const month = match[2].padStart(2, "0");
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  const iso = `${year}-${month}-${day}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : "";
}

function pickMerchant(text: string): string {
  const line = text
    .split(/\r?\n/)
    .map((entry) => entry.replace(/\d[\d ]{11,}\d/g, "").trim())
    .find((entry) => /[A-Za-z]/.test(entry) && !/^\d/.test(entry) && !/total|vat|subtotal/i.test(entry));
  return (line ?? "Receipt").replace(/[—–]/g, " ").slice(0, 80);
}

function guessPlace(text: string): { place: ReceiptPlace; reason: string } {
  const haystack = text.toLowerCase();
  if (/rent|landlord/.test(haystack)) return { place: { kind: "overhead", overheadId: "rent" }, reason: "This looks like rent, so the monthly Rent overhead is suggested." };
  if (/insurance|aviva|axa/.test(haystack)) return { place: { kind: "overhead", overheadId: "insurance" }, reason: "This looks like insurance, so the monthly Insurance overhead is suggested." };
  if (/vodafone|giffgaff|\bee\b|\bo2\b|telephone|phone bill/.test(haystack)) return { place: { kind: "overhead", overheadId: "telephone" }, reason: "This looks like a phone bill, so the monthly Telephone overhead is suggested." };
  if (/squarespace|website|domain name|\bwix\b/.test(haystack)) return { place: { kind: "overhead", overheadId: "website" }, reason: "This looks like a website bill, so the monthly Website overhead is suggested." };
  if (/accountant|accountancy|bookkeep/.test(haystack)) return { place: { kind: "overhead", overheadId: "accountancy" }, reason: "This looks like accountancy, so the monthly Accountancy overhead is suggested." };
  if (/shell|\bbp\b|esso|texaco|petrol|diesel|\bfuel\b/.test(haystack)) return { place: { kind: "extra", category: "extra-fuel" }, reason: "This looks like a fuel stop, so it is suggested as extra fuel." };
  if (/electric|octopus|british gas|e\.on|electricity/.test(haystack)) return { place: { kind: "extra", category: "extra-electricity" }, reason: "This looks like an electricity bill, so extra electricity is suggested." };
  if (/clean|fairy|bleach|detergent|washing up/.test(haystack)) return { place: { kind: "extra", category: "cleaning" }, reason: "This looks like cleaning supplies." };
  if (/screwfix|toolstation|repair|machine|equipment|fridge/.test(haystack)) return { place: { kind: "extra", category: "machinery" }, reason: "This looks like equipment or a repair." };
  if (/morrisons|tesco|aldi|lidl|asda|sainsbury|grocery|co-op/.test(haystack)) {
    return { place: { kind: "extra", category: "other" }, reason: "This looks like a shop receipt. It is kept as an extra so recipe ingredient costs are not counted twice." };
  }
  return { place: { kind: "extra", category: "other" }, reason: "No matching bill type was found, so Other extras is suggested. Change the place before saving if this belongs somewhere else." };
}

export function readReceipt(text: string): ReceiptDraft {
  const cleaned = text.replace(/[—–]/g, " ").slice(0, 4000);
  const guessed = guessPlace(cleaned);
  return {
    merchant: pickMerchant(cleaned),
    date: pickDate(cleaned),
    amount: pickAmount(cleaned),
    place: guessed.place,
    reason: guessed.reason,
  };
}
