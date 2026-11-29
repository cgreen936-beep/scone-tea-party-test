"use client";

import { corporateSubmissionsClient, replaceCorporateSubmissions } from "@/lib/corporate-submissions";
import { noteDatabaseError, noteDatabaseMissing, noteDatabaseReady, noteDatabaseSave, noteDatabaseUnreachable, noteLocalSave, setDeskSaveStatus } from "@/lib/desk-save-status";
import { ingredientDeskPayload, restoreIngredientDeskIfEmpty } from "@/lib/ingredient-desk-sync";
import { orderMarksClient, replaceOrderMarks } from "@/lib/corporate-order-marks";
import { currentSupplierItems, replaceSupplierItems } from "@/lib/supplier-store";

function remember(where: string | undefined, configured: boolean | undefined, error?: string) {
  if (where === "database" && !error) noteDatabaseSave();
  else if (error) noteDatabaseError(error);
  else if (configured) noteDatabaseUnreachable();
  else noteLocalSave();
}

async function responseBody(response: Response): Promise<{ where?: string; configured?: boolean; error?: string; saved?: number; marks?: number; submissions?: number; stock?: number; prices?: number; profiles?: number; extras?: number; confirmed?: number; recipes?: number }> {
  try {
    return await response.json() as { where?: string; configured?: boolean; error?: string; saved?: number; marks?: number; submissions?: number; stock?: number; prices?: number; profiles?: number; extras?: number; confirmed?: number; recipes?: number };
  } catch {
    return {};
  }
}

export async function syncSuppliers(): Promise<string> {
  try {
    const response = await fetch("/api/suppliers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: currentSupplierItems() }),
    });
    const body = await responseBody(response);
    if (!response.ok) {
      remember(body.where, body.configured, body.error || `The server returned HTTP ${response.status}.`);
      return "local";
    }
    remember(body.where, body.configured, body.error);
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
    const body = await responseBody(response);
    if (!response.ok) {
      remember(body.where, body.configured, body.error || `The server returned HTTP ${response.status}.`);
      return "local";
    }
    remember(body.where, body.configured, body.error);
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

function counted(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

async function pushOne(url: string, body: unknown): Promise<{ where: string; configured: boolean; error: string; saved: number; marks: number; submissions: number; status: number; stock: number; prices: number; profiles: number; extras: number; confirmed: number; recipes: number }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await responseBody(response);
  return {
    where: payload.where ?? "local",
    configured: payload.configured === true,
    error: typeof payload.error === "string" ? payload.error.trim() : "",
    saved: typeof payload.saved === "number" ? payload.saved : 0,
    marks: typeof payload.marks === "number" ? payload.marks : 0,
    submissions: typeof payload.submissions === "number" ? payload.submissions : 0,
    stock: typeof payload.stock === "number" ? payload.stock : 0,
    prices: typeof payload.prices === "number" ? payload.prices : 0,
    profiles: typeof payload.profiles === "number" ? payload.profiles : 0,
    extras: typeof payload.extras === "number" ? payload.extras : 0,
    confirmed: typeof payload.confirmed === "number" ? payload.confirmed : 0,
    recipes: typeof payload.recipes === "number" ? payload.recipes : 0,
    status: response.status,
  };
}

function ingredientLabel(result: { stock: number; prices: number; profiles: number; extras: number; confirmed: number; recipes: number; saved: number }): string {
  const parts = [
    result.stock > 0 ? counted(result.stock, "stock level", "stock levels") : "",
    result.profiles > 0 ? counted(result.profiles, "ingredient", "ingredients") : "",
    result.extras > 0 ? counted(result.extras, "added ingredient", "added ingredients") : "",
    result.prices > 0 ? counted(result.prices, "price", "prices") : "",
    result.confirmed > 0 ? counted(result.confirmed, "confirmation", "confirmations") : "",
    result.recipes > 0 ? counted(result.recipes, "menu item", "menu items") : "",
  ].filter(Boolean);
  return parts.join(", ") || counted(result.saved, "ingredient line", "ingredient lines");
}

/** Sends the browser copies that already have records. An empty list is left untouched so it cannot wipe the database. */
export async function pushLocalDeskToSupabase() {
  const suppliers = currentSupplierItems();
  const ingredients = ingredientDeskPayload();
  const marks = orderMarksClient();
  const submissions = corporateSubmissionsClient();
  const markCount = Object.keys(marks).length;
  setBusyMessage();
  try {
    const status = await fetch("/api/desk-status");
    const statusBody = status.ok ? await status.json() as { configured?: boolean; writer?: string } : { configured: false, writer: "missing" };
    if (statusBody.writer === "publishable") {
      noteDatabaseError("The server is holding a publishable key, so nothing was written. Nothing was pushed.");
      return;
    }
    if (statusBody.configured !== true) {
      noteDatabaseError("The database is not configured. Nothing was pushed.");
      return;
    }
    const parts: string[] = [];
    const errors: string[] = [];
    let total = 0;
    const take = (label: string, result: { where: string; configured: boolean; error: string; saved: number; status: number }) => {
      if (!result.configured) {
        errors.push("The database is not configured. Nothing was pushed.");
        return false;
      }
      if (result.saved > 0 && result.where === "database") {
        total += result.saved;
        parts.push(label);
      }
      if (result.status >= 400 || result.where !== "database" || result.error || result.saved < 1) {
        errors.push(result.error || `The server returned HTTP ${result.status}. ${label} were not stored.`);
      }
      return true;
    };
    if (suppliers.length > 0) {
      const result = await pushOne("/api/suppliers", { items: suppliers });
      if (!take(counted(result.saved, "supplier", "suppliers"), result)) {
        noteDatabaseError("The database is not configured. Nothing was pushed.");
        return;
      }
    }
    const ingredientResult = await pushOne("/api/ingredient-desk", ingredients);
    if (!take(ingredientLabel(ingredientResult), ingredientResult)) {
      noteDatabaseError("The database is not configured. Nothing was pushed.");
      return;
    }
    if (markCount > 0 || submissions.length > 0) {
      const result = await pushOne("/api/corporate-desk", { marks, submissions, replaceEmpty: false });
      if (!result.configured) {
        noteDatabaseError(total > 0 ? `Pushed ${counted(total, "record", "records")}: ${parts.join(", ")}. The database is not configured for the remaining records.` : "The database is not configured. Nothing was pushed.");
        return;
      }
      if (result.marks > 0) {
        total += result.marks;
        parts.push(counted(result.marks, "order mark", "order marks"));
      }
      if (result.submissions > 0) {
        total += result.submissions;
        parts.push(counted(result.submissions, "submission", "submissions"));
      }
      if (result.status >= 400 || result.where !== "database" || result.error) {
        errors.push(result.error || `The server returned HTTP ${result.status}. Corporate records were not stored.`);
      } else if (result.marks < 1 && result.submissions < 1) {
        errors.push("No corporate records were stored.");
      }
    }
    if (errors.length > 0) {
      const head = total > 0 ? `Pushed ${counted(total, "record", "records")}: ${parts.join(", ")}. ` : "Nothing was stored in Supabase. ";
      noteDatabaseError(`${head}${errors[0]}`);
      return;
    }
    setDeskSaveStatus(`Pushed ${counted(total, "record", "records")} to Supabase: ${parts.join(", ")}.`, "database");
  } catch {
    noteDatabaseError("The server could not be reached. Nothing was pushed.");
  }
}

function setBusyMessage() {
  noteDatabaseError("Pushing items, ingredients, stock, and desk records.");
}
