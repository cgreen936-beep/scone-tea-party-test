import { planOvenRuns, type BakeSettings, type EditableRecipe } from "@/lib/costing";
import { assessDeliveryDays } from "@/lib/delivery-time";
import { planDeliveryDays, type RouteOrder } from "@/lib/delivery-route";
import type { UnifiedOrder } from "@/lib/mock-data";

export const SOLO_SHIFT_MINUTES = 480;
export const EXTRA_STAFF_HOURLY = 15;
export const KITCHEN_START_MINUTES = 7 * 60 + 30;
const TRAY_HANDLING_MINUTES = 2;

export interface StaffWindow {
  where: string;
  date: string;
  start: string;
  end: string;
  nextDay: boolean;
  minutes: number;
  cost: number;
}

export interface DayWorkload {
  date: string;
  prepMinutes: number;
  bakeMinutes: number;
  trayMinutes: number;
  productionMinutes: number;
  driveMinutes: number;
  dropMinutes: number;
  deliveryMinutes: number;
  totalMinutes: number;
  soloMinutes: number;
  shortfallMinutes: number;
  overlapMinutes: number;
  staffMinutes: number;
  extraStaffCost: number;
  chargedMiles: number;
  mileageCost: number;
  deliveryLabourCost: number;
  stretchesSolo: boolean;
  deliveryNote: string;
  windows: StaffWindow[];
}

