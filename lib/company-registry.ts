"use client";

import { useSyncExternalStore } from "react";
import { CORPORATE_ACCOUNTS, type CorporateAccount } from "@/lib/corporate-portal";
import { splitPersonName } from "@/lib/wix-order-fields";

const STORAGE_KEY = "scone-company-registry";

let current: CorporateAccount[] = CORPORATE_ACCOUNTS;
let cachedRaw: string | null = null;
const listeners = new Set<() => void>();

function clean(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function slug(value: string): string {
  const base = value.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 24);
  return base || "company";
}

function extrasFrom(raw: string): CorporateAccount[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const rows: CorporateAccount[] = [];
  const seen = new Set(CORPORATE_ACCOUNTS.map((account) => account.companyName.toLowerCase()));
  for (const entry of parsed.slice(0, 30)) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const companyName = clean(row.companyName, 80);
    const username = clean(row.username, 40);
    const password = clean(row.password, 40);
    if (!companyName || !username || password.length < 4) continue;
    if (seen.has(companyName.toLowerCase())) continue;
    const contactName = clean(row.contactName, 80);
    const names = splitPersonName(contactName);
    seen.add(companyName.toLowerCase());
    rows.push({
      companyName,
      username,
      password,
      contactName,
      contactFirstName: clean(row.contactFirstName, 40) || names.firstName,
      contactLastName: clean(row.contactLastName, 40) || names.lastName,
      email: clean(row.email, 80),
      area: clean(row.area, 40),
      postcode: clean(row.postcode, 8),
    });
  }
  return rows;
}

function read(): CorporateAccount[] {
  if (typeof window === "undefined") return CORPORATE_ACCOUNTS;
  let raw = "";
  try {
    raw = window.localStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return current;
  }
  if (raw === cachedRaw) return current;
  cachedRaw = raw;
  const extras = extrasFrom(raw);
  current = extras.length > 0 ? [...CORPORATE_ACCOUNTS, ...extras] : CORPORATE_ACCOUNTS;
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key && event.key !== STORAGE_KEY) return;
    cachedRaw = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useCompanyAccounts(): CorporateAccount[] {
  return useSyncExternalStore(subscribe, read, () => CORPORATE_ACCOUNTS);
}

export function registerLocalCompany(input: {
  companyName: string;
  contactName: string;
  email: string;
  area: string;
  postcode: string;
  username: string;
  password: string;
}): { account: CorporateAccount | null; error: string; generatedPassword: boolean } {
  const companyName = clean(input.companyName, 80);
  const contactName = clean(input.contactName, 80);
  const email = clean(input.email, 80);
  const area = clean(input.area, 40);
  const postcode = clean(input.postcode, 8).toUpperCase();
  if (!companyName) return { account: null, error: "Enter the company name.", generatedPassword: false };
  if (!contactName) return { account: null, error: "Enter a contact name.", generatedPassword: false };
  if (!email.includes("@") || !email.includes(".")) return { account: null, error: "Enter a contact email.", generatedPassword: false };
  if (!area && !postcode) return { account: null, error: "Enter a delivery area or postcode.", generatedPassword: false };
  const accounts = read();
  if (accounts.some((account) => account.companyName.toLowerCase() === companyName.toLowerCase())) {
    return { account: null, error: "That company is already on this browser.", generatedPassword: false };
  }
  const requestedUser = clean(input.username, 40);
  const username = requestedUser || slug(companyName);
  const typedPassword = clean(input.password, 40);
  const generatedPassword = typedPassword.length === 0;
  const password = generatedPassword ? "welcome1" : typedPassword;
  if (password.length < 4) return { account: null, error: "Use a passcode of at least 4 characters.", generatedPassword: false };
  const names = splitPersonName(contactName);
  const account: CorporateAccount = {
    companyName,
    username,
    password,
    contactName,
    contactFirstName: names.firstName,
    contactLastName: names.lastName,
    email,
    area,
    postcode,
  };
  const extras = accounts.filter((entry) => !CORPORATE_ACCOUNTS.some((seed) => seed.companyName === entry.companyName));
  const next = [...extras, account];
  const raw = JSON.stringify(next);
  cachedRaw = raw;
  current = [...CORPORATE_ACCOUNTS, ...next];
  try {
    window.localStorage.setItem(STORAGE_KEY, raw);
  } catch {
    return { account: null, error: "This browser could not save the company.", generatedPassword: false };
  }
  listeners.forEach((listener) => listener());
  return { account, error: "", generatedPassword };
}
