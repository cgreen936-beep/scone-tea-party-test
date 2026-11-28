/**
 * Daily pay: Sarah at a flat day rate, extra staff by the hours entered for that day,
 * and a delivery driver when the drops clash or an order is large.
 * Item recipes do not carry this pay.
 */

export const SARAH_DAY_RATE = 100;
export const DEFAULT_EXTRA_HOURLY = 15;
export const DRIVER_HOURLY = 15;
export const LARGE_ORDER_SALE = 250;
export const LARGE_ORDER_UNITS = 15;
export const LARGE_GUEST_COUNT = 30;
const STAGGER_GAP_MINUTES = 45;

export interface ExtraStaffRow {
  id: string;
  hours: number;
  rate: number;
}

export interface DayLabourChoice {
  /** Missing means on when the day has orders, off when it does not. */
  sarahOpen?: boolean;
  extraStaff: ExtraStaffRow[];
  /** Missing follows the suggestion. False removes a suggested driver. True adds one. */
  driverOn?: boolean;
  /** Missing follows the helper suggestion. False leaves extra staff off. */
  extraStaffOn?: boolean;
}

export interface LabourOrder {
  fulfillment?: string;
  deliveryWindow?: string;
  headcount?: number;
  lineItems: Array<{ quantity: number; unitPrice: number }>;
}

export interface DayPeopleCost {
  sarahOpen: boolean;
  sarahCost: number;
  extraStaff: ExtraStaffRow[];
  extraStaffHours: number;
  extraStaffCost: number;
  extraStaffSuggested: boolean;
  extraStaffReasons: string[];
  extraStaffOn: boolean;
  extraStaffUsingSuggested: boolean;
  driverSuggested: boolean;
  driverReasons: string[];
  driverOn: boolean;
  driverMinutes: number;
  driverCost: number;
  mileageCost: number;
  peopleCost: number;
}

