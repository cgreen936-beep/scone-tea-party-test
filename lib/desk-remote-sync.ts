"use client";

import { corporateSubmissionsClient, replaceCorporateSubmissions } from "@/lib/corporate-submissions";
import { noteDatabaseMissing, noteDatabaseReady, noteDatabaseSave, noteDatabaseUnreachable, noteLocalSave } from "@/lib/desk-save-status";
import { restoreIngredientDeskIfEmpty } from "@/lib/ingredient-desk-sync";
import { orderMarksClient, replaceOrderMarks } from "@/lib/corporate-order-marks";
import { currentSupplierItems, replaceSupplierItems } from "@/lib/supplier-store";

function remember(where: string | undefined, configured: boolean | undefined) {
  if (where === "database") noteDatabaseSave();
  else if (configured) noteDatabaseUnreachable();
  else noteLocalSave();
}

export async function syncSuppliers(): Promise<string> {
  try {
    const response = await fetch("/api/suppliers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: currentSupplierItems() }),
    });
    if (!response.ok) {
      noteLocalSave();
      return "local";
    }
    const body = (await response.json()) as { where?: string; configured?: boolean };
    remember(body.where, body.configured);
    return body.where ?? "local";
  } catch {
    noteLocalSave();
    return "local";
  }
}

let corporateTimer = 0;

export function scheduleCorporateSync() {
  if (typeof window === "undefined") return;
  window.clearTimeout(corporateTimer);
  corporateTimer = window.setTimeout(() => {
    void syncCorporate();
  }, 400);
}

export async function syncCorporate(): Promise<string> {
  try {
    const response = await fetch("/api/corporate-desk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        marks: orderMarksClient(),
        submissions: corporateSubmissionsClient(),
      }),
    });
    if (!response.ok) {
      noteLocalSave();
      return "local";
    }
    const body = (await response.json()) as { where?: string; configured?: boolean };
    remember(body.where, body.configured);
    return body.where ?? "local";
  } catch {
    noteLocalSave();
    return "local";
  }
}

type DeskProbe = "loaded" | "ready" | "missing";

async function restoreSuppliers(): Promise<DeskProbe> {
  if (currentSupplierItems().length > 0) {
    const where = await syncSuppliers();
    return where === "database" ? "ready" : "missing";
  }
  const response = await fetch("/api/suppliers");
  if (!response.ok) return "missing";
  const body = (await response.json()) as { items?: unknown; where?: string };
  if (body.where !== "database") return "missing";
  if (!Array.isArray(body.items) || body.items.length === 0) return "ready";
  replaceSupplierItems(body.items);
  return "loaded";
}

async function restoreCorporate(): Promise<DeskProbe> {
  const localMarks = orderMarksClient();
  const localSubmissions = corporateSubmissionsClient();
  if (Object.keys(localMarks).length > 0 || localSubmissions.length > 0) {
    const where = await syncCorporate();
    return where === "database" ? "ready" : "missing";
  }
  const response = await fetch("/api/corporate-desk");
  if (!response.ok) return "missing";
  const body = (await response.json()) as { marks?: unknown; submissions?: unknown; where?: string };
  if (body.where !== "database") return "missing";
  const marks = body.marks && typeof body.marks === "object" && !Array.isArray(body.marks) ? body.marks : {};
  const submissions = Array.isArray(body.submissions) ? body.submissions : [];
  if (Object.keys(marks).length === 0 && submissions.length === 0) return "ready";
  replaceOrderMarks(marks);
  replaceCorporateSubmissions(submissions);
  return "loaded";
}

export async function restoreSharedDesk() {
  let configured = false;
  const probes: DeskProbe[] = [];
  try {
    const status = await fetch("/api/desk-status");
    if (status.ok) {
      const body = (await status.json()) as { configured?: boolean };
      configured = body.configured === true;
    }
    probes.push(await restoreSuppliers());
    probes.push(await restoreCorporate());
    probes.push(await restoreIngredientDeskIfEmpty());
  } catch {
    configured = false;
  }
  if (probes.includes("loaded")) noteDatabaseSave(true);
  else if (configured && probes.includes("missing")) noteDatabaseUnreachable();
  else if (probes.includes("ready")) noteDatabaseReady();
  else noteDatabaseMissing();
}
