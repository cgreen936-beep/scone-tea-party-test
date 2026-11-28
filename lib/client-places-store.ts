"use client";

import { useSyncExternalStore } from "react";
import { addressKey, companyKey, migrateClientRecord, type ClientAddress, type ClientRecord } from "@/lib/client-places";
import { withCompanySeeds } from "@/lib/company-seeds";
import { splitPersonName } from "@/lib/wix-order-fields";

const KEY = "scone-sarah-client-places";
const EMPTY: Record<string, ClientRecord> = {};

let cacheRaw: string | null = null;
let cacheValue: Record<string, ClientRecord> = EMPTY;
const listeners = new Set<() => void>();

function clean(value: unknown, limit: number): string {
  return typeof value === "string" ? value.replace(/[—–]/g, " ").trim().slice(0, limit) : "";
}

function read(): Record<string, ClientRecord> {
  if (typeof window === "undefined") return EMPTY;
  const raw = window.localStorage.getItem(KEY) ?? "";
  if (cacheRaw !== null && raw === cacheRaw) return cacheValue;
  cacheRaw = raw;
  if (!raw) {
    cacheValue = withCompanySeeds({});
    return cacheValue;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      cacheValue = withCompanySeeds({});
      return cacheValue;
    }
    const next: Record<string, ClientRecord> = {};
    for (const [key, value] of Object.entries(parsed).slice(0, 40)) {
      if (!value || typeof value !== "object") continue;
      const row = value as Partial<ClientRecord>;
      const addresses = Array.isArray(row.addresses) ? row.addresses.flatMap((entry) => {
        if (!entry || typeof entry !== "object") return [];
        const address = entry as Partial<ClientAddress>;
        const line = clean(address.line, 200);
        const postcode = clean(address.postcode, 8).toUpperCase();
        const city = clean(address.city, 80);
        const label = clean(address.label, 40);
        if (!line) return [];
        return [{ line, postcode, city, country: "GB" as const, label: label || undefined }];
      }).slice(0, 12) : [];
      const companyName = clean(row.companyName, 80);
      next[companyKey(key)] = migrateClientRecord({
        companyName: companyName || undefined,
        contactName: clean(row.contactName, 80),
        firstName: clean(row.firstName, 40),
        lastName: clean(row.lastName, 40),
        email: clean(row.email, 80),
        phone: clean(row.phone, 40),
        poReference: clean(row.poReference, 40),
        dietaryNotes: clean(row.dietaryNotes, 240),
        profileEdited: row.profileEdited === true || undefined,
        addresses,
      });
    }
    cacheValue = withCompanySeeds(next);
  } catch {
    cacheValue = withCompanySeeds({});
  }
  return cacheValue;
}

function publish(next: Record<string, ClientRecord>) {
  cacheValue = next;
  cacheRaw = JSON.stringify(next);
  try {
    if (Object.keys(next).length === 0) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, cacheRaw);
  } catch {
    /* The details stay in memory for this tab. */
  }
  listeners.forEach((listener) => listener());
}

export function useClientPlaces(): Record<string, ClientRecord> {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === KEY) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    read,
    () => EMPTY,
  );
}

export function readClientPlaces(): Record<string, ClientRecord> {
  return read();
}

export function rememberClient(companyName: string, input: {
  contactName: string;
  email: string;
  phone: string;
  poReference: string;
  dietaryNotes: string;
  address?: ClientAddress | null;
}) {
  const key = companyKey(companyName);
  if (!key) return;
  const current = read();
  const previous = current[key];
  const names = splitPersonName(input.contactName);
  const addresses = previous?.addresses ? [...previous.addresses] : [];
  if (input.address?.line.trim()) {
    const label = clean(input.address.label, 40);
    const nextAddress = {
      line: clean(input.address.line, 200),
      postcode: clean(input.address.postcode, 8).toUpperCase(),
      city: clean(input.address.city, 80),
      country: "GB" as const,
      label: label || undefined,
    };
    const id = addressKey(nextAddress);
    const rest = addresses.filter((address) => addressKey(address) !== id);
    addresses.splice(0, addresses.length, nextAddress, ...rest);
  }
  const next = { ...current };
  next[key] = migrateClientRecord({
    companyName: previous?.companyName,
    contactName: clean(input.contactName, 80),
    firstName: names.firstName,
    lastName: names.lastName,
    email: clean(input.email, 80),
    phone: clean(input.phone, 40),
    poReference: clean(input.poReference, 40),
    dietaryNotes: clean(input.dietaryNotes, 240),
    profileEdited: previous?.profileEdited,
    addresses: addresses.slice(0, 12),
  });
  const keys = Object.keys(next);
  if (keys.length > 40) {
    for (const extra of keys.slice(0, keys.length - 40)) delete next[extra];
  }
  publish(next);
}

/** Replaces the saved company name, contact, and delivery addresses for one client. */
export function saveCustomerProfile(companyName: string, input: {
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  addresses: ClientAddress[];
}) {
  const key = companyKey(companyName);
  if (!key) return;
  const current = read();
  const previous = current[key];
  const names = splitPersonName(input.contactName);
  const addresses: ClientAddress[] = [];
  const seen = new Set<string>();
  for (const address of input.addresses) {
    const line = clean(address.line, 200);
    const postcode = clean(address.postcode, 8).toUpperCase();
    if (!line || !postcode) continue;
    const nextAddress: ClientAddress = {
      line,
      postcode,
      city: clean(address.city, 80),
      country: "GB",
      label: clean(address.label, 40) || undefined,
    };
    const id = addressKey(nextAddress);
    if (seen.has(id)) continue;
    seen.add(id);
    addresses.push(nextAddress);
  }
  const displayName = clean(input.companyName, 80);
  const next = { ...current };
  next[key] = migrateClientRecord({
    companyName: displayName || undefined,
    contactName: clean(input.contactName, 80),
    firstName: names.firstName,
    lastName: names.lastName,
    email: clean(input.email, 80),
    phone: clean(input.phone, 40),
    poReference: previous?.poReference ?? "",
    dietaryNotes: previous?.dietaryNotes ?? "",
    profileEdited: true,
    addresses: addresses.slice(0, 12),
  });
  publish(next);
}