function money(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function windowBounds(value: string | undefined): { start: number; end: number } | null {
  if (!value) return null;
  const matches = [...value.matchAll(/(\d{1,2}):(\d{2})/g)];
  if (matches.length === 0) return null;
  const start = Number(matches[0][1]) * 60 + Number(matches[0][2]);
  if (!Number.isFinite(start)) return null;
  const end = matches[1] ? Number(matches[1][1]) * 60 + Number(matches[1][2]) : start + 15;
  return { start, end: Number.isFinite(end) && end >= start ? end : start + 15 };
}

function deliveryBounds(orders: LabourOrder[]): Array<{ start: number; end: number }> {
  return orders
    .filter((order) => order.fulfillment !== "COLLECTION")
    .map((order) => windowBounds(order.deliveryWindow))
    .filter((bound): bound is { start: number; end: number } => Boolean(bound))
    .sort((left, right) => left.start - right.start || left.end - right.end);
}

function windowsCross(orders: LabourOrder[]): boolean {
  const bounds = deliveryBounds(orders);
  for (let left = 0; left < bounds.length; left += 1) {
    for (let right = left + 1; right < bounds.length; right += 1) {
      if (bounds[left].start < bounds[right].end && bounds[right].start < bounds[left].end) return true;
    }
  }
  return false;
}

/** Spaced slots, such as 10:00, 11:00, 14:00, and 17:00, stay a solo run. */
function staggeredSolo(orders: LabourOrder[]): boolean {
  const bounds = deliveryBounds(orders);
  if (bounds.length < 2) return true;
  for (let index = 1; index < bounds.length; index += 1) {
    if (bounds[index].start < bounds[index - 1].end) return false;
    if (bounds[index].start - bounds[index - 1].end < STAGGER_GAP_MINUTES) return false;
  }
  return true;
}

function weekdayIndex(isoDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return -1;
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay();
}

export function extraStaffSuggestion(input: {
  isoDate?: string;
  productionMinutes?: number;
  driverSuggested: boolean;
}): { suggested: boolean; hours: number; reasons: string[] } {
  const reasons: string[] = [];
  const production = Math.max(0, Math.round(input.productionMinutes ?? 0) || 0);
  const weekday = weekdayIndex(input.isoDate ?? "");
  const weekendRun = weekday === 5 || weekday === 6;
  let hours = 0;
  if (production >= 420) {
    hours = Math.min(9, Math.max(3, Math.round((production - 240) / 60)));
    reasons.push(`Prep is about ${(production / 60).toFixed(1)} hours, so a helper is suggested for ${hours} hours across prep and the day.`);
  }
  if (input.driverSuggested && weekendRun) {
    hours = Math.min(9, Math.max(hours, 4));
    reasons.push("Friday or Saturday already needs a driver, so extra kitchen hours are suggested beside that wage.");
  }
  return { suggested: reasons.length > 0, hours, reasons };
}

export function extraStaffCost(rows: ExtraStaffRow[] | undefined): number {
  return money((rows ?? []).reduce((sum, row) => sum + Math.max(0, row.hours) * Math.max(0, row.rate), 0));
}

export function driverSuggestion(orders: LabourOrder[], clash: boolean): { suggested: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (clash) reasons.push("Delivery slots clash: 3 or more Stoke-on-Trent drops are booked within 5 minutes.");
  const overlap = windowsCross(orders);
  if (overlap) reasons.push("Delivery windows overlap, so one person cannot cover the drops.");
  const spaced = staggeredSolo(orders) && !clash && !overlap;
  const saleLimit = spaced ? LARGE_ORDER_SALE : 100;
  const unitLimit = spaced ? LARGE_ORDER_UNITS : 10;
  for (const order of orders) {
    const units = order.lineItems.reduce((sum, line) => sum + (Number.isFinite(line.quantity) ? line.quantity : 0), 0);
    const sale = order.lineItems.reduce((sum, line) => sum + line.quantity * (Number.isFinite(line.unitPrice) ? line.unitPrice : 0), 0);
    if ((order.headcount ?? 0) >= LARGE_GUEST_COUNT) {
      reasons.push(`Large guest count: ${order.headcount} people.`);
      break;
    }
    if (sale >= saleLimit || units >= unitLimit) {
      const size = `${units} item${units === 1 ? "" : "s"}`;
      reasons.push(sale > 0 ? `Large order: ${size}, sale £${money(sale).toFixed(2)}.` : `Large order: ${size}.`);
      break;
    }
  }
  return { suggested: reasons.length > 0, reasons };
}

export function settleDayPeople(input: {
  hasActivity: boolean;
  choice?: DayLabourChoice;
  orders: LabourOrder[];
  clash: boolean;
  driverMinutes: number;
  mileageCost: number;
  isoDate?: string;
  productionMinutes?: number;
}): DayPeopleCost {
  const sarahOpen = input.choice?.sarahOpen !== undefined ? input.choice.sarahOpen : input.hasActivity;
  const savedStaff = input.choice?.extraStaff ?? [];
  const suggestion = driverSuggestion(input.orders, input.clash);
  const helper = extraStaffSuggestion({
    isoDate: input.isoDate,
    productionMinutes: input.productionMinutes,
    driverSuggested: suggestion.suggested,
  });
  const extraStaffOn = input.choice?.extraStaffOn !== undefined ? input.choice.extraStaffOn : savedStaff.length > 0 || helper.suggested;
  const usingSuggested = extraStaffOn && savedStaff.length === 0 && helper.suggested;
  const extraStaff = !extraStaffOn
    ? []
    : savedStaff.length > 0
      ? savedStaff
      : usingSuggested
        ? [{ id: "suggested", hours: helper.hours, rate: DEFAULT_EXTRA_HOURLY }]
        : [];
  const driverOn = input.choice?.driverOn !== undefined ? input.choice.driverOn : suggestion.suggested;
  const driverMinutes = Math.max(0, Math.round(input.driverMinutes) || 0);
  const driverCost = driverOn ? money((driverMinutes / 60) * DRIVER_HOURLY) : 0;
  const sarahCost = sarahOpen ? SARAH_DAY_RATE : 0;
  const staffCost = extraStaffCost(extraStaff);
  return {
    sarahOpen,
    sarahCost,
    extraStaff,
    extraStaffHours: money(extraStaff.reduce((sum, row) => sum + Math.max(0, row.hours), 0)),
    extraStaffCost: staffCost,
    extraStaffSuggested: helper.suggested,
    extraStaffReasons: helper.reasons,
    extraStaffOn,
    extraStaffUsingSuggested: usingSuggested,
    driverSuggested: suggestion.suggested,
    driverReasons: suggestion.reasons,
    driverOn,
    driverMinutes,
    driverCost,
    mileageCost: money(input.mileageCost),
    peopleCost: money(sarahCost + staffCost + driverCost),
  };
}
