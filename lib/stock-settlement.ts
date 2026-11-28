"use client";

import { stockDrawForOrder, type CatalogueItem, type EditableRecipe } from "@/lib/costing";
import { updateDeskEdits, type DeskEdits } from "@/lib/desk-persistence";
import { londonClock } from "@/lib/uk-date";

/** 19:00 London time, in minutes from midnight. */
export const STOCK_SETTLE_MINUTES = 19 * 60;

export interface SettleOrder {
  id: string;
  deliveryDate: string;
  orderStatus?: string;
  lineItems: Array<{ catalogItemId?: string; name: string; quantity: number }>;
}

export interface SettlementResult {
  changed: boolean;
  dates: string[];
  deducted: number;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function dateIsDue(date: string, today: string, minutes: number, manualToday: boolean): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{4}-\d{2}-\d{2}$/.test(today)) return false;
  if (date < today) return true;
  if (date > today) return false;
  return manualToday || minutes >= STOCK_SETTLE_MINUTES;
}

/**
 * Deduct boxes, pots, and ingredients for active orders on dates whose 19:00 has passed.
 * A manual call also settles today before 19:00. Completed orders and settled orders are skipped.
 */
export function planStockSettlement(input: {
  orders: SettleOrder[];
  recipes: EditableRecipe[];
  catalogue: CatalogueItem[];
  edits: DeskEdits;
  todayIso: string;
  minutes: number;
  manualToday: boolean;
}): { edits: DeskEdits; dates: string[]; deducted: number } {
  const due = new Set<string>();
  for (const order of input.orders) {
    if (dateIsDue(order.deliveryDate, input.todayIso, input.minutes, input.manualToday)) due.add(order.deliveryDate);
  }
  const dates = [...due].filter((date) => !input.edits.settledDate[date]).sort();
  if (dates.length === 0) return { edits: input.edits, dates: [], deducted: 0 };

  const stock = { ...input.edits.stock };
  const stockSettled = { ...input.edits.stockSettled };
  const settledDate = { ...input.edits.settledDate };
  let deducted = 0;
  for (const date of dates) {
    const dayOrders = input.orders.filter((order) => order.deliveryDate === date && order.orderStatus !== "CANCELED");
    for (const order of dayOrders) {
      if (!order.id) continue;
      if (stockSettled[order.id] || input.edits.completed[order.id]) {
        stockSettled[order.id] = true;
        continue;
      }
      const draw = stockDrawForOrder(order, input.recipes, input.catalogue);
      for (const [key, amount] of Object.entries(draw)) {
        stock[key] = round3((stock[key] ?? 0) - amount);
      }
      stockSettled[order.id] = true;
      deducted += 1;
    }
    settledDate[date] = true;
  }
  return {
    edits: { ...input.edits, stock, stockSettled, settledDate },
    dates,
    deducted,
  };
}

export function settleUsedStock(input: {
  orders: SettleOrder[];
  recipes: EditableRecipe[];
  catalogue: CatalogueItem[];
  now: Date;
  manualToday?: boolean;
}): SettlementResult {
  const clock = londonClock(input.now);
  let dates: string[] = [];
  let deducted = 0;
  let changed = false;
  updateDeskEdits((edits) => {
    const planned = planStockSettlement({
      orders: input.orders,
      recipes: input.recipes,
      catalogue: input.catalogue,
      edits: edits,
      todayIso: clock.iso,
      minutes: clock.minutes,
      manualToday: Boolean(input.manualToday),
    });
    dates = planned.dates;
    deducted = planned.deducted;
    changed = planned.edits !== edits;
    return planned.edits;
  });
  return { changed, dates, deducted };
}
