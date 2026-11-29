import { ingredientDeskHasEdits, parseIngredientDeskState, type IngredientDeskState } from "@/lib/ingredient-desk-state";
import { readSupabaseServerConfig } from "@/lib/supabase/server";

interface SupplierRow {
  id: string;
  supplier: string;
  name: string;
  packLabel: string;
  cost: number;
  orderUrl: string;
}

const SAFE_ID = /^[A-Za-z0-9:._-]{1,80}$/;

function text(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function safeId(value: string): boolean {
  return SAFE_ID.test(value);
}

export function parseSupplierRows(value: unknown): SupplierRow[] | null {
  if (!Array.isArray(value)) return null;
  const items: SupplierRow[] = [];
  for (const entry of value.slice(0, 40)) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Partial<SupplierRow>;
    const id = text(row.id, 60);
    const supplier = text(row.supplier, 80);
    const name = text(row.name, 80);
    const cost = Number(row.cost);
    if (!safeId(id) || !supplier || !name || !Number.isFinite(cost)) continue;
    items.push({
      id,
      supplier,
      name,
      packLabel: text(row.packLabel, 80) || name,
      cost: Math.round(Math.max(0, cost) * 100) / 100,
      orderUrl: text(row.orderUrl, 240),
    });
  }
  return items;
}

export interface DatabaseWrite {
  ok: boolean;
  saved: number;
  error: string;
}

