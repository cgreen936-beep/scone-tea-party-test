import { fuelCostForMiles, planDeliveryDays, type RouteOrder } from "@/lib/delivery-route";
import type { UnifiedOrder } from "@/lib/mock-data";

export const DEFAULT_MILEAGE_RATE = 0.35;
export const DELIVERY_LABOUR_HOURLY = 15;
const ROAD_MPH = 22;
const LOAD_MINUTES = 12;
const DROP_MINUTES = 10;
const COLLECTION_MINUTES = 5;
const TRAFFIC_SHARE = 0.15;
const SLOT_GAP_MINUTES = 20;

export interface DeliveryAssessment {
  date: string;
  routeMiles: number;
  miles: number;
  milesOverridden: boolean;
  drops: number;
  collections: number;
  tightDrops: number;
  tightSpanMinutes: number;
  areas: string[];
  loadingMinutes: number;
  driveMinutes: number;
  trafficMinutes: number;
  handoverMinutes: number;
  spacingMinutes: number;
  totalMinutes: number;
  mileageCost: number;
  labourCost: number;
  stretchesSolo: boolean;
  note: string;
}

export interface DeliveryTimeCounts {
  date: string;
  routeMiles: number;
  miles: number;
  drops: number;
  collections: number;
  tightDrops: number;
  tightSpanMinutes: number;
  areas: string[];
  productionMinutes?: number;
  mileageRate?: number;
  soloMinutes?: number;
}

function money(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function hoursLabel(minutes: number): string {
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours.toFixed(1)} ${hours === 1 ? "hour" : "hours"}`;
}

function areaName(address: string): string {
  const parts = address.split(",").map((part) => part.trim()).filter(Boolean);
  const stoke = parts.findIndex((part) => part.toLowerCase() === "stoke-on-trent");
  if (stoke > 0 && parts[stoke - 1] && !/\d/.test(parts[stoke - 1])) return parts[stoke - 1];
  const named = parts.filter((part) => part.length > 1 && !/\d/.test(part));
  return named[named.length - 1] || "local drop";
}

export function deliveryTimeFromCounts(input: DeliveryTimeCounts): DeliveryAssessment {
  const rate = input.mileageRate && input.mileageRate > 0 ? input.mileageRate : DEFAULT_MILEAGE_RATE;
  const solo = input.soloMinutes && input.soloMinutes > 0 ? Math.round(input.soloMinutes) : 480;
  const miles = Math.max(0, Math.round((Number.isFinite(input.miles) ? input.miles : 0) * 10) / 10);
  const routeMiles = Math.max(0, Math.round((Number.isFinite(input.routeMiles) ? input.routeMiles : miles) * 10) / 10);
  const drops = Math.max(0, Math.round(input.drops) || 0);
  const collections = Math.max(0, Math.round(input.collections) || 0);
  const moving = drops + collections > 0;
  const loadingMinutes = moving ? LOAD_MINUTES : 0;
  const driveMinutes = miles > 0 ? Math.max(0, Math.round((miles / ROAD_MPH) * 60)) : 0;
  const trafficMinutes = driveMinutes > 0 ? Math.max(1, Math.round(driveMinutes * TRAFFIC_SHARE)) : 0;
  const handoverMinutes = drops * DROP_MINUTES + collections * COLLECTION_MINUTES;
  const tightDrops = Math.max(0, Math.round(input.tightDrops) || 0);
  const tightSpan = Math.max(0, Math.round(input.tightSpanMinutes) || 0);
  const spacingMinutes = tightDrops >= 3 ? Math.max(0, (tightDrops - 1) * SLOT_GAP_MINUTES - tightSpan) : 0;
  const totalMinutes = loadingMinutes + driveMinutes + trafficMinutes + handoverMinutes + spacingMinutes;
  const production = Math.max(0, Math.round(input.productionMinutes ?? 0) || 0);
  const stretchesSolo = totalMinutes > solo || (production > 0 && production + totalMinutes > solo);
  const areas = [...new Set(input.areas.map((area) => area.trim()).filter(Boolean))].slice(0, 6);
  const where = tightDrops >= 3 ? "Stoke-on-Trent" : areas[0] || "the booked round";
  const spacing =
    spacingMinutes > 0 ? ` ${spacingMinutes} minutes extra so the ${where} drops can sit about 20 minutes apart.` : "";
  const note = `${hoursLabel(totalMinutes)} (${totalMinutes} minutes) from Silverdale: ${loadingMinutes} minutes loading, ${driveMinutes} minutes driving, ${trafficMinutes} minutes traffic, ${handoverMinutes} minutes parking and handover.${spacing} Mileage £${money(miles * rate).toFixed(2)} at £${rate.toFixed(2)} a mile. Delivery labour £${money((totalMinutes / 60) * DELIVERY_LABOUR_HOURLY).toFixed(2)} at £15.00 an hour.`;
  return {
    date: input.date,
    routeMiles,
    miles,
    milesOverridden: Math.abs(miles - routeMiles) >= 0.05,
    drops,
    collections,
    tightDrops,
    tightSpanMinutes: tightSpan,
    areas,
    loadingMinutes,
    driveMinutes,
    trafficMinutes,
    handoverMinutes,
    spacingMinutes,
    totalMinutes,
    mileageCost: fuelCostForMiles(miles, rate),
    labourCost: money((totalMinutes / 60) * DELIVERY_LABOUR_HOURLY),
    stretchesSolo,
    note,
  };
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

export function assessDeliveryDays(input: {
  orders: UnifiedOrder[];
  mileageRate?: number;
  mileOverrides?: Record<string, number>;
  soloMinutes?: number;
  productionMinutes?: Record<string, number>;
}): DeliveryAssessment[] {
  const active = input.orders.filter((order) => order.orderStatus !== "CANCELED" && /^\d{4}-\d{2}-\d{2}$/.test(order.deliveryDate));
  const plans = planDeliveryDays(active.map(routeOrder));
  const byDate = new Map<string, UnifiedOrder[]>();
  for (const order of active) {
    const list = byDate.get(order.deliveryDate) ?? [];
    list.push(order);
    byDate.set(order.deliveryDate, list);
  }
  return plans.map((plan) => {
    const orders = byDate.get(plan.date) ?? [];
    const override = input.mileOverrides?.[plan.date];
    const miles = override !== undefined && Number.isFinite(override) && override >= 0 ? Math.round(override * 10) / 10 : plan.bookedMiles;
    const tight = plan.tightSlots;
    const span = tight.length >= 2 ? tight[tight.length - 1].minutes - tight[0].minutes : 0;
    const areas = [
      ...new Set(
        orders
          .filter((order) => order.fulfillment !== "COLLECTION")
          .map((order) => areaName(order.deliveryAddress)),
      ),
    ];
    return deliveryTimeFromCounts({
      date: plan.date,
      routeMiles: plan.bookedMiles,
      miles,
      drops: plan.bookedSequence.length,
      collections: plan.collections.length,
      tightDrops: tight.length,
      tightSpanMinutes: Math.max(0, span),
      areas,
      productionMinutes: input.productionMinutes?.[plan.date] ?? 0,
      mileageRate: input.mileageRate,
      soloMinutes: input.soloMinutes,
    });
  });
}
