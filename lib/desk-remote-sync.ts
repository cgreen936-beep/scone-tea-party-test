"use client";

import { corporateSubmissionsClient, replaceCorporateSubmissions } from "@/lib/corporate-submissions";
import { noteDatabaseMissing, noteDatabaseReady, noteDatabaseSave, noteLocalSave } from "@/lib/desk-save-status";
import { restoreIngredientDeskIfEmpty } from "@/lib/ingredient-desk-sync";
import { orderMarksClient, replaceOrderMarks } from "@/lib/corporate-order-marks";
import { currentSupplierItems, replaceSupplierItems } from "@/lib/supplier-store";

function remember(where: string | undefined) {
  if (where === "database") noteDatabaseSave();
  else noteLocalSave();
}

export async function syncSuppliers() {
  try {
    const response = await fetch("/api/suppliers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: currentSupplierItems() }),
    });
    if (!response.ok) {
      noteLocalSave();
      return;
    }
    const body = (await response.json()) as { where?: string };
    remember(body.where);
  } catch {
    noteLocalSave();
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

export async function syncCorporate() {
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
      return;
    }
    const body = (await response.json()) as { where?: string };
    remember(body.where);
  } catch {
    noteLocalSave();
  }
}

async function restoreSuppliers(): Promise<boolean> {
  if (currentSupplierItems().length > 0) {
    await syncSuppliers();
    return false;
  }
  const response = await fetch("/api/suppliers");
  if (!response.ok) return false;
  const body = (await response.json()) as { items?: unknown; where?: string };
  if (body.where !== "database" || !Array.isArray(body.items) || body.items.length === 0) return false;
  replaceSupplierItems(body.items);
  return true;
}

async function restoreCorporate(): Promise<boolean> {
  const localMarks = orderMarksClient();
  const localSubmissions = corporateSubmissionsClient();
  if (Object.keys(localMarks).length > 0 || localSubmissions.length > 0) {
    await syncCorporate();
    return false;
  }
  const response = await fetch("/api/corporate-desk");
  if (!response.ok) return false;
  const body = (await response.json()) as { marks?: unknown; submissions?: unknown; where?: string };
  if (body.where !== "database") return false;
  const marks = body.marks && typeof body.marks === "object" && !Array.isArray(body.marks) ? body.marks : {};
  const submissions = Array.isArray(body.submissions) ? body.submissions : [];
  if (Object.keys(marks).length === 0 && submissions.length === 0) return false;
  replaceOrderMarks(marks);
  replaceCorporateSubmissions(submissions);
  return true;
}

export async function restoreSharedDesk() {
  let loaded = false;
  let configured = false;
  try {
    const status = await fetch("/api/desk-status");
    if (status.ok) {
      const body = (await status.json()) as { configured?: boolean };
      configured = body.configured === true;
    }
    loaded = (await restoreSuppliers()) || loaded;
    loaded = (await restoreCorporate()) || loaded;
    loaded = (await restoreIngredientDeskIfEmpty()) || loaded;
  } catch {
    configured = false;
  }
  if (loaded) noteDatabaseSave(true);
  else if (configured) noteDatabaseReady();
  else noteDatabaseMissing();
}