function publicDatabaseError(response: Response | null): Promise<string> {
  if (!response) return Promise.resolve("The database could not be reached.");
  return response.text().then((raw) => {
    let detail = "";
    try {
      const parsed = JSON.parse(raw) as { code?: unknown; message?: unknown };
      const code = typeof parsed.code === "string" ? parsed.code : "";
      const message = typeof parsed.message === "string" ? parsed.message : "";
      detail = `${code} ${message}`.trim();
    } catch {
      detail = raw;
    }
    detail = detail.replace(/[\u2014\u2013]/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
    const refused = response.status === 403 ? " The server key reached the table, but the database role is not allowed to write it." : "";
    if (!detail || /bearer|apikey|service_role|secret|eyJ/i.test(detail)) return `The database returned HTTP ${response.status}.${refused}`;
    return `The database returned HTTP ${response.status}. ${detail}${refused}`;
  }).catch(() => `The database returned HTTP ${response.status}.`);
}

async function rest(path: string, init: RequestInit = {}): Promise<Response | null> {
  const config = readSupabaseServerConfig();
  if (!config) return null;
  try {
    return await fetch(`${config.url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: config.secret,
        Authorization: `Bearer ${config.secret}`,
        "Content-Type": "application/json",
        ...init.headers,
      },
      cache: "no-store",
    });
  } catch {
    return null;
  }
}

function quotedIds(ids: string[]): string {
  return ids.filter(safeId).map((id) => `"${id}"`).join(",");
}

async function replaceRows(table: string, column: string, rows: unknown[], ids: string[]): Promise<DatabaseWrite> {
  if (rows.length > 0) {
    const saved = await rest(`${table}?on_conflict=${column}`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(rows),
    });
    if (!saved?.ok) return { ok: false, saved: 0, error: await publicDatabaseError(saved) };
  }
  const keep = quotedIds(ids);
  const filter = keep ? `${column}=not.in.(${keep})` : `${column}=not.is.null`;
  const removed = await rest(`${table}?${filter}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
  if (!removed?.ok) return { ok: false, saved: 0, error: await publicDatabaseError(removed) };
  return { ok: true, saved: rows.length, error: "" };
}

export async function readSuppliersFromDatabase(): Promise<SupplierRow[] | null> {
  const response = await rest("suppliers?select=id,supplier,name,pack_label,cost,order_url&order=updated_at.desc");
  if (!response?.ok) return null;
  const rows = (await response.json()) as unknown;
  if (!Array.isArray(rows)) return null;
  return parseSupplierRows(rows.map((row) => {
    const record = row as Record<string, unknown>;
    return {
      id: record.id,
      supplier: record.supplier,
      name: record.name,
      packLabel: record.pack_label,
      cost: typeof record.cost === "string" ? Number(record.cost) : record.cost,
      orderUrl: record.order_url,
    };
  })) ?? [];
}

export async function saveSuppliersToDatabase(items: SupplierRow[]): Promise<DatabaseWrite> {
  const rows = items.filter((item) => safeId(item.id)).map((item) => ({
    id: item.id,
    supplier: item.supplier,
    name: item.name,
    pack_label: item.packLabel,
    cost: item.cost,
    order_url: item.orderUrl,
    updated_at: new Date().toISOString(),
  }));
  return replaceRows("suppliers", "id", rows, rows.map((row) => row.id));
}

export async function readIngredientDeskFromDatabase(): Promise<IngredientDeskState | null> {
  const withRecipes = await rest("ingredient_desk?id=eq.desk&select=stock,catalogue_costs,ingredient_profiles,extra_ingredients,confirmed_ingredients,recipes");
  const response = withRecipes?.ok
    ? withRecipes
    : await rest("ingredient_desk?id=eq.desk&select=stock,catalogue_costs,ingredient_profiles,extra_ingredients,confirmed_ingredients");
  if (!response?.ok) return null;
  const rows = (await response.json()) as unknown;
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const row = rows[0] as Record<string, unknown>;
  return parseIngredientDeskState({
    stock: row.stock,
    catalogueCosts: row.catalogue_costs,
    ingredientProfiles: row.ingredient_profiles,
    extraIngredients: row.extra_ingredients,
    confirmedIngredients: row.confirmed_ingredients,
    recipes: row.recipes,
  });
}

export function ingredientRecordCount(state: IngredientDeskState): number {
  return Object.keys(state.stock).length
    + Object.keys(state.catalogueCosts).length
    + Object.keys(state.ingredientProfiles).length
    + state.extraIngredients.length
    + Object.keys(state.confirmedIngredients).length
    + state.recipes.length;
}

function deskRow(state: IngredientDeskState, includeRecipes: boolean): Record<string, unknown> {
  const row: Record<string, unknown> = {
    id: "desk",
    stock: state.stock,
    catalogue_costs: state.catalogueCosts,
    ingredient_profiles: state.ingredientProfiles,
    extra_ingredients: state.extraIngredients,
    confirmed_ingredients: state.confirmedIngredients,
    updated_at: new Date().toISOString(),
  };
  if (includeRecipes) row.recipes = state.recipes;
  return row;
}

async function writeIngredientRow(state: IngredientDeskState, includeRecipes: boolean): Promise<DatabaseWrite & { recipesStored: boolean }> {
  const response = await rest("ingredient_desk?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(deskRow(state, includeRecipes)),
  });
  if (!response?.ok) return { ok: false, saved: 0, error: await publicDatabaseError(response), recipesStored: false };
  return { ok: true, saved: ingredientRecordCount(includeRecipes ? state : { ...state, recipes: [] }), error: "", recipesStored: includeRecipes };
}

export async function saveIngredientDeskToDatabase(state: IngredientDeskState): Promise<DatabaseWrite> {
  const includeRecipes = state.recipes.length > 0;
  const first = await writeIngredientRow(state, includeRecipes);
  if (first.ok) return first;
  const missingColumn = includeRecipes && /recipes/i.test(first.error) && /column|schema/i.test(first.error);
  if (!missingColumn) return first;
  const second = await writeIngredientRow(state, false);
  if (!second.ok) return second;
  return {
    ok: false,
    saved: second.saved,
    error: "Menu items were not stored. The ingredient table has no recipes column.",
  };
}

export function ingredientDatabaseHasEdits(state: IngredientDeskState | null): boolean {
  return Boolean(state && ingredientDeskHasEdits(state));
}

interface MarkRow {
  order_id: string;
  payment: string | null;
  invoice: string | null;
  invoice_id: string | null;
  reissue_count: number | null;
  due_date: string | null;
  issue_date: string | null;
  paid_date: string | null;
  wix_note: string | null;
}

function markFromRow(row: MarkRow): Record<string, unknown> | null {
  if (!safeId(row.order_id)) return null;
  return {
    payment: row.payment,
    invoice: row.invoice,
    invoiceId: row.invoice_id,
    reissueCount: row.reissue_count,
    dueDate: row.due_date,
    issueDate: row.issue_date,
    paidDate: row.paid_date,
    wixNote: row.wix_note,
  };
}

export async function readCorporateDeskFromDatabase(): Promise<{ marks: Record<string, unknown>; submissions: unknown[] } | null> {
  const [markResponse, submissionResponse] = await Promise.all([
    rest("corporate_order_marks?select=order_id,payment,invoice,invoice_id,reissue_count,due_date,issue_date,paid_date,wix_note"),
    rest("corporate_submissions?select=order_id,payload"),
  ]);
  if (!markResponse?.ok || !submissionResponse?.ok) return null;
  const markRows = (await markResponse.json()) as MarkRow[];
  const submissionRows = (await submissionResponse.json()) as Array<{ order_id?: string; payload?: unknown }>;
  if (!Array.isArray(markRows) || !Array.isArray(submissionRows)) return null;
  const marks: Record<string, unknown> = {};
  for (const row of markRows) {
    const mark = markFromRow(row);
    if (mark) marks[row.order_id] = mark;
  }
  const submissions = submissionRows.flatMap((row) => (row.payload ? [row.payload] : []));
  return { marks, submissions };
}

export async function saveCorporateDeskToDatabase(marks: Record<string, unknown>, submissions: unknown[], replaceEmpty = true): Promise<DatabaseWrite & { marks: number; submissions: number }> {
  const markRows = Object.entries(marks).slice(0, 200).flatMap(([orderId, value]) => {
    if (!safeId(orderId) || !value || typeof value !== "object" || Array.isArray(value)) return [];
    const row = value as Record<string, unknown>;
    return [{
      order_id: orderId,
      payment: text(row.payment, 12) || null,
      invoice: text(row.invoice, 20) || null,
      invoice_id: text(row.invoiceId, 40) || null,
      reissue_count: typeof row.reissueCount === "number" && Number.isFinite(row.reissueCount) ? Math.max(0, Math.round(row.reissueCount)) : null,
      due_date: text(row.dueDate, 10) || null,
      issue_date: text(row.issueDate, 10) || null,
      paid_date: text(row.paidDate, 10) || null,
      wix_note: text(row.wixNote, 240) || null,
      updated_at: new Date().toISOString(),
    }];
  });
  const submissionRows = submissions.slice(0, 40).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const order = (entry as { order?: { id?: unknown } }).order;
    const orderId = text(order?.id, 80);
    if (!safeId(orderId)) return [];
    return [{ order_id: orderId, payload: entry, updated_at: new Date().toISOString() }];
  });
  const marksSaved = markRows.length > 0 || replaceEmpty
    ? await replaceRows("corporate_order_marks", "order_id", markRows, markRows.map((row) => row.order_id))
    : { ok: true, saved: 0, error: "" };
  const submissionsSaved = submissionRows.length > 0 || replaceEmpty
    ? await replaceRows("corporate_submissions", "order_id", submissionRows, submissionRows.map((row) => row.order_id))
    : { ok: true, saved: 0, error: "" };
  const error = [marksSaved.error, submissionsSaved.error].filter(Boolean).join(" ");
  return {
    ok: marksSaved.ok && submissionsSaved.ok,
    saved: marksSaved.saved + submissionsSaved.saved,
    marks: marksSaved.saved,
    submissions: submissionsSaved.saved,
    error,
  };
}

export async function readSuggestedMenusFromDatabase(): Promise<{ ok: boolean; menus: unknown; error: string }> {
  const response = await rest("suggested_menus?id=eq.library&select=payload");
  if (!response?.ok) return { ok: false, menus: [], error: await publicDatabaseError(response) };
  const rows = (await response.json()) as unknown;
  if (!Array.isArray(rows) || rows.length === 0) return { ok: true, menus: [], error: "" };
  const row = rows[0] as { payload?: unknown };
  return { ok: true, menus: row.payload ?? [], error: "" };
}

export async function saveSuggestedMenusToDatabase(menus: unknown[]): Promise<DatabaseWrite> {
  const response = await rest("suggested_menus?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ id: "library", payload: menus, updated_at: new Date().toISOString() }),
  });
  if (!response?.ok) return { ok: false, saved: 0, error: await publicDatabaseError(response) };
  return { ok: true, saved: menus.length, error: "" };
}
