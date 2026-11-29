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

async function replaceRows(table: string, column: string, rows: unknown[], ids: string[]): Promise<boolean> {
  if (rows.length > 0) {
    const saved = await rest(`${table}?on_conflict=${column}`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(rows),
    });
    if (!saved?.ok) return false;
  }
  const keep = quotedIds(ids);
  const filter = keep ? `${column}=not.in.(${keep})` : `${column}=not.is.null`;
  const removed = await rest(`${table}?${filter}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
  return removed?.ok ?? false;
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

export async function saveSuppliersToDatabase(items: SupplierRow[]): Promise<boolean> {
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
  const response = await rest("ingredient_desk?id=eq.desk&select=stock,catalogue_costs,ingredient_profiles,extra_ingredients,confirmed_ingredients");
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
  });
}

export async function saveIngredientDeskToDatabase(state: IngredientDeskState): Promise<boolean> {
  const response = await rest("ingredient_desk?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      id: "desk",
      stock: state.stock,
      catalogue_costs: state.catalogueCosts,
      ingredient_profiles: state.ingredientProfiles,
      extra_ingredients: state.extraIngredients,
      confirmed_ingredients: state.confirmedIngredients,
      updated_at: new Date().toISOString(),
    }),
  });
  return response?.ok ?? false;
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

export async function saveCorporateDeskToDatabase(marks: Record<string, unknown>, submissions: unknown[]): Promise<boolean> {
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
  const marksSaved = await replaceRows("corporate_order_marks", "order_id", markRows, markRows.map((row) => row.order_id));
  const submissionsSaved = await replaceRows("corporate_submissions", "order_id", submissionRows, submissionRows.map((row) => row.order_id));
  return marksSaved && submissionsSaved;
}