function money(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function clock(total: number): string {
  const minutes = ((Math.round(total) % 1440) + 1440) % 1440;
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function windowBounds(value: string): { start: number; end: number } | null {
  const matches = [...value.matchAll(/(\d{1,2}):(\d{2})/g)];
  if (matches.length === 0) return null;
  const start = Number(matches[0][1]) * 60 + Number(matches[0][2]);
  if (!Number.isFinite(start)) return null;
  const end = matches[1] ? Number(matches[1][1]) * 60 + Number(matches[1][2]) : start + 15;
  return { start, end: Number.isFinite(end) && end >= start ? end : start + 15 };
}

function recipeFor(recipes: EditableRecipe[], line: { catalogItemId?: string; name: string }): EditableRecipe | undefined {
  return (
    (line.catalogItemId ? recipes.find((entry) => entry.itemId === line.catalogItemId) : undefined) ??
    recipes.find((entry) => entry.itemName.trim().toLowerCase() === line.name.trim().toLowerCase())
  );
}

function prepMinutes(orders: UnifiedOrder[], recipes: EditableRecipe[]): number {
  let minutes = 0;
  for (const order of orders) {
    for (const line of order.lineItems) {
      const recipe = recipeFor(recipes, line);
      if (!recipe) continue;
      const quantity = Number.isFinite(line.quantity) ? line.quantity : 0;
      const covers = Math.max(1, Math.round(recipe.coversUnits ?? 1) || 1);
      minutes += ((recipe.prepMinutes ?? 0) / covers) * quantity;
    }
  }
  return Math.max(0, Math.round(minutes));
}

function routeOrder(order: UnifiedOrder): RouteOrder {
  return {
    id: order.id,
    contactName: "Drop",
    deliveryAddress: order.deliveryAddress,
    deliveryDate: order.deliveryDate,
    deliveryWindow: order.deliveryWindow,
    fulfillment: order.fulfillment,
  };
}

function staffWindow(where: string, date: string, startMinute: number, minutes: number): StaffWindow {
  const length = Math.max(0, Math.round(minutes));
  const endMinute = startMinute + length;
  return {
    where,
    date,
    start: clock(startMinute),
    end: clock(endMinute),
    nextDay: endMinute >= 24 * 60,
    minutes: length,
    cost: money((length / 60) * EXTRA_STAFF_HOURLY),
  };
}

export function planDayWorkloads(input: {
  orders: UnifiedOrder[];
  recipes: EditableRecipe[];
  bakeSettings: BakeSettings;
  soloMinutes?: number;
  mileageRate?: number;
  mileOverrides?: Record<string, number>;
}): DayWorkload[] {
  const soloMinutes = input.soloMinutes && input.soloMinutes > 0 ? Math.round(input.soloMinutes) : SOLO_SHIFT_MINUTES;
  const byDate = new Map<string, UnifiedOrder[]>();
  for (const order of input.orders) {
    if (order.orderStatus === "CANCELED" || !/^\d{4}-\d{2}-\d{2}$/.test(order.deliveryDate)) continue;
    const list = byDate.get(order.deliveryDate) ?? [];
    list.push(order);
    byDate.set(order.deliveryDate, list);
  }
  return [...byDate.keys()].sort().map((date) => {
    const orders = byDate.get(date) ?? [];
    const lines = orders.flatMap((order) => order.lineItems);
    const prep = prepMinutes(orders, input.recipes);
    const oven = planOvenRuns(lines, input.recipes, input.bakeSettings);
    const bake = oven.runs.reduce((max, run) => Math.max(max, run.endMinute), 0);
    const tray = oven.trays * TRAY_HANDLING_MINUTES;
    const production = prep + bake + tray;
    const route = planDeliveryDays(orders.map(routeOrder))[0];
    const timing = assessDeliveryDays({
      orders,
      mileageRate: input.mileageRate,
      mileOverrides: input.mileOverrides,
      soloMinutes,
      productionMinutes: { [date]: production },
    })[0];
    const delivery = timing?.totalMinutes ?? 0;
    const total = production + delivery;
    const bounds = orders
      .filter((order) => order.fulfillment !== "COLLECTION")
      .map((order) => windowBounds(order.deliveryWindow))
      .filter((bound): bound is { start: number; end: number } => Boolean(bound));
    const earliest = bounds.length > 0 ? Math.min(...bounds.map((bound) => bound.start)) : null;
    const latest = bounds.length > 0 ? Math.max(...bounds.map((bound) => bound.end)) : null;
    const productionEnd = KITCHEN_START_MINUTES + production;
    const overlap = earliest === null ? 0 : Math.max(0, productionEnd - earliest);
    const shortfall = Math.max(0, production - soloMinutes);
    const staffMinutes = Math.max(shortfall, overlap);
    const tight = (route?.tightSlots.length ?? 0) >= 3;
    const windows: StaffWindow[] = [];
    let remaining = staffMinutes;
    if (remaining > 0 && earliest !== null && (overlap > 0 || tight)) {
      const clusterStart = Math.max(0, (tight && route ? Math.min(...route.tightSlots.map((stop) => stop.minutes)) : earliest) - 15);
      const clusterEnd = (tight && route ? Math.max(...route.tightSlots.map((stop) => windowBounds(stop.window)?.end ?? stop.minutes + 15)) : latest ?? earliest + 30) + 15;
      const span = Math.max(30, Math.min(90, clusterEnd - clusterStart));
      const take = Math.min(remaining, span);
      windows.push(staffWindow(tight ? "Stoke-on-Trent multi-drop" : "Delivery run from Silverdale", date, clusterStart, take));
      remaining -= take;
    }
    if (remaining > 0) {
      windows.unshift(staffWindow("Kitchen prep and baking at Silverdale", date, KITCHEN_START_MINUTES, remaining));
    }
    return {
      date,
      prepMinutes: prep,
      bakeMinutes: bake,
      trayMinutes: tray,
      productionMinutes: production,
      driveMinutes: timing?.driveMinutes ?? 0,
      dropMinutes: timing ? timing.loadingMinutes + timing.handoverMinutes + timing.trafficMinutes + timing.spacingMinutes : 0,
      deliveryMinutes: delivery,
      totalMinutes: total,
      soloMinutes,
      shortfallMinutes: shortfall,
      overlapMinutes: overlap,
      staffMinutes,
      extraStaffCost: money((staffMinutes / 60) * EXTRA_STAFF_HOURLY),
      chargedMiles: timing?.miles ?? 0,
      mileageCost: timing?.mileageCost ?? 0,
      deliveryLabourCost: timing?.labourCost ?? 0,
      stretchesSolo: timing?.stretchesSolo ?? false,
      deliveryNote: timing?.note ?? "",
      windows,
    };
  });
}

export function extraStaffCostForDates(workloads: DayWorkload[], dates: Set<string>): number {
  return money(workloads.filter((day) => dates.has(day.date) && day.staffMinutes > 0).reduce((sum, day) => sum + day.extraStaffCost, 0));
}
