"use client";

import { Fragment, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { ClipboardCopy, LogOut, Minus, Plus, Printer, Search, X } from "lucide-react";
import BusinessOverviewPanel from "./business-overview-panel";
import { WarningsPanel } from "./warnings-panel";
import CorporateAccountsPanel from "./corporate-accounts-panel";
import CupsDirectBoxes from "./cups-direct-boxes";
import MenuItemsPanel, { MenuTemplateEditor } from "./menu-items-panel";
import OverheadsPanel from "./overheads-panel";
import StockAmend from "./stock-amend";
import SupplierAdmin from "./supplier-admin";
import { AddSupplierPanel, SupplierOrderPage } from "./supplier-order-panel";
import {
  openPortalSession,
  packPriceFor,
  SARAH_SCONE_NAME,
  SARAH_SCONE_PASSWORD,
  type PortalSession,
} from "@/lib/corporate-accounts";
import {
  historicalOrderTotal,
  LOCAL_PORTAL_PASSWORD,
  LOCAL_PORTAL_USERNAME,
  pastOrdersFor,
  buildMenuTiers,
  recentPastOrders,
  type MenuTierOption,
  type CorporateAccount,
  type HistoricalCorporateOrder,
  type HistoricalOrderLine,
  type SuggestedLine,
} from "@/lib/corporate-portal";
import { buildDeskWarnings } from "@/lib/desk-warnings";
import {
  cataloguePrice,
  notRegisteredItemProfit,
  potUnitCostFor,
  DEFAULT_BAKE_SETTINGS,
  formatBakeOffset,
  recipesToMatrix,
  recipeLabourUnitCost,
  settleDayProfit,
  stockDrawForOrder,
  seedCatalogue,
  seedRecipes,
  TRAYS_BOTH_OVENS,
  TRAYS_PER_OVEN,
  type BakeSettings,
  type CatalogueItem,
  type EditableRecipe,
  type OrderOvenPlan,
  type OvenRun,
} from "@/lib/costing";
import { mergeMorrisonsCatalogue } from "@/lib/morrisons-import";
import { registerLocalCompany, useCompanyAccounts } from "@/lib/company-registry";
import { planDayWorkloads } from "@/lib/day-workload";
import { setMileOverride, setMileageRate, useMileageSettings } from "@/lib/mileage-settings";
import { useSoloMinutes } from "@/lib/solo-capacity";
import { extractPostcode, orderSizeLabel, planDeliveryDays, tightSlotClashes, tightSlotMessage, type RouteOrder } from "@/lib/delivery-route";
import { applyCatalogueCosts, getDeskEdits, mergeSavedRecipes, updateDeskEdits, useDeskEdits } from "@/lib/desk-persistence";
import { applyIngredientBook, diffIngredientBook } from "@/lib/ingredient-book";
import { shoppingLinkFor } from "@/lib/shopping-link";
import { settleUsedStock } from "@/lib/stock-settlement";
import { useMenuTemplates } from "@/lib/menu-templates";
import { driverSuggestion, settleDayPeople } from "@/lib/day-labour";
import { addExtraStaff, materializeExtraStaff, removeExtraStaff, setDriverOn, setExtraStaffOn, setSarahOpen, updateExtraStaff, useDayLabour } from "@/lib/day-labour-store";
import ReceiptScanner, { captureReceipt } from "@/app/receipt-scanner";
import { AssistantPanel, DashboardHome, GuardianPanel, MarketingPanel, MorrisonsWizard, SiteAdvicePanel, WixAnalyticsCard } from "@/app/staff-panels";
import CalendarSyncCard, { type CalendarSyncOrder } from "@/app/calendar-sync-card";
import { addressKey, companyKey, detailsFromOrders, formatAddress, mergeDetails, splitDeliveryAddress, type ClientAddress } from "@/lib/client-places";
import { companyLabel } from "@/lib/company-seeds";
import { resolvedCupsBoxType } from "@/lib/cups-direct";
import { isLocalMockBookingId } from "@/lib/mock-booking-reset";
import { supplierNames, useSupplierItems } from "@/lib/supplier-store";
import { syncBookingLines } from "./quick-booking";
import { readClientPlaces, rememberClient, saveCustomerProfile, useClientPlaces } from "@/lib/client-places-store";
import { nextSavedMenuName, saveSavedMenu, useSavedMenus, type SavedMenuLine } from "@/lib/saved-menus";
import { addIsoDays, londonTodayIso } from "@/lib/uk-date";
import type { WixSnapshotCoverage } from "@/lib/load-wix-bookings";
import type { WixMenuCatalog } from "@/lib/wix-menu-sync";
import {
  defaultModifierMap,
  INITIAL_ORDERS,
  joinModifierChoice,
  MENU_SECTIONS,
  MOCK_CATALOG,
  modifierChoiceError,
  modifierChoiceLabel,
  modifierChoiceLimit,
  splitModifierChoice,
  type DietaryTag,
  type MenuItem,
  type RecipeMatrixItem,
  type UnifiedOrder,
} from "@/lib/mock-data";
import { mergeBookedOrders, WIX_SCHEDULE_FROM, WIX_SCHEDULE_UNTIL } from "@/lib/wix-orders";
import { mergePulledWixOrders, pushCorporateOrderToWix, type ReadonlyPullResult } from "@/lib/wix-guard";
import { confirmCorporateSubmission, noteCorporateWixHold, saveCorporateSubmission, useCorporateSubmissions } from "@/lib/corporate-submissions";
import { orderMarkFor, saveOrderMark } from "@/lib/corporate-order-marks";
import { wixCommitState } from "@/lib/corporate-order-desk";
import { markSupplierOrderArrived, recordSupplierOrders, useSupplierOrders, type SupplierOrderLine } from "@/lib/supplier-orders";
import CorporateOrdersPanel from "./corporate-orders-panel";
import IngredientsPanel from "./ingredients-panel";
import { normalizeLocalOrder } from "@/lib/wix-order-fields";

type TabId =
  | "home"
  | "portal"
  | "corporate-orders"
  | "schedule"
  | "warnings"
  | "ingredients"
  | "trolley"
  | "accounts"
  | "supplies"
  | "menu"
  | "templates"
  | "overheads"
  | "overview"
  | "backend"
  | "cups"
  | "add-supplier"
  | "supplier";
type BackendPane = "sync" | "receipts" | "invoices" | "accounts" | "ai";
type PrintTarget = "all" | "kitchen" | "delivery";

interface DraftLine {
  key: string;
  catalogItemId: string;
  name: string;
  imageUrl?: string;
  variant?: string;
  quantity: number;
  unitPrice: number;
  modifiers?: Record<string, string>;
  specialInstructions?: string;
}

interface ModalDraft {
  variant: string;
  modifiers: Record<string, string>;
  quantity: number;
  note: string;
}

interface IngredientRow {
  ingredient: string;
  unit: string;
  rawAmount: number;
  packSize: number;
  packLabel: string;
  url: string;
  supplier: string;
  channel: "morrisons" | "other";
  packPrice: number;
  packs: number;
}

interface ShoppingListItem {
  stockKey: string;
  name: string;
  supplier: string;
  morrisonsUrl: string;
  shoppingUrl: string;
  savedLink: boolean;
  required: number;
  requiredUnit: string;
  inStock: number;
  netToBuy: number;
  trolleyPacks: number;
}

interface StockedIngredientRow extends IngredientRow {
  key: string;
  inStock: number;
  netAmount: number;
  netPacks: number;
}

interface PrepRow {
  key: string;
  name: string;
  variant: string;
  modifiers: string;
  quantity: number;
  orderIds: string[];
}

interface CorporateForm {
  fulfillment: "DELIVERY" | "COLLECTION";
  companyName: string;
  poReference: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  deliveryDate: string;
  deliveryWindow: string;
  addressLine: string;
  city: string;
  postcode: string;
  dietaryNotes: string;
}

const STAFF_LINKS: Array<{ id: TabId; label: string }> = [
  { id: "home", label: "Future bookings" },
  { id: "portal", label: "Create an order" },
  { id: "schedule", label: "Schedules and deliveries" },
  { id: "warnings", label: "Warnings" },
  { id: "accounts", label: "Account overview" },
  { id: "menu", label: "Menu items" },
  { id: "backend", label: "Backend analytics and modeling" },
];

const NAV_GROUPS: Array<{ id: string; label: string; items: Array<{ id: TabId; label: string }> }> = [
  {
    id: "corporate",
    label: "Corporate customers",
    items: [
      { id: "portal", label: "Create an order" },
      { id: "corporate-orders", label: "Corporate orders" },
      { id: "accounts", label: "Account overview" },
    ],
  },
  {
    id: "orders",
    label: "Orders, warnings & summaries",
    items: [
      { id: "schedule", label: "Schedules & printouts" },
      { id: "warnings", label: "Warnings" },
    ],
  },
  {
    id: "items",
    label: "Items & ingredients",
    items: [
      { id: "menu", label: "Menu items, recipes & costs" },
      { id: "ingredients", label: "Ingredients" },
      { id: "supplies", label: "Ingredients & suppliers" },
    ],
  },
  {
    id: "ordering",
    label: "Ordering and shopping lists",
    items: [
      { id: "trolley", label: "Complete shopping list" },
      { id: "cups", label: "Cups Direct" },
      { id: "add-supplier", label: "Add new supplier" },
    ],
  },
  {
    id: "business",
    label: "Business overview",
    items: [
      { id: "overheads", label: "Overheads & variable costs" },
      { id: "overview", label: "Full overview" },
    ],
  },
];

const DELIVERY_WINDOWS = [
  "09:00 - 09:30",
  "10:30 - 11:00",
  "12:00 - 12:30",
  "14:00 - 14:30",
  "16:00 - 16:30",
];

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const DEFAULT_DATE = INITIAL_ORDERS[0]?.deliveryDate ?? "2026-11-26";

function bakeWaves(runs: OvenRun[]): OvenRun[][] {
  const waves: OvenRun[][] = [];
  for (const run of runs) {
    const last = waves[waves.length - 1];
    if (!last || last[0]?.wave !== run.wave) waves.push([run]);
    else last.push(run);
  }
  return waves;
}

function BakeTimeline({ plan }: { plan: OrderOvenPlan }) {
  if (plan.runs.length === 0) {
    return <p className="text-sm text-[#5c5146]">No oven items, so electricity is £0.00.</p>;
  }
  return (
    <div className="space-y-3">
      {bakeWaves(plan.runs).map((wave) => (
        <div key={wave[0]?.key ?? "wave"}>
          <p className="text-sm font-semibold">{`Wave ${wave[0]?.wave} · ovens on together from ${formatBakeOffset(wave[0]?.startMinute ?? 0)}`}</p>
          <ul className="mt-1 space-y-2">
            {wave.map((run) => (
              <li key={run.key} className="rounded-md border border-[#eadfce] bg-[#fffaf3] px-3 py-2 text-sm leading-6">
                <p className="font-medium">{`Oven ${run.ovenIndex} of ${run.ovenCount} · ${run.groupLabel} · ${run.temperatureC}°C · ${run.trays} of ${TRAYS_PER_OVEN} trays · ${formatBakeOffset(run.startMinute)} to ${formatBakeOffset(run.endMinute)}`}</p>
                <ul className="mt-1 space-y-1">
                  {run.stages.map((stage) => (
                    <li key={`${run.key}-${stage.key}`}>
                      <p>{`${stage.label} · ${stage.minutes} minutes · ${stage.items.map((item) => `${item.name} × ${item.trays} tray${item.trays === 1 ? "" : "s"}`).join(", ")} · ${stage.allocation === "split" ? "electricity split" : "electricity in full"} ${gbp(stage.electricityCost)}`}</p>
                      <p className="text-[#5c5146]">{stage.explanation}</p>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="text-sm text-[#5c5146]">
        {`${plan.trays} trays, ${plan.ovenStarts} oven start${plan.ovenStarts === 1 ? "" : "s"}. Electricity ${gbp(plan.electricityCost)}. Full ${plan.fullDrawElectricityCost === plan.electricityCost ? "draw matches that figure" : `draw is ${gbp(plan.fullDrawElectricityCost)}`}. One oven holds ${TRAYS_PER_OVEN} trays and both ovens hold ${TRAYS_BOTH_OVENS}.`}
      </p>
    </div>
  );
}

function bookingCoverage(booked: UnifiedOrder[], anchor: string, until: string): { start: string; end: string } {
  const dates = booked
    .map((order) => order.deliveryDate)
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= until)
    .sort();
  if (dates.length === 0) return { start: anchor, end: anchor };
  const start = dates[0] < anchor ? dates[0] : anchor;
  const last = dates[dates.length - 1];
  return { start, end: last > anchor ? last : anchor };
}

function isCanceledOrder(order: UnifiedOrder): boolean {
  return order.orderStatus === "CANCELED";
}

function bookingDates(orders: UnifiedOrder[], includeCanceled: boolean): string[] {
  return [
    ...new Set(
      orders
        .filter((order) => includeCanceled || !isCanceledOrder(order))
        .map((order) => order.deliveryDate),
    ),
  ]
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort();
}

const controlClass =
  "w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c] shadow-sm outline-none focus:border-[#7d3044] focus:ring-2 focus:ring-[#7d3044]/30";

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white hover:bg-[#682736] disabled:cursor-not-allowed disabled:bg-[#c9b2b8]";

const secondaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold text-[#2c241c] hover:bg-[#faf6ef]";

function gbp(value: number): string {
  return `£${(Number.isFinite(value) ? value : 0).toFixed(2)}`;
}

function formatNumber(amount: number): string {
  const rounded = Math.round(amount * 1000) / 1000;
  const [whole, fraction] = rounded.toString().split(".");
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction ? `${withCommas}.${fraction}` : withCommas;
}

function unitWord(amount: number, unit: string): string {
  if (amount === 1 && unit === "loaves") return "loaf";
  if (amount === 1 && unit === "units") return "unit";
  return unit;
}

function weekdayIndex(year: number, month: number, day: number): number {
  const offsets = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const adjustedYear = month < 3 ? year - 1 : year;
  return (
    (adjustedYear +
      Math.floor(adjustedYear / 4) -
      Math.floor(adjustedYear / 100) +
      Math.floor(adjustedYear / 400) +
      offsets[month - 1] +
      day) %
    7
  );
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return `${WEEKDAYS[weekdayIndex(year, month, day)]} ${day} ${MONTHS[month - 1]} ${year}`;
}

function widenDate(current: string, date: string, edge: "start" | "end"): string {
  if (!current) return date;
  if (edge === "start") return current > date ? date : current;
  return current < date ? date : current;
}

function rememberUkRange(): () => void {
  return () => {};
}

let cachedUkRange = "";

function readUkRange(): string {
  if (!cachedUkRange) {
    const today = londonTodayIso();
    cachedUkRange = `${today}|${addIsoDays(today, 3)}`;
  }
  return cachedUkRange;
}

function readUkRangeOnServer(): string {
  return "";
}

function appliedRangeNote(preset: null | "today" | "next4"): string {
  if (preset === "today") return " Today is both the start and the end.";
  if (preset === "next4") return " Next 4 days: today through today + 3 days, 4 days inclusive.";
  return "";
}

function inclusiveDayCount(start: string, end: string): number {
  if (start > end) return 0;
  let count = 1;
  let cursor = start;
  while (cursor < end && count < 400) {
    cursor = addIsoDays(cursor, 1);
    count += 1;
  }
  return count;
}

function peoplePerUnit(text: string): number {
  const range = text.match(/(\d+)\s*[-–]\s*(\d+)\s*(?:people|guests)/i);
  if (range) return Number(range[2]);
  const exact = text.match(/(\d+)\s*(?:people|guests)/i);
  if (exact) return Number(exact[1]);
  return 0;
}

function orderItemCount(order: UnifiedOrder): number {
  return order.lineItems.reduce((sum, line) => sum + (Number.isFinite(line.quantity) ? line.quantity : 0), 0);
}

function orderGuestCount(order: UnifiedOrder): number {
  return order.lineItems.reduce((sum, line) => sum + peoplePerUnit(`${line.variant ?? ""} ${line.name}`) * line.quantity, 0);
}

function windowStart(value: string): number {
  const match = value.match(/(\d{1,2}):(\d{2})/);
  if (!match) return 24 * 60;
  return Number(match[1]) * 60 + Number(match[2]);
}

function defaultModifiers(item: MenuItem): Record<string, string> {
  return defaultModifierMap(item.modifierGroups);
}

function startingPrice(item: MenuItem): number {
  return Math.min(...item.priceVariants.map((variant) => variant.price));
}

function priceLabel(item: MenuItem): string {
  const min = startingPrice(item);
  const max = Math.max(...item.priceVariants.map((variant) => variant.price));
  return min === max ? gbp(min) : `From ${gbp(min)}`;
}

function needsCustomize(item: MenuItem): boolean {
  return item.priceVariants.length > 1 || (item.modifierGroups?.length ?? 0) > 0;
}

function builtInImage(id: string): string | undefined {
  const image = MOCK_CATALOG.find((item) => item.id === id)?.imageUrl;
  return image?.startsWith("/images/") ? image : undefined;
}

function modifierText(modifiers: Record<string, string> | undefined): string {
  return modifierChoiceLabel(modifiers) || "None";
}

function aggregatePrep(orders: UnifiedOrder[]): PrepRow[] {
  const rows = new Map<string, PrepRow>();
  for (const order of orders) {
    for (const line of order.lineItems) {
      const note = line.specialInstructions?.trim();
      const baseModifiers = modifierText(line.modifiers);
      const modifiers = note
        ? baseModifiers === "None"
          ? `Note: ${note}`
          : `${baseModifiers} · Note: ${note}`
        : baseModifiers;
      const variant = line.variant ?? "Standard";
      const key = `${line.catalogItemId}|${variant}|${modifiers}`;
      const existing = rows.get(key);
      if (existing) {
        existing.quantity += line.quantity;
        if (!existing.orderIds.includes(order.id)) existing.orderIds.push(order.id);
      } else {
        rows.set(key, {
          key,
          name: line.name,
          variant,
          modifiers,
          quantity: line.quantity,
          orderIds: [order.id],
        });
      }
    }
  }
  return [...rows.values()].sort(
    (a, b) => a.name.localeCompare(b.name, "en-GB") || a.variant.localeCompare(b.variant, "en-GB"),
  );
}

function aggregateIngredients(
  orders: UnifiedOrder[],
  matrix: RecipeMatrixItem[],
  catalogue: CatalogueItem[],
): {
  rows: IngredientRow[];
  uncovered: Array<{ name: string; quantity: number }>;
  sandwiches: number;
} {
  const totals = new Map<string, Omit<IngredientRow, "packs">>();
  const uncovered = new Map<string, number>();
  let sandwiches = 0;

  for (const order of orders) {
    for (const line of order.lineItems) {
      const recipe =
        matrix.find((entry) => entry.itemId === line.catalogItemId) ??
        matrix.find((entry) => entry.itemName.trim().toLowerCase() === line.name.trim().toLowerCase());
      if (!recipe) {
        uncovered.set(line.name, (uncovered.get(line.name) ?? 0) + line.quantity);
        continue;
      }
      if (recipe.sandwichesPerUnit) sandwiches += recipe.sandwichesPerUnit * line.quantity;
      for (const ingredient of recipe.ingredients) {
        const key = `${ingredient.name}|${ingredient.packLabel}|${ingredient.morrisonsUrl}`;
        const existing = totals.get(key);
        const match =
          catalogue.find((entry) => entry.packLabel === ingredient.packLabel && entry.name === ingredient.name) ??
          catalogue.find((entry) => entry.name === ingredient.name);
        const rawAmount = ingredient.amountPerUnit * line.quantity;
        if (existing) existing.rawAmount += rawAmount;
        else {
          totals.set(key, {
            ingredient: ingredient.name,
            unit: ingredient.unit,
            rawAmount,
            packSize: ingredient.packSize,
            packLabel: ingredient.packLabel,
            url: ingredient.morrisonsUrl,
            supplier: match?.supplier ?? "",
            channel: match?.channel === "morrisons" ? "morrisons" : "other",
            packPrice: cataloguePrice(catalogue, ingredient.packLabel),
          });
        }
      }
    }
  }

  const rows = [...totals.values()]
    .map((row) => {
      const rawAmount = Math.round(row.rawAmount * 1000) / 1000;
      const packs = rawAmount <= 0 ? 0 : Math.ceil(rawAmount / row.packSize - 1e-9);
      return { ...row, rawAmount, packs };
    })
    .sort((a, b) => a.ingredient.localeCompare(b.ingredient, "en-GB"));

  const missing = [...uncovered.entries()]
    .map(([name, quantity]) => ({ name, quantity }))
    .sort((a, b) => a.name.localeCompare(b.name, "en-GB"));

  return { rows, uncovered: missing, sandwiches };
}

function stockKey(row: { ingredient: string; packLabel: string }): string {
  return `${row.ingredient}|${row.packLabel}`;
}

function applyStock(rows: IngredientRow[], stock: Record<string, number>): StockedIngredientRow[] {
  return rows.map((row) => {
    const inStock = Math.max(0, stock[stockKey(row)] ?? 0);
    const netAmount = Math.max(0, Math.round((row.rawAmount - inStock) * 1000) / 1000);
    const netPacks = netAmount <= 0 ? 0 : Math.ceil(netAmount / row.packSize - 1e-9);
    return { ...row, key: stockKey(row), inStock, netAmount, netPacks };
  });
}

function toShoppingList(rows: StockedIngredientRow[]): ShoppingListItem[] {
  return rows.map((row) => {
    const link = shoppingLinkFor({
      name: row.ingredient,
      supplier: row.supplier,
      shoppingUrl: row.url,
      channel: row.channel,
    });
    return {
      stockKey: row.key,
      name: row.ingredient,
      supplier: row.supplier || (row.channel === "morrisons" ? "Morrisons" : "Other supplier"),
      morrisonsUrl: link.href,
      shoppingUrl: link.href,
      savedLink: link.saved,
      required: row.rawAmount,
      requiredUnit: row.unit,
      inStock: row.inStock,
      netToBuy: row.netAmount,
      trolleyPacks: row.netPacks,
    };
  });
}

function shoppingListExport(items: ShoppingListItem[]): Array<Omit<ShoppingListItem, "stockKey">> {
  return items.map((item) => ({
    name: item.name,
    supplier: item.supplier,
    morrisonsUrl: item.morrisonsUrl,
    shoppingUrl: item.shoppingUrl,
    savedLink: item.savedLink,
    required: item.required,
    requiredUnit: item.requiredUnit,
    inStock: item.inStock,
    netToBuy: item.netToBuy,
    trolleyPacks: item.trolleyPacks,
  }));
}

function stockRowStyle(inStock: number, required: number): { backgroundColor: string } {
  if (inStock <= 0 && required > 0) return { backgroundColor: "#fdecec" };
  if (inStock < required) return { backgroundColor: "#fff1df" };
  return { backgroundColor: "#e7f6ec" };
}

function stockStatus(inStock: number, required: number): string {
  if (inStock <= 0 && required > 0) return "None in stock";
  if (inStock < required) return "Partly in stock";
  return "In stock";
}

function trolleyProgressKey(item: ShoppingListItem): string {
  return `${item.name}|${item.morrisonsUrl}`;
}

function toRouteOrder(order: UnifiedOrder): RouteOrder {
  return {
    id: order.id,
    contactName: order.contactName,
    companyName: order.companyName,
    deliveryAddress: order.deliveryAddress,
    deliveryDate: order.deliveryDate,
    deliveryWindow: order.deliveryWindow,
    fulfillment: order.fulfillment,
    sizeLabel: orderSizeLabel(order.lineItems),
  };
}

function SourceBadge({ source }: { source: UnifiedOrder["source"] }) {
  if (source === "WIX_BOOKING") {
    return (
      <span className="inline-flex rounded-full bg-[#f3e4ea] px-2.5 py-1 text-xs font-bold tracking-wide text-[#7d3044]">
        Wix booking
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-full bg-[#efe7dc] px-2.5 py-1 text-xs font-bold tracking-wide text-[#5c5146]">
      Local mock
    </span>
  );
}

function CancelBadge({ order }: { order: UnifiedOrder }) {
  if (!isCanceledOrder(order)) return null;
  return (
    <span className="inline-flex rounded-full bg-[#f8d7da] px-2.5 py-1 text-xs font-bold tracking-wide text-[#8a2b2b]">
      CANCELED, do not prep
    </span>
  );
}

function PaymentBadge({ status, onPending }: { status: UnifiedOrder["paymentStatus"]; onPending?: () => void }) {
  if (status === "PAID") {
    return (
      <span className="inline-flex rounded-full bg-[#e5f4ea] px-2.5 py-1 text-xs font-bold tracking-wide text-[#1f6b45]">
        PAID
      </span>
    );
  }
  if (!onPending) {
    return (
      <span className="inline-flex rounded-full bg-[#fff1d6] px-2.5 py-1 text-xs font-bold tracking-wide text-[#8a4b12]">
        INVOICE PENDING
      </span>
    );
  }
  return (
    <button
      type="button"
      className="inline-flex rounded-full bg-[#fff1d6] px-2.5 py-1 text-xs font-bold tracking-wide text-[#8a4b12] underline"
      onClick={onPending}
    >
      INVOICE PENDING
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-[#3d342b]">{label}</span>
      {children}
    </label>
  );
}

function ImagePlaceholder({ className }: { className: string }) {
  return (
    <div
      className={`flex items-center justify-center overflow-hidden bg-[#f3e6d4] text-[#7d3044] ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" className="h-1/2 max-h-14 w-1/2 max-w-14" fill="none">
        <circle cx="32" cy="38" r="16" fill="#e7c27a" />
        <path d="M22 34c3-8 17-8 20 0" stroke="#fffaf3" strokeWidth="3" strokeLinecap="round" />
        <circle cx="46" cy="20" r="7" fill="#7d3044" />
      </svg>
    </div>
  );
}

function FoodImage({ src, fallbackSrc, className }: { src?: string; fallbackSrc?: string; className: string }) {
  const [current, setCurrent] = useState(src);
  const [failed, setFailed] = useState(false);
  if (!current || failed) return <ImagePlaceholder className={className} />;
  return (
    // Plain img so a missing public file can fall back without a broken icon.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={current}
      alt=""
      className={`bg-[#f6ead8] object-cover ${className}`}
      onError={() => {
        if (fallbackSrc && current !== fallbackSrc) {
          setCurrent(fallbackSrc);
          return;
        }
        setFailed(true);
      }}
    />
  );
}

function BrandLogo({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="Scone Tea Party"
      className="h-16 w-16 shrink-0 rounded-full bg-[#fffaf3] object-contain"
      onError={() => setFailed(true)}
    />
  );
}

function SnapshotBadge({
  status,
}: {
  status: {
    state: "missing" | "unreadable" | "loaded";
    pulledAt?: string;
    rawOrderCount: number;
    openCount: number;
    canceledCount: number;
  };
}) {
  if (status.state === "loaded") {
    const pulled = status.pulledAt ? formatDate(status.pulledAt.slice(0, 10)) : "an unknown time";
    return (
      <p className="inline-flex rounded-full bg-[#e5f4ea] px-3 py-1 text-xs font-semibold text-[#1f6b45]" role="status">
        Snapshot loaded · {status.rawOrderCount} Wix orders on file · {status.openCount} open through 27 Dec
        {status.canceledCount > 0 ? ` · ${status.canceledCount} canceled` : ""} · pulled {pulled}
      </p>
    );
  }
  if (status.state === "unreadable") {
    return (
      <p className="inline-flex rounded-full bg-[#fff1ef] px-3 py-1 text-xs font-semibold text-[#8a2b24]" role="status">
        Snapshot file could not be read. The schedule is showing local sample orders.
      </p>
    );
  }
  return (
    <p className="inline-flex rounded-full bg-[#fff1d6] px-3 py-1 text-xs font-semibold text-[#8a4b12]" role="status">
      Snapshot not pulled yet. data/wix-snapshot.json is not on this machine, so only local sample orders are on the
      schedule.
    </p>
  );
}

function DietaryBadges({ tags }: { tags?: DietaryTag[] }) {
  if (!tags || tags.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((tag) => (
        <span
          key={tag}
          className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
            tag === "GF" ? "bg-[#fff1d6] text-[#8a4b12]" : "bg-[#e5f4ea] text-[#1f6b45]"
          }`}
        >
          {tag}
        </span>
      ))}
    </span>
  );
}

export default function OpsDesk({
  catalog,
  catalogSource,
  brandLogo,
  bookedOrders = [],
  snapshotStatus = { state: "missing", rawOrderCount: 0, openCount: 0, canceledCount: 0 },
  snapshotCoverage = {
    state: "missing",
    rawOrderCount: 0,
    unfulfilledCount: 0,
    fulfilledCount: 0,
    canceledCount: 0,
    createdFrom: "",
    createdUntil: "",
    slotFrom: "",
    slotUntil: "",
    statedTotal: 0,
    fulfilledFromApril: 0,
    linesMissingPrice: 0,
  },
  historicalOrders,
  scheduleUntil = WIX_SCHEDULE_UNTIL,
  importedMorrisons = [],
  menuCatalog,
}: {
  catalog: MenuItem[];
  catalogSource: "snapshot" | "mock" | "menu";
  brandLogo?: string;
  bookedOrders?: UnifiedOrder[];
  snapshotStatus?: {
    state: "missing" | "unreadable" | "loaded";
    pulledAt?: string;
    rawOrderCount: number;
    openCount: number;
    canceledCount: number;
  };
  snapshotCoverage?: WixSnapshotCoverage;
  corporateAccounts: CorporateAccount[];
  historicalOrders: HistoricalCorporateOrder[];
  scheduleUntil?: string;
  importedMorrisons?: CatalogueItem[];
  menuCatalog: WixMenuCatalog;
}) {
  const [tab, setTab] = useState<TabId>("portal");
  const [linkedBookingId, setLinkedBookingId] = useState("");
  const [supplierPage, setSupplierPage] = useState("");
  const savedSuppliers = useSupplierItems();
  const [backendPane, setBackendPane] = useState<BackendPane>("sync");
  const [wixSyncNote, setWixSyncNote] = useState("");
  const [wixSyncPending, setWixSyncPending] = useState(false);
  const [receiptNote, setReceiptNote] = useState("");
  const receiptCameraRef = useRef<HTMLInputElement>(null);
  const desk = useDeskEdits();
  const restoredIngredients = useRef(false);
  useEffect(() => {
    if (restoredIngredients.current) return;
    restoredIngredients.current = true;
    void import("@/lib/ingredient-desk-sync").then((mod) => mod.restoreIngredientDeskIfEmpty());
  }, []);
  const supplierOrders = useSupplierOrders();
  const [settleNote, setSettleNote] = useState("");
  const seededCatalogue = useMemo(
    () => mergeMorrisonsCatalogue(seedCatalogue(packPriceFor), importedMorrisons),
    [importedMorrisons],
  );
  const seededRecipes = useMemo(() => seedRecipes(), []);
  const catalogue = useMemo(() => {
    const booked = applyIngredientBook(seededCatalogue, desk.ingredientProfiles, desk.extraIngredients);
    return applyCatalogueCosts(booked, desk.catalogueCosts);
  }, [desk.catalogueCosts, desk.extraIngredients, desk.ingredientProfiles, seededCatalogue]);
  const editableRecipes = useMemo(
    () => mergeSavedRecipes(seededRecipes, desk.recipes),
    [desk.recipes, seededRecipes],
  );
  const stockOnHand = desk.stock;
  const setCatalogue: Dispatch<SetStateAction<CatalogueItem[]>> = (action) => {
    const edits = getDeskEdits();
    const current = applyCatalogueCosts(
      applyIngredientBook(seededCatalogue, edits.ingredientProfiles, edits.extraIngredients),
      edits.catalogueCosts,
    );
    const next = typeof action === "function" ? action(current) : action;
    const book = diffIngredientBook(seededCatalogue, next);
    updateDeskEdits((stored) => ({
      ...stored,
      catalogueCosts: book.costs,
      ingredientProfiles: book.profiles,
      extraIngredients: book.extras,
    }));
  };
  const setEditableRecipes: Dispatch<SetStateAction<EditableRecipe[]>> = (action) => {
    const current = mergeSavedRecipes(seededRecipes, getDeskEdits().recipes);
    const next = typeof action === "function" ? action(current) : action;
    updateDeskEdits((edits) => ({ ...edits, recipes: next }));
  };
  const setStockOnHand: Dispatch<SetStateAction<Record<string, number>>> = (action) => {
    const current = getDeskEdits().stock;
    const next = typeof action === "function" ? action(current) : action;
    updateDeskEdits((edits) => ({ ...edits, stock: next }));
  };
  const [bakeSettings, setBakeSettings] = useState<BakeSettings>(DEFAULT_BAKE_SETTINGS);
  const [sessionOrders, setOrders] = useState<UnifiedOrder[]>(() =>
    mergeBookedOrders(
      INITIAL_ORDERS.filter((order) => !isLocalMockBookingId(order.id)),
      bookedOrders,
    ),
  );
  const coverage = bookingCoverage(bookedOrders, DEFAULT_DATE, scheduleUntil);
  const [form, setForm] = useState<CorporateForm>({
    fulfillment: "DELIVERY",
    companyName: "",
    poReference: "",
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    deliveryDate: DEFAULT_DATE,
    deliveryWindow: "12:00 - 12:30",
    addressLine: "",
    city: "",
    postcode: "",
    dietaryNotes: "",
  });
  const [addingAddress, setAddingAddress] = useState(false);
  const [addressDraft, setAddressDraft] = useState("");
  const [addressLabel, setAddressLabel] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [lineEditKey, setLineEditKey] = useState<string | null>(null);
  const [menuEdit, setMenuEdit] = useState<{ tierId: string; index: number } | null>(null);
  const corporateSubmissions = useCorporateSubmissions();
  const orders = useMemo(() => {
    const ids = new Set(sessionOrders.map((order) => order.id));
    const extra = corporateSubmissions
      .filter((entry) => entry.review === "confirmed" && !ids.has(entry.order.id))
      .map((entry) => entry.order);
    return extra.length > 0 ? [...sessionOrders, ...extra] : sessionOrders;
  }, [corporateSubmissions, sessionOrders]);
  const calendarSyncOrders = useMemo<CalendarSyncOrder[]>(
    () =>
      orders.flatMap((order) => {
        const clientName = order.companyName?.trim() || order.contactName.trim();
        if (!order.id || !clientName || !/^\d{4}-\d{2}-\d{2}$/.test(order.deliveryDate) || !order.deliveryWindow.trim()) return [];
        return [{
          bookingId: order.id,
          clientName,
          deliveryDate: order.deliveryDate,
          deliveryTime: order.deliveryWindow,
          lineNote: order.lineItems
            .map((line) => `${line.quantity} x ${line.name}${line.variant && line.variant !== "Standard" ? ` (${line.variant})` : ""}`)
            .join("\n"),
          canceled: order.orderStatus === "CANCELED",
        }];
      }),
    [orders],
  );
  const [reviewNote, setReviewNote] = useState("");
  const [sectionFilter, setSectionFilter] = useState("All");
  const [menuQuery, setMenuQuery] = useState("");
  const [modalItem, setModalItem] = useState<MenuItem | null>(null);
  const [modalError, setModalError] = useState("");
  const [modalDraft, setModalDraft] = useState<ModalDraft>({
    variant: "",
    modifiers: {},
    quantity: 1,
    note: "",
  });
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [session, setSession] = useState<PortalSession | null>(null);
  const accounts = useCompanyAccounts();
  const savedClients = useClientPlaces();
  const mileage = useMileageSettings();
  const [registering, setRegistering] = useState(false);
  const [registerForm, setRegisterForm] = useState({
    companyName: "",
    contactName: "",
    email: "",
    area: "",
    postcode: "",
    username: "",
    password: "",
  });
  const [loginCompany, setLoginCompany] = useState("Biocomposits");
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffError, setStaffError] = useState("");
  const [adminLogin, setAdminLogin] = useState(false);
  const [deliveryNotes, setDeliveryNotes] = useState<{ key: string; source: string; notes: Record<string, string> }>({
    key: "",
    source: "local",
    notes: {},
  });
  const [guestCount, setGuestCount] = useState(20);
  const [menuDrafts, setMenuDrafts] = useState<Record<string, SuggestedLine[]>>({});
  const [linePick, setLinePick] = useState<Record<string, string>>({});
  const [menuSavedNote, setMenuSavedNote] = useState("");
  const savedMenus = useSavedMenus();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const menuTemplates = useMenuTemplates();
  const initialStart = coverage.start < WIX_SCHEDULE_FROM ? coverage.start : WIX_SCHEDULE_FROM;
  const initialEnd = coverage.end > scheduleUntil ? coverage.end : scheduleUntil;
  const seededRange = useSyncExternalStore(rememberUkRange, readUkRange, readUkRangeOnServer);
  const seededStart = seededRange.split("|")[0] ?? "";
  const seededEnd = seededRange.split("|")[1] ?? "";
  const [draftStart, setDraftStart] = useState<string | null>(null);
  const [draftEnd, setDraftEnd] = useState<string | null>(null);
  const [chosenStart, setChosenStart] = useState<string | null>(null);
  const [chosenEnd, setChosenEnd] = useState<string | null>(null);
  const [draftPreset, setDraftPreset] = useState<null | "today" | "next4">(null);
  const [chosenPreset, setChosenPreset] = useState<null | "today" | "next4">(null);
  const [draftTouched, setDraftTouched] = useState(false);
  const [appliedTouched, setAppliedTouched] = useState(false);
  const rangeStart = draftTouched ? (draftStart ?? "") : seededStart;
  const rangeEnd = draftTouched ? (draftEnd ?? "") : seededEnd;
  const appliedStart = appliedTouched ? (chosenStart ?? "") : seededStart;
  const appliedEnd = appliedTouched ? (chosenEnd ?? "") : seededEnd;
  const datesReady = Boolean(seededStart);
  const shownDraftPreset = draftTouched ? draftPreset : seededStart ? "next4" : null;
  const appliedPreset = appliedTouched ? chosenPreset : seededStart ? "next4" : null;
  const [openOrderId, setOpenOrderId] = useState<string | null>(null);
  const [pendingInvoiceId, setPendingInvoiceId] = useState<string | null>(null);
  const [openClient, setOpenClient] = useState("");
  const [customerEditorOpen, setCustomerEditorOpen] = useState(false);
  const [customerMode, setCustomerMode] = useState<"edit" | "new">("edit");
  const [customerDraft, setCustomerDraft] = useState({ companyName: "", contactName: "", email: "", phone: "" });
  const [customerAddresses, setCustomerAddresses] = useState<Array<{ key: string; label: string; line: string; city: string; postcode: string }>>([]);
  const [customerError, setCustomerError] = useState("");
  const [showCanceled, setShowCanceled] = useState(false);
  const [showOutsideDates, setShowOutsideDates] = useState(false);
  const [routeNotes, setRouteNotes] = useState<{ key: string; notes: Record<string, string> }>({ key: "", notes: {} });
  const [copied, setCopied] = useState(false);
  const [scriptCopied, setScriptCopied] = useState(false);
  const [orderNote, setOrderNote] = useState("");
  const [copyError, setCopyError] = useState("");
  const [showStockAmend, setShowStockAmend] = useState(false);
  const [supplySearch, setSupplySearch] = useState("");
  const [websiteCatalog, setWebsiteCatalog] = useState(menuCatalog);
  const [trolleyAdded, setTrolleyAdded] = useState<Record<string, boolean>>({});
  const submitting = useRef(false);
  const routeTicket = useRef(0);

  useEffect(() => {
    document.body.dataset.print = "all";
    const reset = () => {
      document.body.dataset.print = "all";
    };
    window.addEventListener("afterprint", reset);
    return () => {
      window.removeEventListener("afterprint", reset);
      delete document.body.dataset.print;
    };
  }, []);

  useEffect(() => {
    if (!modalItem) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModalItem(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalItem]);

  const menuSections = useMemo(() => {
    const present = new Set(catalog.map((item) => item.category));
    const known = MENU_SECTIONS.filter((section) => present.has(section));
    const extra = [...present].filter((section) => !known.includes(section as (typeof MENU_SECTIONS)[number]));
    return [...known, ...extra];
  }, [catalog]);

  const visibleItems = useMemo(() => {
    const query = menuQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (sectionFilter !== "All" && item.category !== sectionFilter) return false;
      if (!query) return true;
      const haystack = `${item.name} ${item.description ?? ""} ${(item.dietaryTags ?? []).join(" ")}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [catalog, menuQuery, sectionFilter]);

  const groupedMenu = useMemo(
    () => menuSections.map((section) => ({ section, items: visibleItems.filter((item) => item.category === section) })).filter((group) => group.items.length > 0),
    [menuSections, visibleItems],
  );

  const modalVariant =
    modalItem?.priceVariants.find((variant) => variant.option === modalDraft.variant) ?? modalItem?.priceVariants[0];
  const modalUnitPrice = modalVariant?.price ?? 0;
  const modalLineTotal = modalUnitPrice * Math.min(99, Math.max(1, Math.floor(modalDraft.quantity) || 1));

  const draftAddress =
    form.fulfillment === "COLLECTION"
      ? "Collection (Knutton)"
      : [form.addressLine.trim(), form.city.trim(), form.postcode.trim().toUpperCase()].filter(Boolean).join(", ");
  const clientLookup = openClient || canonicalCompany(form.companyName) || form.companyName;
  const clientRecord = mergeDetails(detailsFromOrders(clientLookup, orders), savedClients[companyKey(clientLookup)]);
  const selectedAddress = clientRecord.addresses.find((address) => address.line === form.addressLine.trim() && address.postcode.toUpperCase() === form.postcode.trim().toUpperCase());

  const draftOrder = useMemo<UnifiedOrder>(
    () =>
      normalizeLocalOrder({
        id: "PREVIEW",
        source: "CORPORATE_PORTAL",
        poReference: form.poReference.trim() || undefined,
        companyName: form.companyName.trim() || undefined,
        contactName: form.contactName.trim(),
        contactEmail: form.contactEmail.trim(),
        contactPhone: form.contactPhone.trim(),
        deliveryAddress: draftAddress,
        addressLine: form.fulfillment === "COLLECTION" ? "Collection (Knutton)" : form.addressLine.trim(),
        city: form.fulfillment === "COLLECTION" ? "Knutton" : form.city.trim(),
        postalCode: form.postcode.trim().toUpperCase(),
        country: "GB",
        deliveryDate: form.deliveryDate,
        deliveryWindow: form.deliveryWindow.trim(),
        paymentStatus: "NOT_PAID",
        fulfillment: form.fulfillment,
        dietaryNotes: form.dietaryNotes.trim() || undefined,
        lineItems: lines.map((line) => ({
          catalogItemId: line.catalogItemId,
          name: line.name,
          variant: line.variant,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          modifiers: line.modifiers,
          specialInstructions: line.specialInstructions,
        })),
      }),
    [draftAddress, form, lines],
  );

  const scheduleOrders = useMemo(() => {
    if (!datesReady || !appliedStart || !appliedEnd || appliedStart > appliedEnd) return [];
    return orders
      .filter((order) => order.deliveryDate >= appliedStart && order.deliveryDate <= appliedEnd)
      .sort(
        (a, b) =>
          a.deliveryDate.localeCompare(b.deliveryDate) ||
          windowStart(a.deliveryWindow) - windowStart(b.deliveryWindow) ||
          a.contactName.localeCompare(b.contactName, "en-GB"),
      );
  }, [appliedEnd, appliedStart, datesReady, orders]);
  const prepOrders = useMemo(() => scheduleOrders.filter((order) => !isCanceledOrder(order)), [scheduleOrders]);
  const canceledInView = scheduleOrders.length - prepOrders.length;
  const tableOrders = showCanceled ? scheduleOrders : prepOrders;
  const bookingChips = useMemo(() => {
    if (!datesReady || !appliedStart || !appliedEnd || appliedStart > appliedEnd) {
      return { inRange: [] as string[], outside: [] as string[] };
    }
    const inRange: string[] = [];
    const outside: string[] = [];
    for (const date of bookingDates(orders, showCanceled)) {
      if (date >= appliedStart && date <= appliedEnd) inRange.push(date);
      else outside.push(date);
    }
    return { inRange, outside };
  }, [appliedEnd, appliedStart, datesReady, orders, showCanceled]);
  const tableItemCount = tableOrders.reduce((sum, order) => sum + orderItemCount(order), 0);
  const tableGuestCount = tableOrders.reduce((sum, order) => sum + orderGuestCount(order), 0);
  const dayPlans = useMemo(() => planDeliveryDays(prepOrders.map(toRouteOrder)), [prepOrders]);
  const slotClashes = useMemo(
    () => tightSlotClashes(orders.filter((order) => !isCanceledOrder(order)).map(toRouteOrder)),
    [orders],
  );
  const lowMarginItems = useMemo(() => {
    const rows: Array<{ id: string; name: string; margin: number }> = [];
    for (const item of websiteCatalog.items) {
      if (!item.visible) continue;
      const recipe =
        editableRecipes.find((entry) => entry.itemId === item.id) ??
        editableRecipes.find((entry) => entry.itemName.trim().toLowerCase() === item.name.trim().toLowerCase());
      if (!recipe) continue;
      const ingredientCost = recipe.lines.reduce((sum, line) => {
        const pack = catalogue.find((entry) => entry.id === line.catalogueId);
        if (!pack || pack.packSize <= 0) return sum;
        return sum + (line.quantity / pack.packSize) * pack.cost;
      }, 0);
      const boxCost = recipe.boxType.startsWith("cups-")
        ? (catalogue.find((entry) => entry.id === `box:${resolvedCupsBoxType(recipe.boxType)}`)?.cost ?? 0)
        : 0;
      const profit = notRegisteredItemProfit({
        catalogPrice: item.price,
        salePriceOverride: recipe.salePriceOverride,
        ingredientCost,
        boxCost,
        potCount: recipe.potCount,
        potUnitCost: potUnitCostFor(recipe, catalogue),
        coversUnits: recipe.coversUnits,
      });
      if (profit.marginPercent < 50) rows.push({ id: item.id, name: item.name, margin: profit.marginPercent });
    }
    return rows.sort((left, right) => left.margin - right.margin || left.name.localeCompare(right.name, "en-GB"));
  }, [catalogue, editableRecipes, websiteCatalog.items]);
  const warnedOrderIds = useMemo(() => {
    const byDate = new Map<string, typeof orders>();
    for (const order of orders) {
      if (order.orderStatus === "CANCELED") continue;
      const rows = byDate.get(order.deliveryDate) ?? [];
      rows.push(order);
      byDate.set(order.deliveryDate, rows);
    }
    const clashDates = new Set(slotClashes.map((clash) => clash.date));
    const ids = new Set<string>();
    for (const [date, rows] of byDate) {
      const suggested = driverSuggestion(
        rows.map((order) => ({
          fulfillment: order.fulfillment,
          deliveryWindow: order.deliveryWindow,
          lineItems: order.lineItems.map((line) => ({ quantity: line.quantity, unitPrice: line.unitPrice })),
        })),
        clashDates.has(date),
      ).suggested;
      if (!suggested) continue;
      for (const order of rows) ids.add(order.id);
    }
    return [...ids];
  }, [orders, slotClashes]);
  const routeKey = prepOrders.map((order) => `${order.id}:${order.deliveryWindow}:${order.deliveryAddress}`).join("|");

  useEffect(() => {
    const ticket = routeTicket.current + 1;
    routeTicket.current = ticket;
    const controller = new AbortController();
    const orders = prepOrders.map((order) => ({
      id: order.id,
      contactName: order.contactName,
      companyName: order.companyName,
      deliveryAddress: order.deliveryAddress,
      deliveryDate: order.deliveryDate,
      deliveryWindow: order.deliveryWindow,
      fulfillment: order.fulfillment,
    }));
    fetch("/api/delivery-advice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orders }),
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { source?: string; days?: Array<{ date?: string; summary?: string }> } | null) => {
        if (ticket !== routeTicket.current || !payload || payload.source !== "llm" || !Array.isArray(payload.days)) return;
        const notes: Record<string, string> = {};
        for (const day of payload.days) {
          if (day && typeof day.date === "string" && typeof day.summary === "string") notes[day.date] = day.summary;
        }
        setRouteNotes({ key: routeKey, notes });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [prepOrders, routeKey]);

  const prepRows = useMemo(() => aggregatePrep(prepOrders), [prepOrders]);
  const soloMinutes = useSoloMinutes();
  const dayLabour = useDayLabour();
  const bakeDays = useMemo(() => {
    if (!datesReady) return [];
    const dates = [...new Set(prepOrders.map((order) => order.deliveryDate))].sort();
    return dates.map((date) => {
      const dayOrders = prepOrders.filter((order) => order.deliveryDate === date);
      const lines = dayOrders.flatMap((order) =>
        order.lineItems.map((line) => {
          const recipe =
            editableRecipes.find((entry) => line.catalogItemId && entry.itemId === line.catalogItemId) ??
            editableRecipes.find((entry) => entry.itemName.trim().toLowerCase() === line.name.trim().toLowerCase());
          const catalogItem = websiteCatalog.items.find((item) => item.name.trim().toLowerCase() === line.name.trim().toLowerCase());
          const unitSale = recipe?.salePriceOverride ?? (line.unitPrice > 0 ? line.unitPrice : (catalogItem?.price ?? 0));
          return {
            orderId: order.id,
            name: line.name,
            catalogItemId: line.catalogItemId,
            quantity: line.quantity,
            unitSale,
          };
        }),
      );
      const settled = settleDayProfit(lines, editableRecipes, catalogue, bakeSettings);
      const prepLabour =
        Math.round(
          lines.reduce((sum, line) => {
            const recipe =
              editableRecipes.find((entry) => line.catalogItemId && entry.itemId === line.catalogItemId) ??
              editableRecipes.find((entry) => entry.itemName.trim().toLowerCase() === line.name.trim().toLowerCase());
            return sum + (recipe ? recipeLabourUnitCost(recipe) * line.quantity : 0);
          }, 0) * 100,
        ) / 100;
      const workload = planDayWorkloads({
        orders: dayOrders,
        recipes: editableRecipes,
        bakeSettings,
        soloMinutes,
        mileageRate: mileage.rate,
        mileOverrides: mileage.overrides,
      })[0];
      const fuelCost = workload?.mileageCost ?? 0;
      const people = settleDayPeople({
        hasActivity: dayOrders.length > 0,
        choice: dayLabour[date],
        orders: dayOrders.map((order) => ({
          fulfillment: order.fulfillment,
          deliveryWindow: order.deliveryWindow,
          lineItems: order.lineItems.map((line) => {
            const recipe =
              editableRecipes.find((entry) => line.catalogItemId && entry.itemId === line.catalogItemId) ??
              editableRecipes.find((entry) => entry.itemName.trim().toLowerCase() === line.name.trim().toLowerCase());
            const catalogItem = websiteCatalog.items.find((item) => item.name.trim().toLowerCase() === line.name.trim().toLowerCase());
            const unitSale = recipe?.salePriceOverride ?? (line.unitPrice > 0 ? line.unitPrice : (catalogItem?.price ?? 0));
            return { quantity: line.quantity, unitPrice: unitSale };
          }),
        })),
        clash: (dayPlans.find((plan) => plan.date === date)?.tightSlots.length ?? 0) >= 3,
        driverMinutes: workload?.deliveryMinutes ?? 0,
        mileageCost: fuelCost,
        isoDate: date,
        productionMinutes: workload?.productionMinutes ?? 0,
      });
      const foodWithoutLabour = Math.round((settled.foodCost - prepLabour) * 100) / 100;
      const directWithoutLabour = Math.round((foodWithoutLabour + settled.electricityCost + fuelCost) * 100) / 100;
      const direct = Math.round((directWithoutLabour + people.peopleCost) * 100) / 100;
      const profitWithoutLabour = Math.round((settled.salePrice - directWithoutLabour) * 100) / 100;
      const profit = Math.round((settled.salePrice - direct) * 100) / 100;
      const marginPercent = settled.salePrice > 0 ? Math.round((profit / settled.salePrice) * 1000) / 10 : 0;
      const net = Math.round((settled.salePrice / 1.2) * 100) / 100;
      return {
        date,
        orderCount: dayOrders.length,
        ...settled,
        ...people,
        foodWithoutLabour,
        profitWithoutLabour,
        fuelCost,
        chargedMiles: workload?.chargedMiles ?? 0,
        deliveryLabourCost: people.driverCost,
        extraStaffCost: people.extraStaffCost,
        productionMinutes: workload?.productionMinutes ?? 0,
        deliveryMinutes: workload?.deliveryMinutes ?? 0,
        deliveryNote: workload?.deliveryNote ?? "",
        routeMiles: dayPlans.find((plan) => plan.date === date)?.bookedMiles ?? 0,
        profit,
        marginPercent,
        registeredProfit: Math.round((net - direct) * 100) / 100,
      };
    });
  }, [bakeSettings, catalogue, datesReady, dayLabour, dayPlans, editableRecipes, mileage.overrides, mileage.rate, prepOrders, soloMinutes, websiteCatalog.items]);

  const deliveryKey = bakeDays.map((day) => `${day.date}:${day.deliveryMinutes}:${day.fuelCost}:${day.deliveryLabourCost}`).join("|");
  useEffect(() => {
    if (!deliveryKey) return;
    const controller = new AbortController();
    const days = bakeDays.map((day) => {
      const plan = dayPlans.find((entry) => entry.date === day.date);
      const tight = plan?.tightSlots ?? [];
      const areas = [...new Set(tight.map((stop) => stop.district).filter(Boolean))].slice(0, 6);
      return {
        date: day.date,
        routeMiles: day.routeMiles,
        miles: day.chargedMiles,
        drops: plan?.bookedSequence.length ?? 0,
        collections: plan?.collections.length ?? 0,
        tightDrops: tight.length,
        tightSpanMinutes: tight.length >= 2 ? Math.max(0, tight[tight.length - 1].minutes - tight[0].minutes) : 0,
        areas: areas.length > 0 ? areas : ["Silverdale"],
        productionMinutes: day.productionMinutes,
      };
    });
    fetch("/api/business-advisor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: "delivery-time", mileageRate: mileage.rate, soloMinutes, days }),
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { source?: string; days?: Array<{ date?: string; note?: string; totalMinutes?: number }> } | null) => {
        if (!payload || (payload.source !== "local" && payload.source !== "llm") || !Array.isArray(payload.days)) return;
        const notes: Record<string, string> = {};
        for (const day of payload.days) {
          if (!day || typeof day.date !== "string" || typeof day.note !== "string" || typeof day.totalMinutes !== "number") continue;
          const local = bakeDays.find((entry) => entry.date === day.date);
          if (!local || local.deliveryMinutes !== day.totalMinutes) continue;
          notes[day.date] = day.note;
        }
        setDeliveryNotes({ key: deliveryKey, source: payload.source, notes });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [bakeDays, dayPlans, deliveryKey, mileage.rate, soloMinutes]);

  const toggleOrderComplete = (order: UnifiedOrder) => {
    if (isCanceledOrder(order)) return;
    const draw = stockDrawForOrder(order, editableRecipes, catalogue);
    updateDeskEdits((edits) => {
      const done = Boolean(edits.completed[order.id]);
      const daySettled = Boolean(edits.settledDate[order.deliveryDate]);
      const deducted = Boolean(edits.stockSettled[order.id]);
      const stock = { ...edits.stock };
      const completed = { ...edits.completed };
      const stockSettled = { ...edits.stockSettled };
      const move = (sign: 1 | -1) => {
        for (const [key, amount] of Object.entries(draw)) {
          stock[key] = Math.round(((stock[key] ?? 0) + sign * amount) * 1000) / 1000;
        }
      };
      if (done) {
        delete completed[order.id];
        if (deducted && !daySettled) {
          move(1);
          delete stockSettled[order.id];
        }
      } else {
        completed[order.id] = true;
        if (!deducted) {
          move(-1);
          stockSettled[order.id] = true;
        }
      }
      return { ...edits, stock, completed, stockSettled };
    });
  };

  useEffect(() => {
    const run = () => {
      settleUsedStock({ orders, recipes: editableRecipes, catalogue, now: new Date() });
    };
    run();
    const timer = window.setInterval(run, 60_000);
    return () => window.clearInterval(timer);
  }, [catalogue, editableRecipes, orders]);

  function settleNow() {
    const result = settleUsedStock({
      orders,
      recipes: editableRecipes,
      catalogue,
      now: new Date(),
      manualToday: true,
    });
    setSettleNote(
      result.changed
        ? `Settled ${result.dates.map((date) => formatDate(date)).join(", ")}. ${result.deducted} ${result.deducted === 1 ? "order had stock deducted." : "orders had stock deducted."}`
        : "Those days are already settled. Stock was not deducted again.",
    );
  }

  const draftInvalid = Boolean(rangeStart && rangeEnd && rangeStart > rangeEnd);
  const pendingRange = datesReady && (rangeStart !== appliedStart || rangeEnd !== appliedEnd);
  const rangeInvalid = Boolean(datesReady && appliedStart && appliedEnd && appliedStart > appliedEnd);
  const rangedOrders = useMemo(
    () => (rangeInvalid ? [] : prepOrders),
    [prepOrders, rangeInvalid],
  );
  const liveMatrix = useMemo(() => recipesToMatrix(editableRecipes, catalogue), [catalogue, editableRecipes]);
  const ingredientModel = useMemo(
    () => aggregateIngredients(rangedOrders, liveMatrix, catalogue),
    [catalogue, liveMatrix, rangedOrders],
  );
  const stockedRows = useMemo(
    () => applyStock(ingredientModel.rows, stockOnHand),
    [ingredientModel.rows, stockOnHand],
  );
  const requiredStock = useMemo(
    () => Object.fromEntries(stockedRows.map((row) => [row.key, row.rawAmount])),
    [stockedRows],
  );
  const visibleStockRows = useMemo(() => {
    const needle = supplySearch.trim().toLowerCase();
    if (!needle) return stockedRows;
    return stockedRows.filter((row) => `${row.ingredient} ${row.packLabel}`.toLowerCase().includes(needle));
  }, [stockedRows, supplySearch]);
  const shoppingList = useMemo(() => toShoppingList(stockedRows), [stockedRows]);
  const restockList = useMemo(() => shoppingList.filter((item) => item.netToBuy > 0), [shoppingList]);
  const orderList = useMemo(
    () =>
      restockList
        .filter((item) => /morrison/i.test(item.supplier) && (!item.savedLink || item.shoppingUrl.includes("groceries.morrisons.com")))
        .map((item) => ({
          name: item.name,
          trolleyPacks: item.trolleyPacks,
          netToBuy: item.netToBuy,
          unit: item.requiredUnit,
          morrisonsUrl: item.shoppingUrl,
        })),
    [restockList],
  );
  const draftTotal = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
  const companyHistory = useMemo(
    () => (session?.companyName ? pastOrdersFor(session.companyName, historicalOrders) : []),
    [historicalOrders, session],
  );
  const recentHistory = useMemo(
    () => (session?.companyName ? recentPastOrders(session.companyName, historicalOrders) : []),
    [historicalOrders, session],
  );
  const menuTiers = useMemo(
    () => (session?.companyName ? buildMenuTiers(companyHistory, guestCount, catalog, menuTemplates) : null),
    [catalog, companyHistory, guestCount, menuTemplates, session],
  );
  const navGroups = session?.canAccessOpsTabs
    ? NAV_GROUPS
    : NAV_GROUPS.filter((group) => group.id === "corporate").map((group) => ({
        ...group,
        items: group.items.filter((item) => item.id === "portal"),
      }));
  const warningCount = useMemo(() => {
    if (!session?.canAccessOpsTabs) return 0;
    const prices = new Map(websiteCatalog.items.map((item) => [item.name.trim().toLowerCase(), item.price]));
    return buildDeskWarnings({
      orders,
      recipes: editableRecipes,
      catalogue,
      stock: stockOnHand,
      prices,
      todayIso: datesReady ? seededStart : "",
      bakeSettings,
      soloMinutes,
      mileageRate: mileage.rate,
      mileOverrides: mileage.overrides,
    }).warnings.length;
  }, [
    bakeSettings,
    catalogue,
    datesReady,
    editableRecipes,
    mileage.overrides,
    mileage.rate,
    orders,
    seededStart,
    session,
    soloMinutes,
    stockOnHand,
    websiteCatalog.items,
  ]);

  useEffect(() => {
    if (!openMenu) return;
    function onPointer(event: MouseEvent) {
      const target = event.target;
      if (target instanceof Node && navRef.current?.contains(target)) return;
      setOpenMenu(null);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenMenu(null);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [openMenu]);

  function openPage(id: TabId) {
    setTab(id);
    setOpenMenu(null);
  }

  function openBackend(pane: BackendPane) {
    setBackendPane(pane);
    setTab("backend");
    setOpenMenu(null);
  }

  function clientFacingName(companyName: string): string {
    const savedName = savedClients[companyKey(companyName)]?.companyName?.trim();
    return savedName || companyLabel(companyName);
  }

  function canonicalCompany(value: string): string {
    const key = companyKey(value);
    if (!key) return "";
    const account = accounts.find((entry) => companyKey(entry.companyName) === key);
    if (account) return account.companyName;
    const byDisplay = accounts.find((entry) => companyKey(savedClients[companyKey(entry.companyName)]?.companyName ?? "") === key);
    if (byDisplay) return byDisplay.companyName;
    const order = orders.find((entry) => companyKey(entry.companyName ?? "") === key);
    return order?.companyName ?? "";
  }

  function stableCompany(value: string): string {
    return openClient || canonicalCompany(value) || value.trim();
  }

  function applyClientDetails(name: string, mode: "replace" | "empty") {
    const canonical = canonicalCompany(name) || name.trim();
    const account = accounts.find((entry) => companyKey(entry.companyName) === companyKey(canonical));
    const details = mergeDetails(detailsFromOrders(canonical, orders), readClientPlaces()[companyKey(canonical)]);
    setForm((current) => {
      const replace = mode === "replace";
      const address = details.addresses[0];
      return {
        ...current,
        companyName: details.companyName?.trim() || companyLabel(canonical),
        contactName: replace || !current.contactName.trim() ? details.contactName || account?.contactName || current.contactName : current.contactName,
        contactEmail: replace || !current.contactEmail.trim() ? details.email || account?.email || current.contactEmail : current.contactEmail,
        contactPhone: replace || !current.contactPhone.trim() ? details.phone || current.contactPhone : current.contactPhone,
        poReference: replace || !current.poReference.trim() ? details.poReference || current.poReference : current.poReference,
        dietaryNotes: replace || !current.dietaryNotes.trim() ? details.dietaryNotes || current.dietaryNotes : current.dietaryNotes,
        addressLine: replace || !current.addressLine.trim() ? address?.line || current.addressLine : current.addressLine,
        city: replace || !current.city.trim() ? address?.city || current.city : current.city,
        postcode: replace || !current.postcode.trim() ? address?.postcode || account?.postcode || current.postcode : current.postcode,
      };
    });
    setAddingAddress(false);
  }

  function persistCompanyDetails(patch: Partial<CorporateForm> = {}) {
    const current = { ...form, ...patch };
    const company = stableCompany(current.companyName);
    if (!company) return;
    rememberClient(company, {
      contactName: current.contactName,
      email: current.contactEmail,
      phone: current.contactPhone,
      poReference: current.poReference,
      dietaryNotes: current.dietaryNotes,
    });
  }

  function saveAddedAddress() {
    const company = stableCompany(form.companyName);
    if (!company) {
      setFormError("Enter the company name before saving a delivery address.");
      return;
    }
    const parsed = splitDeliveryAddress(addressDraft);
    if (!parsed?.postcode) {
      setFormError("Enter a full delivery address, including the postcode.");
      return;
    }
    const address = { ...parsed, label: addressLabel.trim() || undefined };
    rememberClient(company, {
      contactName: form.contactName,
      email: form.contactEmail,
      phone: form.contactPhone,
      poReference: form.poReference,
      dietaryNotes: form.dietaryNotes,
      address,
    });
    setForm((current) => ({
      ...current,
      addressLine: address.line,
      city: address.city ?? "",
      postcode: address.postcode,
    }));
    setAddressDraft("");
    setAddressLabel("");
    setAddingAddress(false);
    setFormError("");
  }

  function catalogItemFor(item: { catalogItemId: string; name: string }): MenuItem | undefined {
    return catalog.find((entry) => entry.id === item.catalogItemId) ?? catalog.find((entry) => entry.name === item.name);
  }

  function draftFromHistory(item: HistoricalOrderLine | SuggestedLine, key: string): DraftLine {
    const catalogItem = catalogItemFor(item);
    const named = catalogItem?.priceVariants.find((variant) => variant.option === item.variant);
    const variant = named ?? catalogItem?.priceVariants[0];
    const carried = item.modifiers && Object.keys(item.modifiers).length > 0 ? item.modifiers : undefined;
    const modifiers = carried ?? (catalogItem ? defaultModifiers(catalogItem) : undefined);
    const usable = catalogItem && modifierChoiceError(catalogItem.modifierGroups, modifiers ?? {}) ? defaultModifiers(catalogItem) : modifiers;
    return {
      key,
      catalogItemId: catalogItem?.id ?? item.catalogItemId,
      name: catalogItem?.name ?? item.name,
      imageUrl: catalogItem?.imageUrl ?? item.imageUrl,
      variant: variant?.option ?? item.variant,
      quantity: item.quantity,
      unitPrice: variant?.price ?? item.unitPrice,
      modifiers: usable,
    };
  }

  function mergeDraftLines(incoming: DraftLine[]) {
    setLines((current) => {
      const next = [...current];
      for (const line of incoming) {
        const match = next.findIndex(
          (entry) =>
            entry.catalogItemId === line.catalogItemId &&
            entry.variant === line.variant &&
            modifierText(entry.modifiers) === modifierText(line.modifiers) &&
            (entry.specialInstructions ?? "") === (line.specialInstructions ?? ""),
        );
        if (match >= 0) next[match] = { ...next[match], quantity: Math.min(99, next[match].quantity + line.quantity) };
        else next.push(line);
      }
      return next;
    });
  }

  function enterSession(next: PortalSession) {
    setSession(next);
    setLoginError("");
    setStaffError("");
    setLines([]);
    setNotice("");
    setFormError("");
    setTab(next.canAccessOpsTabs ? "home" : "portal");
    if (next.companyName) applyClientDetails(next.companyName, "replace");
    else setForm((current) => ({ ...current, companyName: "" }));
    if (next.canAccessOpsTabs) void refreshReadonlyWix();
  }

  async function refreshReadonlyWix() {
    setWixSyncPending(true);
    try {
      const response = await fetch("/api/wix-readonly-sync", { method: "POST" });
      const payload = (await response.json()) as ReadonlyPullResult;
      if (payload.pulled && Array.isArray(payload.orders) && payload.orders.length > 0) {
        setOrders((current) => mergePulledWixOrders(current, payload.orders));
      }
      setWixSyncNote(payload.reason || "The saved snapshot stays in place. No request was sent to Wix.");
    } catch {
      setWixSyncNote("Wix could not be reached. The saved snapshot stays in place. No write was sent.");
    } finally {
      setWixSyncPending(false);
    }
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = openPortalSession(accounts, loginCompany, loginUsername, loginPassword);
    if (!next) {
      setLoginError("That company, username, and password do not match a local account.");
      return;
    }
    enterSession(next);
  }

  function signInStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = openPortalSession(accounts, "", SARAH_SCONE_NAME, staffPassword);
    if (!next?.canAccessOpsTabs) {
      setStaffError("That password does not match Sarah Scone.");
      return;
    }
    enterSession(next);
  }

  function registerCompany(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = registerLocalCompany(registerForm);
    if (!result.account) {
      setLoginError(result.error);
      return;
    }
    const next = openPortalSession([result.account, ...accounts], result.account.companyName, result.account.username, result.account.password);
    if (!next) {
      setLoginError("The company was saved, but sign-in did not open.");
      return;
    }
    setLoginCompany(result.account.companyName);
    setLoginUsername(result.account.username);
    setLoginPassword("");
    setRegistering(false);
    enterSession(next);
    if (result.generatedPassword) {
      setNotice(`Signed in as ${companyLabel(result.account.companyName)}. The saved passcode for the next sign-in is welcome1. It stays in this browser.`);
    }
  }

  function signOut() {
    setSession(null);
    setAdminLogin(false);
    setRegistering(false);
    setTab("portal");
    setLines([]);
    setNotice("");
    setFormError("");
    setForm((current) => ({ ...current, companyName: "" }));
  }

  function orderAgain(order: HistoricalCorporateOrder) {
    mergeDraftLines(order.lineItems.map((item, index) => draftFromHistory(item, `${order.id}-${index}-${Date.now()}`)));
    setFormError("");
    setNotice(`Added ${order.id} to this order. Use Change options on a basket line to pick flavours or fillings. Nothing was sent to Wix.`);
  }

  function reuseHistoryLine(item: HistoricalOrderLine, key: string) {
    const draft = draftFromHistory(item, `${key}-${Date.now()}`);
    const menuItem = catalogItemFor(draft);
    if (menuItem && needsCustomize(menuItem)) {
      setLineEditKey(null);
      setMenuEdit(null);
      setModalError("");
      setModalItem(menuItem);
      setModalDraft({
        variant: draft.variant && menuItem.priceVariants.some((variant) => variant.option === draft.variant) ? draft.variant : menuItem.priceVariants[0]?.option ?? "",
        modifiers: { ...defaultModifiers(menuItem), ...(draft.modifiers ?? {}) },
        quantity: draft.quantity,
        note: "",
      });
      return;
    }
    mergeDraftLines([draft]);
    setFormError("");
    setNotice(`Added ${draft.name} to this order. Nothing was sent to Wix.`);
  }

  function draftKey(tierId: string): string {
    return `${guestCount}:${tierId}`;
  }

  function linesFor(tier: MenuTierOption): SuggestedLine[] {
    return menuDrafts[draftKey(tier.id)] ?? tier.lines;
  }

  function addMenuLine(tier: MenuTierOption) {
    const name = linePick[tier.id] ?? "";
    const item = catalog.find((entry) => entry.name === name);
    if (!item) return;
    const variant = [...item.priceVariants].sort((a, b) => a.price - b.price)[0];
    if (!variant) return;
    setMenuDrafts((current) => {
      const base = current[draftKey(tier.id)] ?? tier.lines;
      const existing = base.find((line) => line.name === item.name);
      const next = existing
        ? base.map((line) => (line.name === item.name ? { ...line, quantity: Math.min(99, line.quantity + 1) } : line))
        : [
            ...base,
            {
              catalogItemId: item.id,
              name: item.name,
              category: item.category,
              imageUrl: item.imageUrl,
              variant: variant.option,
              quantity: 1,
              unitPrice: variant.price,
              reason: "Added as an extra line.",
            },
          ];
      return { ...current, [draftKey(tier.id)]: next };
    });
  }

  function saveTierAs(tier: MenuTierOption) {
    const lines = linesFor(tier);
    if (lines.length === 0) return;
    const name = nextSavedMenuName(tier.label, guestCount, savedMenus);
    const savedLines: SavedMenuLine[] = lines.map((line) => ({
      name: line.name,
      quantity: line.quantity,
      catalogItemId: line.catalogItemId,
      unitPrice: line.unitPrice,
    }));
    saveSavedMenu({
      id: `${tier.id}-${guestCount}-${Date.now()}`,
      name,
      tier: tier.id,
      covers: guestCount,
      lines: savedLines,
    });
    setMenuSavedNote(`Saved as ${name}.`);
  }

  function addTier(tier: MenuTierOption) {
    const picked = linesFor(tier);
    if (!menuTiers || picked.length === 0) return;
    mergeDraftLines(picked.map((item, index) => draftFromHistory(item, `tier-${tier.id}-${menuTiers.headcount}-${index}-${Date.now()}`)));
    setFormError("");
    setNotice(`Added the ${tier.label} menu for ${menuTiers.headcount} people to this order. Invoice Later is unchanged. Nothing was sent to Wix.`);
  }

  function openSuggestedLine(tier: MenuTierOption, index: number) {
    const line = linesFor(tier)[index];
    const menuItem = line ? catalogItemFor(line) : undefined;
    if (!line || !menuItem) return;
    setMenuEdit({ tierId: tier.id, index });
    setLineEditKey(null);
    setModalError("");
    setModalItem(menuItem);
    setModalDraft({
      variant: line.variant && menuItem.priceVariants.some((variant) => variant.option === line.variant) ? line.variant : menuItem.priceVariants[0]?.option ?? "",
      modifiers: { ...defaultModifiers(menuItem), ...(line.modifiers ?? {}) },
      quantity: line.quantity,
      note: "",
    });
  }

  function keepDraftEnd(current: string | null): string {
    return current ?? seededEnd;
  }

  function keepDraftStart(current: string | null): string {
    return current ?? seededStart;
  }

  function openPendingInvoice(orderId: string) {
    setPendingInvoiceId(orderId);
    openBackend("invoices");
    window.setTimeout(() => document.getElementById("live-invoice")?.scrollIntoView({ block: "start" }), 50);
  }

  function inspectClient(name: string) {
    const account = accounts.find((entry) => entry.companyName.toLowerCase() === name.trim().toLowerCase());
    const canonical = account?.companyName ?? name;
    setOpenClient(canonical);
    applyClientDetails(canonical, "replace");
    setTab("portal");
    window.setTimeout(() => document.getElementById("client-file")?.scrollIntoView({ block: "start" }), 50);
  }

  function blankAddressRow(): { key: string; label: string; line: string; city: string; postcode: string } {
    return { key: `addr-${Date.now().toString(36)}-${customerAddresses.length}`, label: "", line: "", city: "", postcode: "" };
  }

  function openCustomerEditor(mode: "edit" | "new") {
    setCustomerError("");
    const editMode = mode === "edit" && Boolean(openClient);
    setCustomerMode(editMode ? "edit" : "new");
    if (!editMode) {
      setCustomerDraft({ companyName: "", contactName: "", email: "", phone: "" });
      setCustomerAddresses([{ key: "addr-new", label: "", line: "", city: "", postcode: "" }]);
      setCustomerEditorOpen(true);
      return;
    }
    const details = mergeDetails(detailsFromOrders(openClient, orders), readClientPlaces()[companyKey(openClient)]);
    setCustomerDraft({
      companyName: clientFacingName(openClient),
      contactName: details.contactName,
      email: details.email,
      phone: details.phone,
    });
    const rows = details.addresses.map((address, index) => ({
      key: `addr-${index}-${address.postcode}`,
      label: address.label ?? "",
      line: address.line,
      city: address.city ?? "",
      postcode: address.postcode,
    }));
    setCustomerAddresses(rows.length > 0 ? rows : [{ key: "addr-edit", label: "", line: "", city: "", postcode: "" }]);
    setCustomerEditorOpen(true);
  }

  function saveCustomerEditor() {
    const companyName = customerDraft.companyName.trim();
    const contactName = customerDraft.contactName.trim();
    const email = customerDraft.email.trim();
    const phone = customerDraft.phone.trim();
    if (!companyName) {
      setCustomerError("Enter the company name.");
      return;
    }
    if (!contactName) {
      setCustomerError("Enter a contact name.");
      return;
    }
    if (!email.includes("@") || !email.includes(".")) {
      setCustomerError("Enter an accounts payable email.");
      return;
    }
    if (!phone) {
      setCustomerError("Enter a contact phone.");
      return;
    }
    const addresses: ClientAddress[] = [];
    for (const row of customerAddresses) {
      const line = row.line.trim();
      const city = row.city.trim();
      const postcode = row.postcode.trim().toUpperCase();
      const label = row.label.trim();
      if (!line && !city && !postcode && !label) continue;
      if (!line || !postcode) {
        setCustomerError("Each delivery address needs a street and a postcode.");
        return;
      }
      addresses.push({ line, city, postcode, country: "GB", label: label || undefined });
    }
    if (addresses.length === 0) {
      setCustomerError("Enter at least one delivery address with a postcode.");
      return;
    }
    const places = readClientPlaces();
    const nameTaken = (stable: string) => accounts.some((account) => {
      if (companyKey(account.companyName) === companyKey(stable)) return false;
      const savedName = places[companyKey(account.companyName)]?.companyName?.trim() || companyLabel(account.companyName);
      return companyKey(account.companyName) === companyKey(companyName) || savedName.toLowerCase() === companyName.toLowerCase();
    });
    if (customerMode === "new") {
      if (nameTaken("")) {
        setCustomerError("That company is already on this browser.");
        return;
      }
      const result = registerLocalCompany({
        companyName,
        contactName,
        email,
        area: addresses[0]?.city ?? "",
        postcode: addresses[0]?.postcode ?? "",
        username: "",
        password: "",
      });
      if (!result.account) {
        setCustomerError(result.error);
        return;
      }
      saveCustomerProfile(result.account.companyName, { companyName, contactName, email, phone, addresses });
      setOpenClient(result.account.companyName);
      applyClientDetails(result.account.companyName, "replace");
      setCustomerEditorOpen(false);
      setCustomerError("");
      setNotice(`Saved ${companyName}. It is selected for the next order. Nothing was sent to Wix.`);
      return;
    }
    if (!openClient) {
      setCustomerError("Choose a client before saving edits.");
      return;
    }
    if (nameTaken(openClient)) {
      setCustomerError("That company is already on this browser.");
      return;
    }
    saveCustomerProfile(openClient, { companyName, contactName, email, phone, addresses });
    applyClientDetails(openClient, "replace");
    setCustomerEditorOpen(false);
    setCustomerError("");
    setNotice(`Saved ${companyName}. The order form and delivery addresses are using these details. Nothing was sent to Wix.`);
  }

  async function takeReceiptPhoto(file: File) {
    setReceiptNote("Reading the receipt.");
    openBackend("receipts");
    try {
      setReceiptNote(await captureReceipt(file));
    } catch {
      setReceiptNote("The photo could not be saved. Try Scan a receipt again.");
    }
    window.setTimeout(() => document.getElementById("receipt-scanner")?.scrollIntoView({ block: "start" }), 50);
  }

  function openBookedOrder(order: { id: string; deliveryDate: string }) {
    setDraftTouched(true);
    setAppliedTouched(true);
    setDraftPreset(null);
    setChosenPreset(null);
    setDraftStart(order.deliveryDate);
    setDraftEnd(order.deliveryDate);
    setChosenStart(order.deliveryDate);
    setChosenEnd(order.deliveryDate);
    setShowOutsideDates(false);
    setOpenOrderId(order.id);
    setTab("schedule");
    window.setTimeout(() => document.getElementById(`order-${order.id}`)?.scrollIntoView({ block: "center" }), 50);
  }

  function showBookingDate(date: string) {
    setDraftTouched(true);
    setDraftPreset(null);
    setDraftStart(date);
    setDraftEnd(date);
  }

  function changeRangeStart(value: string) {
    setDraftTouched(true);
    setDraftPreset(null);
    setDraftStart(value);
    setDraftEnd(keepDraftEnd);
  }

  function changeRangeEnd(value: string) {
    setDraftTouched(true);
    setDraftPreset(null);
    setDraftEnd(value);
    setDraftStart(keepDraftStart);
  }

  function applyToday() {
    const today = londonTodayIso();
    setDraftTouched(true);
    setDraftPreset("today");
    setDraftStart(today);
    setDraftEnd(today);
  }

  function applyNextFourDays() {
    const today = londonTodayIso();
    setDraftTouched(true);
    setDraftPreset("next4");
    setDraftStart(today);
    setDraftEnd(addIsoDays(today, 3));
  }

  function commitRange() {
    if (!rangeStart || !rangeEnd || rangeStart > rangeEnd) return;
    setAppliedTouched(true);
    setChosenStart(rangeStart);
    setChosenEnd(rangeEnd);
    setChosenPreset(shownDraftPreset);
    setShowOutsideDates(false);
  }

  function updateForm<K extends keyof CorporateForm>(key: K, value: CorporateForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function closeModal() {
    setModalItem(null);
    setModalError("");
    setLineEditKey(null);
    setMenuEdit(null);
  }

  function openItem(item: MenuItem, quantity = 1) {
    setLineEditKey(null);
    setMenuEdit(null);
    setModalItem(item);
    setModalError("");
    setModalDraft({
      variant: item.priceVariants[0]?.option ?? "",
      modifiers: defaultModifiers(item),
      quantity: Math.min(99, Math.max(1, Math.floor(quantity) || 1)),
      note: "",
    });
  }

  function openBasketLine(line: DraftLine) {
    const item = catalogItemFor(line);
    if (!item) return;
    setLineEditKey(line.key);
    setMenuEdit(null);
    setModalError("");
    setModalItem(item);
    setModalDraft({
      variant: line.variant && item.priceVariants.some((variant) => variant.option === line.variant) ? line.variant : item.priceVariants[0]?.option ?? "",
      modifiers: { ...defaultModifiers(item), ...(line.modifiers ?? {}) },
      quantity: line.quantity,
      note: line.specialInstructions ?? "",
    });
  }

  function toggleModifier(groupName: string, option: string, max: number) {
    setModalDraft((current) => {
      const selected = splitModifierChoice(current.modifiers[groupName]);
      const next = selected.includes(option)
        ? selected.filter((entry) => entry !== option)
        : selected.length >= max
          ? selected
          : [...selected, option];
      return { ...current, modifiers: { ...current.modifiers, [groupName]: joinModifierChoice(next) } };
    });
    setModalError("");
  }

  function addModalItem() {
    if (!modalItem || !modalVariant) return;
    const choiceProblem = modifierChoiceError(modalItem.modifierGroups, modalDraft.modifiers);
    if (choiceProblem) {
      setModalError(choiceProblem);
      return;
    }
    const quantity = Math.min(99, Math.max(1, Math.floor(modalDraft.quantity) || 1));
    const modifiers = Object.fromEntries(
      Object.entries(modalDraft.modifiers).filter(([, value]) => value.trim()),
    );
    const note = modalDraft.note.trim();
    if (menuEdit && menuTiers) {
      const tier = menuTiers.tiers.find((entry) => entry.id === menuEdit.tierId);
      if (tier) {
        setMenuDrafts((current) => {
          const base = current[draftKey(menuEdit.tierId)] ?? tier.lines;
          if (!base[menuEdit.index]) return current;
          const next = base.map((line, index) =>
            index === menuEdit.index
              ? { ...line, variant: modalVariant.option, quantity, unitPrice: modalVariant.price, modifiers }
              : line,
          );
          return { ...current, [draftKey(menuEdit.tierId)]: next };
        });
      }
      closeModal();
      setFormError("");
      return;
    }
    if (lineEditKey) {
      setLines((current) =>
        current.map((line) =>
          line.key === lineEditKey
            ? {
                ...line,
                variant: modalVariant.option,
                quantity,
                unitPrice: modalVariant.price,
                modifiers,
                specialInstructions: note || undefined,
              }
            : line,
        ),
      );
      closeModal();
      setFormError("");
      return;
    }
    setLines((current) => {
      const match = current.findIndex(
        (line) =>
          line.catalogItemId === modalItem.id &&
          line.variant === modalVariant.option &&
          modifierText(line.modifiers) === modifierText(modifiers) &&
          (line.specialInstructions ?? "") === note,
      );
      if (match >= 0) {
        const next = [...current];
        next[match] = { ...next[match], quantity: Math.min(99, next[match].quantity + quantity) };
        return next;
      }
      return [
        ...current,
        {
          key: `${modalItem.id}-${modalVariant.option}-${Date.now()}`,
          catalogItemId: modalItem.id,
          name: modalItem.name,
          imageUrl: modalItem.imageUrl,
          variant: modalVariant.option,
          quantity,
          unitPrice: modalVariant.price,
          modifiers,
          specialInstructions: note || undefined,
        },
      ];
    });
    closeModal();
    setFormError("");
  }

  function setLineQuantity(key: string, quantity: number) {
    setLines((current) =>
      current.flatMap((line) => {
        if (line.key !== key) return [line];
        if (quantity < 1) return [];
        return [{ ...line, quantity: Math.min(99, quantity) }];
      }),
    );
  }

  function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;

    if (!form.companyName.trim() || !form.contactName.trim() || !form.contactEmail.trim()) {
      setFormError("Company name, contact name, and accounts email are required.");
      return;
    }
    if (!form.contactEmail.includes("@")) {
      setFormError("Enter an accounts email that includes @.");
      return;
    }
    if (!form.contactPhone.trim() || !form.deliveryDate) {
      setFormError("Phone and a date are required.");
      return;
    }
    if (form.fulfillment === "DELIVERY" && (!form.addressLine.trim() || !form.postcode.trim())) {
      setFormError("Choose a delivery address.");
      return;
    }
    if (!form.deliveryWindow.trim()) {
      setFormError(form.fulfillment === "COLLECTION" ? "Choose a collection time." : "Choose a delivery window.");
      return;
    }
    if (lines.length === 0) {
      setFormError("Add at least one item before saving the order.");
      return;
    }
    const choiceProblem = lines
      .map((line) => {
        const item = catalogItemFor(line);
        return item ? modifierChoiceError(item.modifierGroups, line.modifiers ?? {}) : "";
      })
      .find(Boolean);
    if (choiceProblem) {
      setFormError(choiceProblem);
      return;
    }

    const order: UnifiedOrder = normalizeLocalOrder({
      ...draftOrder,
      id: linkedBookingId || `CORP-${Date.now().toString(36).toUpperCase()}`,
      companyName: form.companyName.trim(),
      contactName: form.contactName.trim(),
      syncHold: true,
    });

    submitting.current = true;
    saveCorporateSubmission(order);
    submitting.current = false;

    if (linkedBookingId) {
      const lineNote = order.lineItems.map((line) => `${line.quantity} ${line.name}`).join("\n");
      void syncBookingLines(linkedBookingId, lineNote);
      setLinkedBookingId("");
    }
    rememberClient(stableCompany(order.companyName ?? form.companyName), {
      contactName: form.contactName,
      email: form.contactEmail,
      phone: form.contactPhone,
      poReference: form.poReference,
      dietaryNotes: form.dietaryNotes,
      address: form.fulfillment === "DELIVERY" ? { line: form.addressLine, city: form.city, postcode: form.postcode, country: "GB" } : null,
    });
    setLines([]);
    setFormError("");
    setNotice(
      `Order ${order.id} is saved for Sarah as invoice later. She confirms it on Corporate orders before any Wix step. Nothing was sent to Wix.`,
    );
  }

  function confirmCorporateOrder(id: string) {
    const order = confirmCorporateSubmission(id);
    if (!order) return;
    setOrders((current) => [...current.filter((entry) => entry.id !== order.id), order]);
    setDraftTouched(true);
    setAppliedTouched(true);
    setDraftStart((current) => widenDate(current ?? seededStart, order.deliveryDate, "start"));
    setDraftEnd((current) => widenDate(current ?? seededEnd, order.deliveryDate, "end"));
    setChosenStart((current) => widenDate(current ?? seededStart, order.deliveryDate, "start"));
    setChosenEnd((current) => widenDate(current ?? seededEnd, order.deliveryDate, "end"));
    setReviewNote(`Order ${order.id} is confirmed for ${formatDate(order.deliveryDate)}. It is on the schedule. Commit to Wix stays locked until you choose it.`);
  }

  function historicalAsOrder(order: HistoricalCorporateOrder): UnifiedOrder {
    return {
      id: order.id,
      source: "CORPORATE_PORTAL",
      companyName: order.companyName,
      contactName: order.companyName,
      contactEmail: "",
      contactPhone: "",
      deliveryAddress: "",
      deliveryDate: order.deliveryDate,
      deliveryWindow: "Saved history",
      paymentStatus: "NOT_PAID",
      fulfillment: "DELIVERY",
      syncHold: true,
      lineItems: order.lineItems.map((line) => ({
        catalogItemId: line.catalogItemId,
        name: line.name,
        variant: line.variant,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        modifiers: line.modifiers,
      })),
    };
  }

  function commitCorporateOrder(id: string) {
    const entry = corporateSubmissions.find((row) => row.order.id === id);
    if (entry && entry.review !== "confirmed") {
      setReviewNote(`Confirm ${id} before Commit to Wix. Nothing was sent to Wix.`);
      return;
    }
    const booked = orders.find((order) => order.id === id);
    const historical = historicalOrders.find((order) => order.id === id);
    const order = entry?.order ?? booked ?? (historical ? historicalAsOrder(historical) : null);
    if (!order) {
      setReviewNote(`Order ${id} stays on the desk. Nothing was sent to Wix.`);
      return;
    }
    const note = entry?.wixHoldNote || orderMarkFor(id)?.wixNote || "";
    if (wixCommitState(note) === "held") {
      setReviewNote(`Order ${id} is already committed in test mode. Nothing was sent to Wix.`);
      return;
    }
    const pushed = pushCorporateOrderToWix(order);
    if (entry) noteCorporateWixHold(id, pushed.reason);
    else saveOrderMark(id, { wixNote: pushed.reason });
    setReviewNote(`${pushed.reason} Order ${id} was not sent to Wix.`);
  }

  function rememberSupplierOrder(items: ShoppingListItem[]): string {
    const groups = new Map<string, SupplierOrderLine[]>();
    for (const item of items) {
      if (!(item.netToBuy > 0)) continue;
      const match = catalogue.find((entry) => `${entry.name}|${entry.packLabel}` === item.stockKey);
      const packSize = match && match.packSize > 0 ? match.packSize : 0;
      const quantity = item.trolleyPacks > 0 && packSize > 0
        ? Math.round(item.trolleyPacks * packSize * 1000) / 1000
        : item.netToBuy;
      const supplier = item.supplier || "Other supplier";
      const lines = groups.get(supplier) ?? [];
      lines.push({
        stockKey: item.stockKey,
        name: item.name,
        unit: item.requiredUnit,
        quantity,
        packs: item.trolleyPacks,
      });
      groups.set(supplier, lines);
    }
    return recordSupplierOrders([...groups.entries()].map(([supplier, lines]) => ({ supplier, lines })));
  }

  function confirmSupplierArrived(id: string) {
    const arrived = markSupplierOrderArrived(id);
    if (!arrived) {
      setOrderNote("That supplier order is already marked arrived. Stock was not added again.");
      return;
    }
    setStockOnHand((current) => {
      const next = { ...current };
      for (const line of arrived.lines) {
        next[line.stockKey] = Math.round(((next[line.stockKey] ?? 0) + line.quantity) * 1000) / 1000;
      }
      return next;
    });
    setOrderNote(`Confirmed arrived from ${arrived.supplier}. Stock counts increased. This order will not add stock again.`);
  }

  function printSection(target: PrintTarget) {
    document.body.dataset.print = target;
    window.print();
  }

  async function copyShoppingList() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(shoppingListExport(restockList), null, 2));
      setCopied(true);
      setCopyError("");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError("Clipboard was blocked. Select the JSON below and copy it by hand.");
    }
  }

  function downloadShoppingList() {
    const blob = new Blob([JSON.stringify(shoppingListExport(restockList), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "shopping-list.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function orderFromMorrisons() {
    if (orderList.length === 0) {
      setCopyError("No Morrisons lines need buying. Other suppliers stay on the complete shopping list.");
      setOrderNote("");
      return;
    }
    const text = JSON.stringify(orderList, null, 2);
    const opened = window.open("https://groceries.morrisons.com/", "_blank");
    if (opened) opened.opener = null;
    try {
      await navigator.clipboard.writeText(text);
      setCopyError("");
    } catch {
      setCopyError("Clipboard was blocked. The helper can still load this list from the ops desk, or you can copy the JSON below.");
    }
    try {
      await fetch("/api/shopping-list", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: text,
      });
    } catch {
      /* The clipboard copy still lets the Morrisons helper load the list. */
    }
    const saved = rememberSupplierOrder(restockList.filter((item) => /morrison/i.test(item.supplier)));
    setOrderNote(
      `Morrisons should be open in a new tab. Sign in there if Chrome asks, then click Load from Clipboard in the helper. If no tab appeared, allow pop-ups and click again. ${saved}`,
    );
  }

  async function copyUserscript() {
    try {
      const response = await fetch("/api/morrisons-userscript");
      if (!response.ok) throw new Error("missing");
      await navigator.clipboard.writeText(await response.text());
      setScriptCopied(true);
      setCopyError("");
      window.setTimeout(() => setScriptCopied(false), 2000);
    } catch {
      setCopyError("Could not copy the userscript. Open scripts/morrisons-trolley-helper.user.js and copy it by hand.");
    }
  }

  const staff = Boolean(session?.canAccessOpsTabs);
  const menuPrices = new Map(websiteCatalog.items.map((item) => [item.name.trim().toLowerCase(), item.price]));
  const quietDates = datesReady
    ? [0, 1, 2, 3, 4, 5, 6]
        .map((offset) => addIsoDays(seededStart, offset))
        .filter((date) => !orders.some((order) => order.deliveryDate === date && order.orderStatus !== "CANCELED"))
        .slice(0, 3)
    : [];
  const deskWarnings = useMemo(() => {
    if (!staff) return [];
    const prices = new Map(websiteCatalog.items.map((item) => [item.name.trim().toLowerCase(), item.price]));
    return buildDeskWarnings({
      orders,
      recipes: editableRecipes,
      catalogue,
      stock: stockOnHand,
      prices,
      todayIso: datesReady ? seededStart : "",
      bakeSettings,
      soloMinutes,
      mileageRate: mileage.rate,
      mileOverrides: mileage.overrides,
      dayLabour,
    }).warnings;
  }, [bakeSettings, catalogue, datesReady, dayLabour, editableRecipes, mileage.overrides, mileage.rate, orders, seededStart, soloMinutes, staff, stockOnHand, websiteCatalog.items]);
  const warningLines = useMemo(
    () => deskWarnings.map((warning) => `${warning.title}. ${warning.detail}`),
    [deskWarnings],
  );

  function addPlainItem(item: MenuItem, quantity: number) {
    const variant = item.priceVariants[0];
    const qty = Math.min(99, Math.max(1, Math.floor(quantity) || 1));
    if (!variant) return;
    setLines((current) => [
      ...current,
      {
        key: `${item.id}-plain-${current.length + 1}`,
        catalogItemId: item.id,
        name: item.name,
        imageUrl: item.imageUrl,
        variant: variant.option,
        quantity: qty,
        unitPrice: variant.price,
        modifiers: defaultModifiers(item),
      },
    ]);
    setFormError("");
  }

  function openSupplierLinks() {
    const links = restockList.map((item) => item.shoppingUrl).filter(Boolean);
    if (links.length === 0) {
      setCopyError("Nothing needs buying in this range.");
      return;
    }
    const text = links.join("\n");
    let blocked = 0;
    for (const link of links.slice(0, 8)) {
      const opened = window.open(link, "_blank");
      if (opened) opened.opener = null;
      else blocked += 1;
    }
    void navigator.clipboard.writeText(text).catch(() => {
      setCopyError("Clipboard was blocked. The links are still listed on each row.");
    });
    const saved = rememberSupplierOrder(restockList);
    setOrderNote(
      blocked > 0
        ? `${blocked} tabs were blocked. Allow pop-ups for this site, or use the copied list and open each row link. ${saved}`
        : `Opened the supplier links that the browser allowed. The full link list is on the clipboard. ${saved}`,
    );
  }

  return (
    <div className={`scheme-light min-h-full flex-1 bg-[#f3eadc] text-[#2c241c] ${staff ? "lg:pl-64" : ""}`} suppressHydrationWarning>
      {staff ? (
        <aside className="no-print border-b border-[#e4d5c3] bg-[#fffaf3] lg:fixed lg:inset-y-0 lg:left-0 lg:w-64 lg:border-r lg:border-b-0">
          <div className="px-4 py-4">
            <p className="text-xs font-semibold tracking-[0.16em] text-[#7d3044] uppercase">Scone Tea Party Ltd</p>
            <p className="text-sm font-semibold">Sarah&apos;s desk</p>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-2 pb-3 lg:block lg:space-y-1 lg:px-2" aria-label="Desk pages">
            {STAFF_LINKS.slice(0, 2).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`rounded-md px-3 py-2 text-left text-sm font-semibold ${tab === item.id ? "bg-[#7d3044] text-white" : "text-[#2c241c] hover:bg-[#f3eadc]"}`}
                onClick={() => openPage(item.id)}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              className={`rounded-md px-3 py-2 text-left text-sm font-semibold ${tab === "corporate-orders" ? "bg-[#7d3044] text-white" : "text-[#2c241c] hover:bg-[#f3eadc]"}`}
              onClick={() => openPage("corporate-orders")}
            >
              {`Corporate orders${corporateSubmissions.some((entry) => entry.review === "submitted") ? ` (${corporateSubmissions.filter((entry) => entry.review === "submitted").length})` : ""}`}
            </button>
            {STAFF_LINKS.slice(2, 4).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`rounded-md px-3 py-2 text-left text-sm font-semibold ${tab === item.id ? "bg-[#7d3044] text-white" : "text-[#2c241c] hover:bg-[#f3eadc]"}`}
                onClick={() => openPage(item.id)}
              >
                {item.label}
                {item.id === "warnings" && warningCount > 0 ? ` (${warningCount})` : ""}
              </button>
            ))}
            <p className="px-3 pt-4 pb-1 text-xs font-semibold tracking-[0.12em] text-[#7d3044] uppercase">Ordering and shopping lists</p>
            <button
              type="button"
              className={`rounded-md px-3 py-2 text-left text-sm font-semibold ${tab === "ingredients" ? "bg-[#7d3044] text-white" : "text-[#2c241c] hover:bg-[#f3eadc]"}`}
              onClick={() => openPage("ingredients")}
            >
              Ingredients
            </button>
            <button
              type="button"
              className={`rounded-md px-3 py-2 text-left text-sm font-semibold ${tab === "trolley" ? "bg-[#7d3044] text-white" : "text-[#2c241c] hover:bg-[#f3eadc]"}`}
              onClick={() => openPage("trolley")}
            >
              Complete shopping list
            </button>
            <button
              type="button"
              className={`rounded-md px-3 py-2 text-left text-sm font-semibold ${tab === "cups" ? "bg-[#7d3044] text-white" : "text-[#2c241c] hover:bg-[#f3eadc]"}`}
              onClick={() => openPage("cups")}
            >
              Cups Direct
            </button>
            <button
              type="button"
              className={`rounded-md px-3 py-2 text-left text-sm font-semibold ${tab === "add-supplier" ? "bg-[#7d3044] text-white" : "text-[#2c241c] hover:bg-[#f3eadc]"}`}
              onClick={() => openPage("add-supplier")}
            >
              Add new supplier
            </button>
            {supplierNames(savedSuppliers).map((name) => (
              <button
                key={name}
                type="button"
                className={`rounded-md px-3 py-2 text-left text-sm font-semibold ${tab === "supplier" && supplierPage === name ? "bg-[#7d3044] text-white" : "text-[#2c241c] hover:bg-[#f3eadc]"}`}
                onClick={() => {
                  setSupplierPage(name);
                  openPage("supplier");
                }}
              >
                {name}
              </button>
            ))}
            {STAFF_LINKS.slice(4).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`rounded-md px-3 py-2 text-left text-sm font-semibold ${tab === item.id ? "bg-[#7d3044] text-white" : "text-[#2c241c] hover:bg-[#f3eadc]"}`}
                onClick={() => openPage(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </aside>
      ) : null}
      <p className="no-print bg-[#7d3044] px-4 py-2 text-center text-sm font-semibold text-white">
        {`Private read-only test deployment. Menus, pictures, and orders come from the saved snapshot. This site does not change the live Wix site.`}
      </p>
      <header className="no-print border-b border-[#e4d5c3] bg-[#fffaf3]" suppressHydrationWarning>
        <div className="mx-auto flex w-full max-w-6xl items-center gap-4 px-4 py-5 sm:px-6" suppressHydrationWarning>
          <BrandLogo src={brandLogo} />
          <div className="min-w-0" suppressHydrationWarning>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#7d3044] uppercase" suppressHydrationWarning>
              Scone Tea Party Ltd
            </p>
            <h1 className="text-2xl font-semibold tracking-tight" suppressHydrationWarning>Ops desk</h1>
            <p className="max-w-3xl text-sm leading-6 text-[#5c5146]" suppressHydrationWarning>
              {`Private test for Sarah Catlin Thomas. Edits stay in this browser. Nothing on this page is sent to Wix.`}
            </p>
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pb-4 sm:px-6">
          <nav ref={navRef} className={`${staff ? "hidden" : "flex"} flex-wrap gap-2`} aria-label="Ops desk sections">
            {navGroups.map((group) => {
              const active = group.items.some((item) => item.id === tab);
              const open = openMenu === group.id;
              return (
                <div key={group.id} className="relative">
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-haspopup="menu"
                    className={`rounded-full px-4 py-2 text-sm font-semibold ${
                      active ? "bg-[#7d3044] text-white" : "border border-[#e4d5c3] bg-white text-[#2c241c] hover:bg-[#fffaf3]"
                    }`}
                    onClick={() => setOpenMenu(open ? null : group.id)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setOpenMenu(null);
                      if (event.key === "ArrowDown") {
                        event.preventDefault();
                        setOpenMenu(group.id);
                        const menu = event.currentTarget.parentElement?.querySelector("[role='menu']");
                        const first = menu?.querySelector("button");
                        if (first instanceof HTMLButtonElement) window.setTimeout(() => first.focus(), 0);
                      }
                    }}
                  >
                    {group.label}
                  </button>
                  {open ? (
                    <div role="menu" aria-label={group.label} className="absolute left-0 z-20 mt-2 min-w-64 rounded-lg border border-[#e4d5c3] bg-white p-1 shadow-lg">
                      {group.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm font-semibold ${
                            tab === item.id ? "bg-[#f6ebe3] text-[#7d3044]" : "text-[#2c241c] hover:bg-[#fffaf3]"
                          }`}
                          onClick={() => openPage(item.id)}
                          onKeyDown={(event) => {
                            if (event.key === "Escape") {
                              setOpenMenu(null);
                              return;
                            }
                            const buttons = Array.from(event.currentTarget.parentElement?.querySelectorAll("[role='menuitem']") ?? []);
                            const index = buttons.indexOf(event.currentTarget);
                            if (event.key === "ArrowDown" && index >= 0) {
                              event.preventDefault();
                              const next = buttons[index + 1];
                              if (next instanceof HTMLButtonElement) next.focus();
                            }
                            if (event.key === "ArrowUp" && index > 0) {
                              event.preventDefault();
                              const previous = buttons[index - 1];
                              if (previous instanceof HTMLButtonElement) previous.focus();
                            }
                          }}
                        >
                          <span>{item.label}</span>
                          {item.id === "warnings" && warningCount > 0 ? (
                            <span className="rounded-full bg-[#7d3044] px-2 py-0.5 text-xs font-semibold text-white">{warningCount}</span>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </nav>
          <div className="ml-auto flex flex-col items-stretch gap-2 sm:items-end">
            {staff ? (
              <>
                <input
                  ref={receiptCameraRef}
                  className="hidden"
                  type="file"
                  accept="image/*"
                  capture="environment"
                  aria-label="Scan a receipt photo"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void takeReceiptPhoto(file);
                  }}
                />
                <button type="button" className="text-sm font-semibold text-[#7d3044] underline" onClick={() => receiptCameraRef.current?.click()}>
                  Scan a receipt
                </button>
              </>
            ) : null}
            {session ? (
              <button type="button" className={secondaryClass} onClick={signOut}>
                <LogOut aria-hidden="true" size={16} />
                Sign out
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">

        {tab === "portal" ? (
          <section className="mt-6" role="tabpanel" aria-label="Corporate Order Portal">
            {session ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-xl font-semibold">Create an order</h2>
                  {staff ? (
                    <button type="button" className="text-sm font-semibold text-[#7d3044] underline" onClick={() => openBackend("invoices")}>
                      Open invoices
                    </button>
                  ) : null}
                </div>
                {staff ? (
                  <div id="client-file" className="mt-4 rounded-lg border border-[#e4d5c3] bg-white p-4">
                    <h3 className="text-lg font-semibold">Open a corporate client</h3>
                    <p className="mt-1 text-sm leading-6 text-[#5c5146]">
                      Choose a saved company to raise an order or inspect the invoice terms stored for that client.
                    </p>
                    <div className="mt-3 flex flex-wrap items-end gap-2">
                      <label className="block min-w-64 flex-1 text-sm">
                        Client
                        <select
                          className={`${controlClass} mt-1`}
                          value={openClient}
                          onChange={(event) => {
                            const name = event.target.value;
                            if (!name) {
                              setOpenClient("");
                              return;
                            }
                            inspectClient(name);
                          }}
                        >
                          <option value="">Choose a client</option>
                          {accounts.map((account) => (
                            <option key={account.companyName} value={account.companyName}>{clientFacingName(account.companyName)}</option>
                          ))}
                        </select>
                      </label>
                      <button type="button" className={secondaryClass} onClick={() => openCustomerEditor(openClient ? "edit" : "new")}>
                        Add / edit customer
                      </button>
                    </div>
                    {customerEditorOpen ? (
                      <div className="mt-4 rounded-lg border border-[#e4d5c3] bg-[#fffaf3] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="text-base font-semibold">{customerMode === "new" ? "New customer" : "Edit customer"}</h4>
                          <button
                            type="button"
                            className="text-sm font-semibold text-[#7d3044] underline"
                            onClick={() => openCustomerEditor(customerMode === "new" ? "edit" : "new")}
                          >
                            {customerMode === "new" ? "Edit selected customer" : "Create a new customer"}
                          </button>
                        </div>
                        <p className="mt-1 text-sm leading-6 text-[#5c5146]">
                          Saves in this browser straight away. The selected customer fills the order form, the delivery address list, and the invoice.
                        </p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <Field label="Company name">
                            <input className={controlClass} value={customerDraft.companyName} onChange={(event) => setCustomerDraft((current) => ({ ...current, companyName: event.target.value }))} />
                          </Field>
                          <Field label="Contact name">
                            <input className={controlClass} value={customerDraft.contactName} onChange={(event) => setCustomerDraft((current) => ({ ...current, contactName: event.target.value }))} />
                          </Field>
                          <Field label="Accounts payable email">
                            <input className={controlClass} type="email" value={customerDraft.email} onChange={(event) => setCustomerDraft((current) => ({ ...current, email: event.target.value }))} />
                          </Field>
                          <Field label="Contact phone">
                            <input className={controlClass} type="tel" value={customerDraft.phone} onChange={(event) => setCustomerDraft((current) => ({ ...current, phone: event.target.value }))} />
                          </Field>
                        </div>
                        <div className="mt-4 space-y-3">
                          <h5 className="text-sm font-semibold">{customerMode === "new" ? "Initial delivery address" : "Saved delivery addresses"}</h5>
                          {customerAddresses.map((row) => (
                            <div key={row.key} className="grid gap-2 rounded-md border border-[#eadfce] bg-white p-3 sm:grid-cols-2">
                              <Field label="Short label">
                                <input className={controlClass} value={row.label} placeholder="IC5" onChange={(event) => setCustomerAddresses((current) => current.map((entry) => entry.key === row.key ? { ...entry, label: event.target.value } : entry))} />
                              </Field>
                              <Field label="Postcode">
                                <input className={controlClass} value={row.postcode} onChange={(event) => setCustomerAddresses((current) => current.map((entry) => entry.key === row.key ? { ...entry, postcode: event.target.value } : entry))} />
                              </Field>
                              <Field label="Street">
                                <input className={controlClass} value={row.line} onChange={(event) => setCustomerAddresses((current) => current.map((entry) => entry.key === row.key ? { ...entry, line: event.target.value } : entry))} />
                              </Field>
                              <Field label="Town">
                                <input className={controlClass} value={row.city} onChange={(event) => setCustomerAddresses((current) => current.map((entry) => entry.key === row.key ? { ...entry, city: event.target.value } : entry))} />
                              </Field>
                              {customerAddresses.length > 1 ? (
                                <button type="button" className="text-sm font-semibold text-[#7d3044] underline sm:col-span-2" onClick={() => setCustomerAddresses((current) => current.filter((entry) => entry.key !== row.key))}>
                                  Remove address
                                </button>
                              ) : null}
                            </div>
                          ))}
                          <button type="button" className="text-sm font-semibold text-[#7d3044] underline" onClick={() => setCustomerAddresses((current) => [...current, blankAddressRow()])}>
                            Add delivery address
                          </button>
                        </div>
                        {customerError ? (
                          <p role="alert" className="mt-3 rounded-md border border-[#e7b4ae] bg-[#fff1ef] px-3 py-2 text-sm text-[#8a2b2b]">{customerError}</p>
                        ) : null}
                        <div className="mt-4 flex flex-wrap gap-2">
                          <button type="button" className={primaryClass} onClick={saveCustomerEditor}>
                            {customerMode === "new" ? "Save customer" : "Save changes"}
                          </button>
                          <button type="button" className={secondaryClass} onClick={() => { setCustomerEditorOpen(false); setCustomerError(""); }}>
                            Close
                          </button>
                        </div>
                      </div>
                    ) : null}
                    {openClient ? (
                      <p className="mt-3 text-sm leading-6 text-[#5c5146]">
                        {(() => {
                          const account = accounts.find((entry) => companyKey(entry.companyName) === companyKey(openClient));
                          const label = clientFacingName(account?.companyName || openClient);
                          if (!account) return `${label}. Saved contact details and delivery addresses fill the order form.`;
                          const saved = savedClients[companyKey(account.companyName)];
                          const contact = saved?.contactName || account.contactName;
                          return contact ? `${label}. ${contact}. Saved delivery addresses are listed on the order form.` : `${label}. Saved delivery addresses are listed on the order form.`;
                        })()}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {session.companyName ? (
                <>
                <details className="mt-6 rounded-lg border border-[#e4d5c3] bg-white">
                  <summary className="cursor-pointer px-4 py-3 text-xl font-semibold">Past orders</summary>
                  <div className="px-4 pb-4">
                  <p className="text-sm leading-6 text-[#5c5146]">
                    {`The last ${recentHistory.length} delivered orders. Open a box to reuse the whole order or one line. Earlier orders from April onward stay in the yearly accounts and off the schedule.`}
                  </p>
                  <div className="mt-3 space-y-3">
                    {recentHistory.map((order) => (
                      <details key={order.id} className="rounded-lg border border-[#e4d5c3] bg-white">
                        <summary className="cursor-pointer px-4 py-3 font-semibold">
                          {`Booked ${formatDate(order.bookedDate)} · ${order.headcount} ${order.headcount === 1 ? "person" : "people"}`}
                        </summary>
                        <div className="px-4 pb-4">
                          <p className="text-sm text-[#5c5146]">{`Delivered ${formatDate(order.deliveryDate)}`}</p>
                          <ul className="mt-3 space-y-2">
                            {order.lineItems.map((item, index) => (
                              <li key={`${order.id}-${index}`} className="flex gap-3 text-sm">
                                <FoodImage
                                  src={catalog.find((entry) => entry.id === item.catalogItemId)?.imageUrl ?? item.imageUrl}
                                  fallbackSrc={builtInImage(item.catalogItemId)}
                                  className="h-12 w-12 shrink-0 rounded-md"
                                />
                                <div className="min-w-0">
                                  <p className="font-medium">
                                    {item.quantity}× {item.name}
                                  </p>
                                  <p className="text-[#5c5146]">
                                    {item.variant}
                                    {item.modifiers ? ` · ${modifierText(item.modifiers)}` : ""}
                                  </p>
                                  <button
                                    type="button"
                                    className="mt-1 text-xs font-semibold text-[#7d3044] underline"
                                    onClick={() => reuseHistoryLine(item, `${order.id}-${index}`)}
                                  >
                                    {catalogItemFor(item) && needsCustomize(catalogItemFor(item) as MenuItem) ? "Choose options and add" : "Add this line"}
                                  </button>
                                </div>
                              </li>
                            ))}
                          </ul>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm font-semibold">Total {gbp(historicalOrderTotal(order))}</p>
                            <button type="button" className={primaryClass} onClick={() => orderAgain(order)}>
                              Add whole order
                            </button>
                          </div>
                        </div>
                      </details>
                    ))}
                  </div>
                  </div>
                </details>

                {menuTiers ? (
                  <details className="mt-6 rounded-lg border border-[#e4d5c3] bg-[#fffaf3]">
                    <summary className="cursor-pointer px-4 py-3 text-xl font-semibold">Menu generator</summary>
                    <div className="px-4 pb-4">
                    <p className="mt-1 text-sm font-semibold leading-6 text-[#7d3044]">{menuTiers.pastLabel}</p>
                    <p className="mt-1 text-sm leading-6 text-[#5c5146]">
                      {`${menuTiers.pastOrderCount} delivered orders from April onward set the per-person benchmark. The lines start from Sarah's ${menuTiers.suggestionSize}-person Basic, Standard, and Deluxe suggestions, then move toward this client's past orders when those orders consistently add items or order more.`}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Headcount">
                      {[10, 20, 30, 50].map((count) => (
                        <button
                          key={count}
                          type="button"
                          className={guestCount === count ? primaryClass : secondaryClass}
                          onClick={() => {
                            setGuestCount(count);
                            setMenuDrafts({});
                          }}
                        >
                          {count} people
                        </button>
                      ))}
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        Headcount
                        <input
                          className={`${controlClass} w-24`}
                          type="number"
                          min={1}
                          max={500}
                          value={guestCount}
                          onChange={(event) => {
                            const next = Number(event.target.value);
                            setGuestCount(Number.isFinite(next) ? Math.min(500, Math.max(1, Math.round(next))) : 1);
                            setMenuDrafts({});
                          }}
                        />
                      </label>
                    </div>
                    <div className="mt-4 grid gap-3 lg:grid-cols-3">
                      {menuTiers.tiers.map((tier) => (
                        <article key={tier.id} className="flex flex-col rounded-lg border border-[#e4d5c3] bg-white p-4">
                          <h3 className="text-lg font-semibold">{tier.label}</h3>
                          <p className="mt-1 text-2xl font-semibold">{`${gbp(tier.perPerson)} per person`}</p>
                          <p className="mt-2 text-sm leading-6 text-[#5c5146]">{tier.blurb}</p>
                          <p className="mt-2 text-sm font-semibold leading-6">{tier.comparison}</p>
                          {tier.adjustment ? <p className="mt-2 text-sm leading-6 text-[#7d3044]">{tier.adjustment}</p> : null}
                          <p className="mt-1 text-sm text-[#5c5146]">{`Menu total ${gbp(linesFor(tier).reduce((sum, item) => sum + item.quantity * item.unitPrice, 0))}`}</p>
                          <ul className="mt-3 space-y-3">
                            {linesFor(tier).map((item, index) => (
                              <li key={`${tier.id}-${item.catalogItemId}-${item.name}`} className="flex gap-3">
                                <FoodImage
                                  src={item.imageUrl}
                                  fallbackSrc={builtInImage(item.catalogItemId)}
                                  className="h-12 w-12 shrink-0 rounded-md"
                                />
                                <div>
                                  <p className="text-sm font-medium">
                                    {`${item.quantity}× ${item.name}`}
                                    <span className="ml-2 font-semibold">{gbp(item.quantity * item.unitPrice)}</span>
                                  </p>
                                  <p className="text-sm leading-5 text-[#5c5146]">{item.reason}</p>
                                  {item.variant || item.modifiers ? (
                                    <p className="text-sm text-[#5c5146]">
                                      {[item.variant && item.variant !== "Standard" ? item.variant : "", item.modifiers ? modifierText(item.modifiers) : ""].filter(Boolean).join(" · ")}
                                    </p>
                                  ) : null}
                                  {catalogItemFor(item) && needsCustomize(catalogItemFor(item) as MenuItem) ? (
                                    <button type="button" className="mt-1 text-xs font-semibold text-[#7d3044] underline" onClick={() => openSuggestedLine(tier, index)}>
                                      Change options
                                    </button>
                                  ) : null}
                                </div>
                              </li>
                            ))}
                          </ul>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <select
                              className={`${controlClass} min-w-40 flex-1`}
                              value={linePick[tier.id] ?? ""}
                              aria-label={`Add a line to ${tier.label}`}
                              onChange={(event) => setLinePick((current) => ({ ...current, [tier.id]: event.target.value }))}
                            >
                              <option value="">Add a line</option>
                              {catalog.map((item) => (
                                <option key={item.id} value={item.name}>
                                  {item.name}
                                </option>
                              ))}
                            </select>
                            <button type="button" className={secondaryClass} onClick={() => addMenuLine(tier)} disabled={!linePick[tier.id]}>
                              Add line
                            </button>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button type="button" className={secondaryClass} onClick={() => saveTierAs(tier)} disabled={linesFor(tier).length === 0}>
                              {`Save as ${nextSavedMenuName(tier.label, guestCount, savedMenus)}`}
                            </button>
                            <button
                              type="button"
                              className={primaryClass}
                              onClick={() => addTier(tier)}
                              disabled={linesFor(tier).length === 0}
                            >
                              {`Add ${tier.label} menu to basket`}
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                    {menuSavedNote ? <p className="mt-3 text-sm font-semibold text-[#7d3044]">{menuSavedNote}</p> : null}
                    {savedMenus.length > 0 ? (
                      <div className="mt-4">
                        <h3 className="text-sm font-semibold">Saved menus</h3>
                        <ul className="mt-2 space-y-1 text-sm">
                          {savedMenus.map((menu) => (
                            <li key={menu.id}>{`${menu.name} · ${menu.lines.length} lines`}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    <p className="mt-3 text-xs text-[#5c5146]">
                      Adding a menu adds those lines to the current order. Change options on a line before you add the menu. Save as keeps the menu in this browser. Checkout stays Invoice Later and is not sent to Wix.
                    </p>
                    </div>
                  </details>
                ) : null}
                </>
                ) : (
                  <p className="mt-4 text-sm leading-6 text-[#5c5146]">
                    Company past orders stay on each company login. The menu below can still raise an invoice-later order.
                  </p>
                )}

            <div className="no-print sticky top-0 z-20 -mx-4 mt-6 border-b border-[#e4d5c3] bg-[#f3eadc]/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
              <div className="flex gap-2 overflow-x-auto pb-2" role="tablist" aria-label="Menu sections">
                <button
                  type="button"
                  role="tab"
                  aria-selected={sectionFilter === "All"}
                  onClick={() => setSectionFilter("All")}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${
                    sectionFilter === "All" ? "bg-[#2c241c] text-white" : "bg-white text-[#2c241c]"
                  }`}
                >
                  All
                </button>
                {menuSections.map((section) => (
                  <button
                    key={section}
                    type="button"
                    role="tab"
                    aria-selected={sectionFilter === section}
                    onClick={() => setSectionFilter(section)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold ${
                      sectionFilter === section ? "bg-[#2c241c] text-white" : "bg-white text-[#2c241c]"
                    }`}
                  >
                    {section}
                  </button>
                ))}
              </div>
              <label className="relative mt-1 block">
                <span className="sr-only">Search the menu</span>
                <Search aria-hidden="true" size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#8a7b6c]" />
                <input
                  className={`${controlClass} pl-9`}
                  value={menuQuery}
                  onChange={(event) => setMenuQuery(event.target.value)}
                  placeholder="Search the menu"
                />
              </label>
              <p className="mt-2 text-xs text-[#5c5146]">
                {staff
                  ? "Text list in the same section order as the company menu. Orders are not sent to Wix."
                  : catalogSource === "menu"
                  ? "Every visible item from the saved website menu. Pictures are stored on this machine. Orders are not sent to Wix."
                  : catalogSource === "snapshot"
                    ? "Menu mapped from the local Wix snapshot. Orders still stay on this machine."
                    : "Built-in menu, in the live storefront section order. Add data/wix-snapshot.json to mirror a pulled menu."}
              </p>
            </div>

            {notice ? (
              <p role="status" className="mt-4 rounded-md border border-[#b7d7c4] bg-[#f1faf4] px-3 py-2 text-sm text-[#1f6b45]">
                {notice}
              </p>
            ) : null}

            <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="space-y-8">
                {groupedMenu.map((group) => (
                  <section key={group.section} aria-labelledby={`section-${group.section.replace(/\s+/g, "-")}`}>
                    <h2 id={`section-${group.section.replace(/\s+/g, "-")}`} className="text-xl font-semibold">
                      {group.section}
                    </h2>
                    {staff ? (
                      <ul className="mt-3 divide-y divide-[#eadfce] rounded-lg border border-[#e4d5c3] bg-white">
                        {group.items.map((item) => (
                          <li key={item.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                            <span className="min-w-0 flex-1 font-medium">{item.name}</span>
                            <span className="text-sm font-semibold">{priceLabel(item)}</span>
                            <input
                              className="w-16 rounded-md border border-[#e4d5c3] px-2 py-1 text-sm"
                              type="number"
                              min={1}
                              max={99}
                              defaultValue={1}
                              aria-label={`Quantity for ${item.name}`}
                              id={`qty-${item.id}`}
                            />
                            <button
                              type="button"
                              className={secondaryClass}
                              onClick={() => {
                                const field = document.getElementById(`qty-${item.id}`);
                                const quantity = field instanceof HTMLInputElement ? Number(field.value) : 1;
                                if (needsCustomize(item)) openItem(item, quantity);
                                else addPlainItem(item, quantity);
                              }}
                            >
                              {needsCustomize(item) ? "Options" : "Add"}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      {group.items.map((item) => (
                        <article key={item.id} className="flex flex-col overflow-hidden rounded-lg border border-[#e4d5c3] bg-white">
                          <FoodImage src={item.imageUrl} fallbackSrc={builtInImage(item.id)} className="h-40 w-full" />
                          <div className="flex flex-1 flex-col p-4">
                            <div className="flex items-start justify-between gap-3">
                              <h3 className="font-semibold leading-5">{item.name}</h3>
                              <DietaryBadges tags={item.dietaryTags} />
                            </div>
                            {item.description ? (
                              <p className="mt-2 line-clamp-3 text-sm leading-5 text-[#5c5146]">{item.description}</p>
                            ) : null}
                            <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                              <p className="text-sm font-semibold">{priceLabel(item)}</p>
                              <button type="button" className={secondaryClass} onClick={() => openItem(item)}>
                                {needsCustomize(item) ? "Customize" : "Add"}
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                    )}
                  </section>
                ))}
                {groupedMenu.length === 0 ? (
                  <p className="text-sm text-[#5c5146]">Nothing in this section matches that search.</p>
                ) : null}
              </div>

              <aside className="lg:sticky lg:top-32 lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto">
                <form onSubmit={submitOrder} className="space-y-4 rounded-lg border border-[#e4d5c3] bg-[#fffaf3] p-4">
                  <div>
                    <h2 className="text-lg font-semibold">Your order</h2>
                    <p className="mt-1 text-sm text-[#5c5146]">Invoice later. This basket is not sent to Wix.</p>
                  </div>
                  {lines.length > 0 ? (
                    <ul className="divide-y divide-[#eadfce] border-y border-[#eadfce]">
                      {lines.map((line) => (
                        <li key={line.key} className="py-3 text-sm">
                          <div className="flex gap-3">
                            <FoodImage
                              src={line.imageUrl}
                              fallbackSrc={builtInImage(line.catalogItemId)}
                              className="h-12 w-12 shrink-0 rounded-md"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-3">
                                <p className="font-medium">{line.name}</p>
                                <p className="font-semibold">{gbp(line.quantity * line.unitPrice)}</p>
                              </div>
                              <p className="mt-1 text-[#5c5146]">
                                {line.variant}
                                {line.modifiers ? ` · ${modifierText(line.modifiers)}` : ""}
                              </p>
                              {line.specialInstructions ? (
                                <p className="mt-1 text-[#6b3208]">Note: {line.specialInstructions}</p>
                              ) : null}
                            </div>
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <div className="inline-flex items-center rounded-md border border-[#e4d5c3] bg-white">
                              <button
                                type="button"
                                className="px-2 py-1"
                                aria-label={`Decrease ${line.name}`}
                                onClick={() => setLineQuantity(line.key, line.quantity - 1)}
                              >
                                <Minus aria-hidden="true" size={14} />
                              </button>
                              <span className="min-w-6 text-center tabular-nums">{line.quantity}</span>
                              <button
                                type="button"
                                className="px-2 py-1"
                                aria-label={`Increase ${line.name}`}
                                onClick={() => setLineQuantity(line.key, line.quantity + 1)}
                              >
                                <Plus aria-hidden="true" size={14} />
                              </button>
                            </div>
                            <div className="flex gap-3">
                              {catalogItemFor(line) && needsCustomize(catalogItemFor(line) as MenuItem) ? (
                                <button type="button" className="text-xs font-semibold text-[#7d3044] underline" onClick={() => openBasketLine(line)}>
                                  Change options
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="text-xs font-semibold text-[#7d3044] underline"
                                onClick={() => setLines((current) => current.filter((entry) => entry.key !== line.key))}
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-[#5c5146]">Your basket is empty. Add something from the menu.</p>
                  )}
                  <p className="text-sm font-semibold">Subtotal {gbp(draftTotal)}</p>

                  <div className="space-y-3 border-t border-[#eadfce] pt-3">
                    <h3 className="text-sm font-semibold">Fulfillment and invoice details</h3>
                    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Fulfillment type">
                      <button
                        type="button"
                        aria-pressed={form.fulfillment === "DELIVERY"}
                        onClick={() => updateForm("fulfillment", "DELIVERY")}
                        className={`rounded-md px-3 py-2 text-sm font-semibold ${
                          form.fulfillment === "DELIVERY" ? "bg-[#7d3044] text-white" : "border border-[#e4d5c3] bg-white"
                        }`}
                      >
                        Delivery
                      </button>
                      <button
                        type="button"
                        aria-pressed={form.fulfillment === "COLLECTION"}
                        onClick={() => updateForm("fulfillment", "COLLECTION")}
                        className={`rounded-md px-3 py-2 text-sm font-semibold ${
                          form.fulfillment === "COLLECTION" ? "bg-[#7d3044] text-white" : "border border-[#e4d5c3] bg-white"
                        }`}
                      >
                        Collection (Knutton)
                      </button>
                    </div>
                    <Field label={form.fulfillment === "DELIVERY" ? "Delivery date" : "Collection date"}>
                      <input
                        className={controlClass}
                        type="date"
                        value={form.deliveryDate}
                        onChange={(event) => updateForm("deliveryDate", event.target.value)}
                      />
                    </Field>
                    <Field label={form.fulfillment === "DELIVERY" ? "Delivery window" : "Collection time"}>
                      <select
                        className={controlClass}
                        value={form.deliveryWindow}
                        onChange={(event) => updateForm("deliveryWindow", event.target.value)}
                      >
                        {DELIVERY_WINDOWS.map((slot) => (
                          <option key={slot} value={slot}>
                            {slot}
                          </option>
                        ))}
                      </select>
                    </Field>
                    {form.fulfillment === "DELIVERY" ? (
                      <>
                        <Field label="Delivery address">
                          <select
                            className={controlClass}
                            value={selectedAddress ? addressKey(selectedAddress) : ""}
                            onChange={(event) => {
                              const chosen = clientRecord.addresses.find((address) => addressKey(address) === event.target.value);
                              if (!chosen) return;
                              setForm((current) => ({ ...current, addressLine: chosen.line, city: chosen.city ?? "", postcode: chosen.postcode }));
                            }}
                          >
                            <option value="">Choose a delivery address</option>
                            {clientRecord.addresses.map((address) => (
                              <option key={`${address.label ?? ""}|${addressKey(address)}`} value={addressKey(address)}>
                                {formatAddress(address)}
                              </option>
                            ))}
                          </select>
                        </Field>
                        {companyKey(form.companyName) === "biocomposits" ? (
                          <p className="-mt-2 text-xs leading-5 text-[#5c5146]">
                            IC5 and IC4 are both saved. Pick one here, or add another address such as IC6.
                          </p>
                        ) : null}
                        {addingAddress ? (
                          <div className="space-y-3 rounded-md border border-[#e4d5c3] bg-white p-3">
                            <Field label="Short label">
                              <input
                                className={controlClass}
                                value={addressLabel}
                                onChange={(event) => setAddressLabel(event.target.value)}
                                placeholder="IC6"
                              />
                            </Field>
                            <Field label="Full address">
                              <textarea
                                className={`${controlClass} min-h-20`}
                                value={addressDraft}
                                onChange={(event) => setAddressDraft(event.target.value)}
                                placeholder="Street, town, postcode"
                              />
                            </Field>
                            <div className="flex flex-wrap gap-3">
                              <button type="button" className="rounded-md bg-[#7d3044] px-3 py-2 text-sm font-semibold text-white" onClick={saveAddedAddress}>
                                Save address
                              </button>
                              <button
                                type="button"
                                className="text-sm font-semibold text-[#7d3044] underline"
                                onClick={() => {
                                  setAddingAddress(false);
                                  setAddressDraft("");
                                  setAddressLabel("");
                                }}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button type="button" className="text-sm font-semibold text-[#7d3044] underline" onClick={() => setAddingAddress(true)}>
                            Add delivery address
                          </button>
                        )}
                      </>
                    ) : (
                      <p className="text-sm text-[#5c5146]">Collected from Knutton. No delivery address is needed.</p>
                    )}
                    <Field label="Company name">
                      <input
                        className={controlClass}
                        value={form.companyName}
                        onChange={(event) => {
                          const value = event.target.value;
                          const known = canonicalCompany(value);
                          if (openClient && known && companyKey(known) === companyKey(openClient)) {
                            updateForm("companyName", value);
                            return;
                          }
                          if (known && companyKey(known) !== companyKey(form.companyName)) applyClientDetails(known, "replace");
                          else if (known) applyClientDetails(known, "empty");
                          else updateForm("companyName", value);
                        }}
                        autoComplete="organization"
                        readOnly={Boolean(session?.companyName)}
                      />
                    </Field>
                    {session?.companyName ? (
                      <p className="-mt-2 text-xs text-[#5c5146]">Taken from the signed-in corporate account.</p>
                    ) : null}
                    <Field label="Purchase order (PO) reference">
                      <input
                        className={controlClass}
                        value={form.poReference}
                        onChange={(event) => updateForm("poReference", event.target.value)}
                      />
                    </Field>
                    <Field label="Contact name">
                      <input
                        className={controlClass}
                        value={form.contactName}
                        onChange={(event) => {
                          const contactName = event.target.value;
                          updateForm("contactName", contactName);
                          persistCompanyDetails({ contactName });
                        }}
                        autoComplete="name"
                      />
                    </Field>
                    <Field label="Accounts payable email">
                      <input
                        className={controlClass}
                        type="email"
                        value={form.contactEmail}
                        onChange={(event) => {
                          const contactEmail = event.target.value;
                          updateForm("contactEmail", contactEmail);
                          persistCompanyDetails({ contactEmail });
                        }}
                        autoComplete="email"
                      />
                    </Field>
                    <Field label="Contact phone">
                      <input
                        className={controlClass}
                        type="tel"
                        value={form.contactPhone}
                        onChange={(event) => {
                          const contactPhone = event.target.value;
                          updateForm("contactPhone", contactPhone);
                          persistCompanyDetails({ contactPhone });
                        }}
                        autoComplete="tel"
                      />
                    </Field>
                    <Field label="Order-wide allergy / dietary notes">
                      <textarea
                        className={`${controlClass} min-h-20`}
                        value={form.dietaryNotes}
                        onChange={(event) => updateForm("dietaryNotes", event.target.value)}
                        placeholder="Allergies that apply to the whole order"
                      />
                    </Field>
                    <div className="rounded-md border border-[#e7c9a1] bg-[#fff8ee] px-3 py-2">
                      <p className="text-xs font-semibold tracking-wide text-[#8a4b12] uppercase">Payment method</p>
                      <p className="mt-1 text-sm font-semibold">Invoice Later (B2B Account, NOT_PAID)</p>
                      <p className="text-xs leading-5 text-[#5c5146]">Locked for corporate orders.</p>
                    </div>
                  </div>

                  {formError ? (
                    <p role="alert" className="rounded-md border border-[#e7b4ae] bg-[#fff1ef] px-3 py-2 text-sm text-[#8a2b2b]">
                      {formError}
                    </p>
                  ) : null}

                  <button type="submit" className={`${primaryClass} w-full`}>
                    Submit Corporate Order (Invoice Later)
                  </button>
                  <p className="text-xs text-[#5c5146]">
                    This saves the order on Sarah&apos;s desk as invoice later. It is not sent to Wix. Sarah confirms it before Commit to Wix, and that step stays locked in this test.
                  </p>
                </form>
              </aside>
            </div>

            {modalItem ? (
              <div className="fixed inset-0 z-40 flex items-end justify-center bg-[#2c241c]/50 p-4 sm:items-center">
                <button
                  type="button"
                  className="absolute inset-0 cursor-default"
                  aria-label="Close item"
                  onClick={closeModal}
                />
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="item-dialog-title"
                  className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-[#fffaf3] p-5 shadow-lg"
                >
                  <FoodImage
                    src={modalItem.imageUrl}
                    fallbackSrc={builtInImage(modalItem.id)}
                    className="mb-4 h-52 w-full rounded-md"
                  />
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 id="item-dialog-title" className="text-xl font-semibold">
                        {modalItem.name}
                      </h2>
                      {modalItem.description ? (
                        <p className="mt-1 text-sm leading-5 text-[#5c5146]">{modalItem.description}</p>
                      ) : null}
                      <div className="mt-2">
                        <DietaryBadges tags={modalItem.dietaryTags} />
                      </div>
                    </div>
                    <button type="button" className={secondaryClass} aria-label="Close" onClick={closeModal}>
                      <X aria-hidden="true" size={16} />
                    </button>
                  </div>

                  {modalItem.priceVariants.length > 1 ? (
                    <fieldset className="mt-4">
                      <legend className="text-sm font-semibold">Size / price</legend>
                      <div className="mt-2 space-y-2">
                        {modalItem.priceVariants.map((variant) => (
                          <label
                            key={variant.option}
                            className="flex cursor-pointer items-center justify-between gap-3 rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm"
                          >
                            <span className="flex items-center gap-2">
                              <input
                                type="radio"
                                name="price-variant"
                                checked={modalDraft.variant === variant.option}
                                onChange={() => setModalDraft((current) => ({ ...current, variant: variant.option }))}
                              />
                              {variant.option}
                            </span>
                            <span className="font-semibold">{gbp(variant.price)}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ) : null}

                  {(modalItem.modifierGroups ?? []).map((group) => {
                    const { min, max } = modifierChoiceLimit(group);
                    const selected = splitModifierChoice(modalDraft.modifiers[group.name]);
                    const span = min === 0 && max === 1 ? "up to 1" : min === max ? `${min}` : `${min} to ${max}`;
                    const single = max <= 1;
                    return (
                      <fieldset key={group.name} className="mt-4">
                        <legend className="text-sm font-semibold">{group.name}</legend>
                        <p className="mt-1 text-xs text-[#5c5146]">{`Choose ${span}.`}</p>
                        <div className="mt-2 space-y-2">
                          {single && min === 0 ? (
                            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm">
                              <input
                                type="radio"
                                name={group.name}
                                checked={selected.length === 0}
                                onChange={() => {
                                  setModalDraft((current) => ({
                                    ...current,
                                    modifiers: { ...current.modifiers, [group.name]: "" },
                                  }));
                                  setModalError("");
                                }}
                              />
                              None
                            </label>
                          ) : null}
                          {group.options.map((option) => (
                            <label
                              key={option}
                              className="flex cursor-pointer items-center gap-2 rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm"
                            >
                              <input
                                type={single ? "radio" : "checkbox"}
                                name={group.name}
                                checked={selected.includes(option)}
                                onChange={() => {
                                  if (single) {
                                    setModalDraft((current) => ({
                                      ...current,
                                      modifiers: { ...current.modifiers, [group.name]: option },
                                    }));
                                    setModalError("");
                                    return;
                                  }
                                  toggleModifier(group.name, option, max);
                                }}
                              />
                              {option}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    );
                  })}

                  {modalError ? (
                    <p role="alert" className="mt-4 rounded-md border border-[#e7b4ae] bg-[#fff1ef] px-3 py-2 text-sm text-[#8a2b2b]">
                      {modalError}
                    </p>
                  ) : null}

                  <label className="mt-4 block text-sm">
                    <span className="mb-1 block font-semibold">Special instructions / allergy note</span>
                    <textarea
                      className={`${controlClass} min-h-20`}
                      value={modalDraft.note}
                      onChange={(event) => setModalDraft((current) => ({ ...current, note: event.target.value }))}
                      placeholder="For this item only"
                    />
                  </label>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center rounded-md border border-[#e4d5c3] bg-white">
                      <button
                        type="button"
                        className="px-3 py-2"
                        aria-label="Decrease quantity"
                        onClick={() =>
                          setModalDraft((current) => ({ ...current, quantity: Math.max(1, current.quantity - 1) }))
                        }
                      >
                        <Minus aria-hidden="true" size={16} />
                      </button>
                      <span className="min-w-8 text-center font-semibold tabular-nums">{modalDraft.quantity}</span>
                      <button
                        type="button"
                        className="px-3 py-2"
                        aria-label="Increase quantity"
                        onClick={() =>
                          setModalDraft((current) => ({ ...current, quantity: Math.min(99, current.quantity + 1) }))
                        }
                      >
                        <Plus aria-hidden="true" size={16} />
                      </button>
                    </div>
                    <button type="button" className={primaryClass} onClick={addModalItem}>
                      {lineEditKey ? "Update line" : menuEdit ? "Save options" : "Add to Order"}: {gbp(modalLineTotal)}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
              </>
            ) : adminLogin ? (
              <form onSubmit={signInStaff} className="mx-auto max-w-lg space-y-4 rounded-lg border border-[#e4d5c3] bg-[#fffaf3] p-5">
                <div>
                  <h2 className="text-xl font-semibold">Admin login</h2>
                  <p className="mt-1 text-sm leading-6 text-[#5c5146]">
                    {`Sign in as ${SARAH_SCONE_NAME} to open Corporate customers, Orders, warnings and summaries, Items and ingredients, and Business overview. Password ${SARAH_SCONE_PASSWORD}. Nothing on this form is sent to Wix.`}
                  </p>
                </div>
                <Field label="Name">
                  <input className={controlClass} value={SARAH_SCONE_NAME} readOnly />
                </Field>
                <Field label="Password">
                  <input
                    className={controlClass}
                    type="password"
                    value={staffPassword}
                    onChange={(event) => setStaffPassword(event.target.value)}
                    autoComplete="current-password"
                  />
                </Field>
                <p className="-mt-2 text-xs text-[#5c5146]">Hint: {SARAH_SCONE_PASSWORD}</p>
                {staffError ? (
                  <p role="alert" className="rounded-md border border-[#e7b4ae] bg-[#fff1ef] px-3 py-2 text-sm text-[#8a2b2b]">
                    {staffError}
                  </p>
                ) : null}
                <button type="submit" className={`${primaryClass} w-full`}>
                  Sign in as {SARAH_SCONE_NAME}
                </button>
                <button type="button" className="text-sm font-semibold text-[#7d3044] underline" onClick={() => setAdminLogin(false)}>
                  Corporate Order Portal
                </button>
              </form>
            ) : (
              <div className="mx-auto max-w-lg">
                {registering ? (
                  <form onSubmit={registerCompany} className="space-y-4 rounded-lg border border-[#e4d5c3] bg-white p-5">
                    <div>
                      <h2 className="text-xl font-semibold">Register a company</h2>
                      <p className="mt-1 text-sm leading-6 text-[#5c5146]">
                        This adds a test company in this browser and signs it in. Nothing on this form is sent to Wix.
                      </p>
                    </div>
                    <Field label="Company name">
                      <input className={controlClass} value={registerForm.companyName} onChange={(event) => setRegisterForm((current) => ({ ...current, companyName: event.target.value }))} />
                    </Field>
                    <Field label="Contact name">
                      <input className={controlClass} value={registerForm.contactName} onChange={(event) => setRegisterForm((current) => ({ ...current, contactName: event.target.value }))} />
                    </Field>
                    <Field label="Contact email">
                      <input className={controlClass} type="email" value={registerForm.email} onChange={(event) => setRegisterForm((current) => ({ ...current, email: event.target.value }))} />
                    </Field>
                    <Field label="Delivery area">
                      <input className={controlClass} value={registerForm.area} onChange={(event) => setRegisterForm((current) => ({ ...current, area: event.target.value }))} />
                    </Field>
                    <Field label="Postcode">
                      <input className={controlClass} value={registerForm.postcode} onChange={(event) => setRegisterForm((current) => ({ ...current, postcode: event.target.value }))} />
                    </Field>
                    <Field label="Username">
                      <input className={controlClass} value={registerForm.username} onChange={(event) => setRegisterForm((current) => ({ ...current, username: event.target.value }))} autoComplete="username" />
                    </Field>
                    <p className="-mt-2 text-xs text-[#5c5146]">Leave the username blank to use a short name from the company.</p>
                    <Field label="Passcode">
                      <input className={controlClass} type="password" value={registerForm.password} onChange={(event) => setRegisterForm((current) => ({ ...current, password: event.target.value }))} autoComplete="new-password" />
                    </Field>
                    <p className="-mt-2 text-xs text-[#5c5146]">Leave the passcode blank to sign in now and use welcome1 next time.</p>
                    {loginError ? (
                      <p role="alert" className="rounded-md border border-[#e7b4ae] bg-[#fff1ef] px-3 py-2 text-sm text-[#8a2b2b]">
                        {loginError}
                      </p>
                    ) : null}
                    <button type="submit" className={`${primaryClass} w-full`}>
                      Create company and sign in
                    </button>
                    <button
                      type="button"
                      className="text-sm font-semibold text-[#7d3044] underline"
                      onClick={() => {
                        setRegistering(false);
                        setLoginError("");
                      }}
                    >
                      Back to sign in
                    </button>
                  </form>
                ) : (
                <form onSubmit={signIn} className="space-y-4 rounded-lg border border-[#e4d5c3] bg-white p-5">
                  <div>
                    <h2 className="text-xl font-semibold">Company sign in</h2>
                    <p className="mt-1 text-sm leading-6 text-[#5c5146]">
                      Choose a company already saved in this browser. Demo access is username {LOCAL_PORTAL_USERNAME} and
                      password {LOCAL_PORTAL_PASSWORD}. Nothing on this form is sent to Wix.
                    </p>
                  </div>
                  <Field label="Company">
                    <select
                      className={controlClass}
                      value={loginCompany}
                      onChange={(event) => setLoginCompany(event.target.value)}
                    >
                      {accounts.map((account) => (
                        <option key={account.companyName} value={account.companyName}>
                          {clientFacingName(account.companyName)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Username">
                    <input
                      className={controlClass}
                      value={loginUsername}
                      onChange={(event) => setLoginUsername(event.target.value)}
                      autoComplete="username"
                    />
                  </Field>
                  <p className="-mt-2 text-xs text-[#5c5146]">Hint: {LOCAL_PORTAL_USERNAME}</p>
                  <Field label="Password">
                    <input
                      className={controlClass}
                      type="password"
                      value={loginPassword}
                      onChange={(event) => setLoginPassword(event.target.value)}
                      autoComplete="current-password"
                    />
                  </Field>
                  <p className="-mt-2 text-xs text-[#5c5146]">Hint: {LOCAL_PORTAL_PASSWORD}</p>
                  {loginError ? (
                    <p role="alert" className="rounded-md border border-[#e7b4ae] bg-[#fff1ef] px-3 py-2 text-sm text-[#8a2b2b]">
                      {loginError}
                    </p>
                  ) : null}
                  <button type="submit" className={`${primaryClass} w-full`}>
                    Sign in
                  </button>
                  <button
                    type="button"
                    className="w-full rounded-md border border-[#7d3044] px-3 py-2 text-sm font-semibold text-[#7d3044]"
                    onClick={() => {
                      setRegistering(true);
                      setLoginError("");
                    }}
                  >
                    Register / Sign up
                  </button>
                  <button
                    type="button"
                    className="text-xs font-medium text-[#8a8178] underline"
                    onClick={() => {
                      setAdminLogin(true);
                      setRegistering(false);
                      setLoginError("");
                    }}
                  >
                    Admin login
                  </button>
                </form>
                )}
              </div>
            )}
          </section>
        ) : null}


        {staff && tab === "corporate-orders" ? (
          <CorporateOrdersPanel
            historical={historicalOrders}
            orders={orders}
            submissions={corporateSubmissions}
            accounts={accounts}
            catalog={catalog}
            logo={brandLogo}
            reviewNote={reviewNote}
            onAccept={confirmCorporateOrder}
            onCommit={commitCorporateOrder}
          />
        ) : null}

        {staff && tab === "home" ? (
          <>
            <DashboardHome
              todayIso={datesReady ? seededStart : ""}
              orders={orders}
              menuPrices={menuPrices}
              warnedOrderIds={warnedOrderIds}
              warningCount={warningCount}
              warningsSoon={
                Boolean(datesReady && seededStart) &&
                (orders.some(
                  (order) =>
                    warnedOrderIds.includes(order.id) &&
                    order.deliveryDate >= seededStart &&
                    order.deliveryDate <= addIsoDays(seededStart, 6),
                ) ||
                  warningLines.some((line) => /short|clash|overlap/i.test(line)))
              }
              lowMargin={lowMarginItems}
              onOpen={openPage}
              onOpenOrder={openBookedOrder}
            />
            <div className="mt-4 grid gap-4">
              <GuardianPanel warnings={deskWarnings} orderCount={orders.length} shortStock={shoppingList.filter((item) => item.netToBuy > 0).length} />
              <AssistantPanel todayIso={datesReady ? seededStart : ""} orders={orders} recipes={editableRecipes} catalogue={catalogue} stock={stockOnHand} />
              <CalendarSyncCard orders={calendarSyncOrders} />
              <WixAnalyticsCard
                orders={orders}
                menuPrices={menuPrices}
                syncNote={wixSyncNote}
                syncPending={wixSyncPending}
                onSync={() => void refreshReadonlyWix()}
              />
            </div>
          </>
        ) : null}

        {session?.canAccessOpsTabs && tab === "schedule" ? (
          <section className="mt-6" role="tabpanel" aria-label="Master Schedule and Printout">
            <div className="print-only mb-4">
              <p className="text-xs font-semibold tracking-[0.14em] uppercase">Scone Tea Party Ltd</p>
              <h2 className="text-xl font-semibold">
                Master schedule · {datesReady ? `${formatDate(appliedStart)} to ${formatDate(appliedEnd)}` : "next 4 days"}
              </h2>
            </div>

            <div className="no-print mb-3">
              <h2 className="text-xl font-semibold">Schedules & printouts</h2>
              <div className="mt-3">
                <SnapshotBadge status={snapshotStatus} />
              </div>
              <div className="mt-3">
                <CalendarSyncCard orders={calendarSyncOrders} />
              </div>
            </div>

            <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex flex-col gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="From">
                    <input
                      className={controlClass}
                      type="date"
                      value={rangeStart}
                      onChange={(event) => changeRangeStart(event.target.value)}
                    />
                  </Field>
                  <Field label="To">
                    <input
                      className={controlClass}
                      type="date"
                      value={rangeEnd}
                      onChange={(event) => changeRangeEnd(event.target.value)}
                    />
                  </Field>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={shownDraftPreset === "today" ? primaryClass : secondaryClass} onClick={applyToday}>
                    Today
                  </button>
                  <button type="button" className={shownDraftPreset === "next4" ? primaryClass : secondaryClass} onClick={applyNextFourDays}>
                    Next 4 days
                  </button>
                  <button type="button" className={primaryClass} onClick={commitRange} disabled={!datesReady || draftInvalid || !pendingRange || !rangeStart || !rangeEnd}>
                    Apply
                  </button>
                </div>
                <p className="text-xs leading-5 text-[#5c5146]">
                  From, To, Today, and Next 4 days change the pending range. Apply updates the bookings, kitchen prep, and delivery run. Next 4 days is today through today + 3 days, 4 days inclusive.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={secondaryClass} onClick={() => printSection("kitchen")}>
                  <Printer aria-hidden="true" size={16} />
                  Print kitchen prep
                </button>
                <button type="button" className={secondaryClass} onClick={() => printSection("delivery")}>
                  <Printer aria-hidden="true" size={16} />
                  Print delivery run
                </button>
                <button type="button" className={secondaryClass} onClick={() => printSection("all")}>
                  <Printer aria-hidden="true" size={16} />
                  Print full pack
                </button>
              </div>
            </div>
            <p className="no-print mt-2 text-xs leading-5 text-[#5c5146]">
              In the print dialog, turn off headers and footers so each A4 page is just the cards.
            </p>
            <div className="no-print mt-3">
              <p className="text-sm leading-6 text-[#5c5146]">
                At 19:00 London time the desk takes that day&apos;s boxes, pots, and ingredients off stock for every active order. Canceled orders are left out. Each day and each order is settled once.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" className={secondaryClass} onClick={settleNow}>
                  Settle used stock
                </button>
                {settleNote ? <p className="text-sm text-[#5c5146]">{settleNote}</p> : null}
              </div>
              {Object.keys(desk.settledDate).length > 0 ? (
                <p className="mt-2 text-xs leading-5 text-[#5c5146]">{`Settled: ${Object.keys(desk.settledDate).sort().map((date) => formatDate(date)).join(", ")}.`}</p>
              ) : null}
            </div>
            <p className="mt-3 text-sm font-semibold text-[#2c241c]">
              {datesReady
                ? `Applied: ${formatDate(appliedStart)} to ${formatDate(appliedEnd)}.${appliedRangeNote(appliedPreset)}`
                : "Applied: next 4 days, today through today + 3 days, 4 days inclusive. This browser fills in the UK date."}
            </p>
            {slotClashes.map((clash) => {
              const outside = !datesReady || !appliedStart || !appliedEnd || clash.date < appliedStart || clash.date > appliedEnd;
              return (
                <p
                  key={clash.date}
                  role="alert"
                  className="mt-3 rounded-lg px-4 py-3 text-sm leading-6"
                  style={{ backgroundColor: "#fff1ef", color: "#8a2b2b", border: "1px solid #e4b4b4" }}
                >
                  {`Delivery conflict on ${formatDate(clash.date)}. ${tightSlotMessage(clash)}${outside ? ` This date is outside the applied range. Set From and To to ${formatDate(clash.date)} and click Apply to open these orders and the delivery run.` : " The orders are in the list below, and the delivery run repeats this warning."}`}
                </p>
              );
            })}
            {pendingRange ? (
              <p className="mt-1 text-sm text-[#6b3208]">
                {`Pending: ${formatDate(rangeStart)} to ${formatDate(rangeEnd)}.${appliedRangeNote(draftPreset)} Click Apply to update the bookings, kitchen prep, and delivery run.`}
              </p>
            ) : null}
            {draftInvalid ? (
              <p role="alert" className="mt-1 text-sm text-[#8a2b2b]">
                The pending start date is after the end date. Choose a range that runs forward, then click Apply.
              </p>
            ) : null}
            {bookingChips.inRange.length > 0 ? (
              <div className="no-print mt-3 flex flex-wrap gap-2">
                {bookingChips.inRange.map((date) => (
                  <button
                    key={date}
                    type="button"
                    className={rangeStart === date && rangeEnd === date ? primaryClass : secondaryClass}
                    onClick={() => showBookingDate(date)}
                  >
                    Wix booking · {formatDate(date)}
                  </button>
                ))}
              </div>
            ) : null}
            {bookingChips.outside.length > 0 ? (
              <div className="no-print mt-3">
                <button
                  type="button"
                  className={secondaryClass}
                  aria-expanded={showOutsideDates}
                  onClick={() => setShowOutsideDates((open) => !open)}
                >
                  {showOutsideDates
                    ? "Hide booking dates outside this range"
                    : `Booking dates outside ${formatDate(appliedStart)} to ${formatDate(appliedEnd)}`}
                </button>
                {showOutsideDates ? (
                  <>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {bookingChips.outside.map((date) => (
                        <button
                          key={date}
                          type="button"
                          className={rangeStart === date && rangeEnd === date ? primaryClass : secondaryClass}
                          onClick={() => showBookingDate(date)}
                        >
                          Wix booking · {formatDate(date)}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 text-xs leading-5 text-[#5c5146]">
                      Choosing one of these dates sets the pending range. Click Apply to show it in the bookings, kitchen prep, and delivery run.
                    </p>
                  </>
                ) : null}
              </div>
            ) : null}

            <p className="mt-4 text-sm text-[#5c5146]">
              Wix bookings are read from the local snapshot and are not sent back to Wix. Canceled orders stay out of
              kitchen prep, the delivery run, and the shopping list.
              {canceledInView > 0 && !showCanceled
                ? ` ${canceledInView} canceled order${canceledInView === 1 ? "" : "s"} in this range ${canceledInView === 1 ? "is" : "are"} hidden.`
                : ""}
            </p>
            <label className="no-print mt-3 inline-flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={showCanceled}
                onChange={(event) => setShowCanceled(event.target.checked)}
              />
              Show canceled orders
            </label>

            <div className="print-schedule mt-4 overflow-x-auto rounded-lg border border-[#e4d5c3] bg-[#fffaf3]">
              <div className="border-b border-[#eadfce] px-4 py-3">
                <p className="text-lg font-semibold">{datesReady ? `Total Orders = ${tableOrders.length}` : "Total Orders"}</p>
                <p className="mt-1 text-sm text-[#5c5146]">
                  {datesReady
                    ? `${tableItemCount} item${tableItemCount === 1 ? "" : "s"}${tableGuestCount > 0 ? ` · ${tableGuestCount} guests from platter sizes that state a headcount` : ""} · ${formatDate(appliedStart)} to ${formatDate(appliedEnd)}`
                    : "Next 4 days, today through today + 3 days, 4 days inclusive."}
                </p>
              </div>
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-[#eadfce] text-xs tracking-wide text-[#5c5146] uppercase">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Details</th>
                    <th className="px-3 py-2 font-semibold">When</th>
                    <th className="px-3 py-2 font-semibold">Customer</th>
                    <th className="px-3 py-2 font-semibold">Items</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {tableOrders.map((order) => {
                    const open = openOrderId === order.id;
                    const guests = orderGuestCount(order);
                    const postcode = extractPostcode(order.deliveryAddress);
                    return (
                      <Fragment key={order.id}>
                        <tr
                          id={`order-${order.id}`}
                          className="border-b border-[#f0e6d8] align-top"
                          style={
                            warnedOrderIds.includes(order.id)
                              ? { backgroundColor: "#fff1ef", color: "#8a2b2b" }
                              : isCanceledOrder(order)
                                ? { backgroundColor: "#fff1ef", color: "#6d6256" }
                                : undefined
                          }
                        >
                          <td className="px-3 py-3">
                            <button
                              type="button"
                              className="font-semibold text-[#7d3044] underline"
                              aria-expanded={open}
                              onClick={() => setOpenOrderId(open ? null : order.id)}
                            >
                              {open ? "Hide" : "Open"}
                            </button>
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            <p>{formatDate(order.deliveryDate)}</p>
                            <p>{order.deliveryWindow}</p>
                          </td>
                          <td className="px-3 py-3">
                            {staff && order.companyName && accounts.some((entry) => entry.companyName.toLowerCase() === order.companyName?.toLowerCase()) ? (
                              <button type="button" className="font-medium text-[#7d3044] underline" onClick={() => inspectClient(order.companyName ?? "")}>
                                {order.companyName}
                              </button>
                            ) : (
                              <p className="font-medium">{order.companyName ?? order.contactName}</p>
                            )}
                            <p className="text-[#5c5146]">{order.contactName}</p>
                          </td>
                          <td className="px-3 py-3">
                            <p>
                              {orderItemCount(order)} item{orderItemCount(order) === 1 ? "" : "s"}
                              {guests > 0 ? ` · ${guests} guests` : ""}
                            </p>
                            <p className="mt-1 font-semibold">
                              {gbp(order.lineItems.reduce((sum, line) => {
                                const menuPrice = menuPrices.get(line.name.trim().toLowerCase()) ?? 0;
                                const unit = line.unitPrice > 0 ? line.unitPrice : menuPrice;
                                return sum + line.quantity * unit;
                              }, 0))}
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex flex-col items-start gap-2">
                              <SourceBadge source={order.source} />
                              <CancelBadge order={order} />
                              <PaymentBadge
                                status={order.paymentStatus}
                                onPending={order.paymentStatus === "PAID" ? undefined : () => openPendingInvoice(order.id)}
                              />
                              {isCanceledOrder(order) ? null : (
                                <button
                                  type="button"
                                  className="rounded-md border border-[#d7c4b0] bg-white px-2 py-1 text-xs font-semibold"
                                  onClick={() => toggleOrderComplete(order)}
                                >
                                  {desk.completed[order.id] ? "Completed, undo" : "Mark completed"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        {open ? (
                          <tr key={`${order.id}-details`} className="border-b border-[#f0e6d8] bg-white">
                            <td className="px-4 py-4" colSpan={5}>
                              <div className="grid gap-4 sm:grid-cols-2">
                                <div className="text-sm leading-6">
                                  <p className="font-semibold">Contact</p>
                                  <p>{order.contactName}</p>
                                  <p>{order.contactPhone || "No phone on the order"}</p>
                                  <p>{order.contactEmail || "No email on the order"}</p>
                                  <p className="mt-2 font-semibold">Address</p>
                                  <p>{order.deliveryAddress}</p>
                                  <p>Postcode: {postcode || "No postcode on this address"}</p>
                                  <p className="mt-2 font-semibold">Slot</p>
                                  <p>
                                    {formatDate(order.deliveryDate)} · {order.deliveryWindow}
                                  </p>
                                  <p>{order.fulfillment === "COLLECTION" ? "Collection" : "Delivery"}</p>
                                  <p>{guests > 0 ? `${guests} guests from the platter sizes` : "Guest count is not stated on the platters"}</p>
                                </div>
                                <div className="text-sm leading-6">
                                  <p className="font-semibold">Status</p>
                                  <p>{order.id}{order.poReference ? ` · ${order.poReference}` : ""}</p>
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    <CancelBadge order={order} />
                                    <PaymentBadge
                                      status={order.paymentStatus}
                                      onPending={order.paymentStatus === "PAID" ? undefined : () => openPendingInvoice(order.id)}
                                    />
                                  </div>
                                  <p className="mt-3 font-semibold">Notes</p>
                                  <p>{order.dietaryNotes || "No notes recorded."}</p>
                                </div>
                              </div>
                              <p className="mt-3 text-sm font-semibold">Platters and items</p>
                              <ul className="mt-1 space-y-1 text-sm">
                                {order.lineItems.map((line, index) => (
                                  <li key={`${order.id}-${index}`}>
                                    {line.quantity}× {line.name}
                                    {line.variant ? `, ${line.variant}` : ""}
                                    {line.modifiers ? `, ${modifierText(line.modifiers)}` : ""}
                                    {line.specialInstructions ? `, Note: ${line.specialInstructions}` : ""}
                                  </li>
                                ))}
                              </ul>
                              <p className="mt-2 text-sm font-semibold">
                                {`Order value ${gbp(order.lineItems.reduce((sum, line) => {
                                  const menuPrice = menuPrices.get(line.name.trim().toLowerCase()) ?? 0;
                                  const unit = line.unitPrice > 0 ? line.unitPrice : menuPrice;
                                  return sum + line.quantity * unit;
                                }, 0))}`}
                              </p>
                              <p className="mt-3 text-sm font-semibold">Baking for this order</p>
                              {isCanceledOrder(order) ? (
                                <p className="mt-1 text-sm text-[#5c5146]">This order is canceled, so it is left out of the bake and the electricity cost.</p>
                              ) : (
                                <p className="mt-1 text-sm leading-6 text-[#5c5146]">
                                  {`This order's share of ${formatDate(order.deliveryDate)} oven electricity is ${gbp((bakeDays.find((day) => day.date === order.deliveryDate)?.orderElectricity[order.id] ?? 0))}. Compatible trays from every order that day share a batch, so the oven cost is split by tray and counted once in the day's profit. The batches are listed under What is being baked.`}
                                </p>
                              )}
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                  {!datesReady ? (
                    <tr>
                      <td className="px-3 py-4 text-[#5c5146]" colSpan={5}>
                        The next 4 days are being set from the UK date.
                      </td>
                    </tr>
                  ) : tableOrders.length === 0 ? (
                    <tr>
                      <td className="px-3 py-4 text-[#5c5146]" colSpan={5}>
                        No orders in this applied range.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            <h2 className="print-kitchen mt-8 text-lg font-semibold">Daily summary</h2>
            <p className="print-kitchen mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
              Each day shows the sales total and costs without labour first. Sarah at £100, extra staff, and the delivery driver sit underneath. Mileage is shown first, with the driver wage in brackets when a driver is on. Oven stages stay under What is being baked.
            </p>
            <div className="mt-3 grid gap-4">
              {bakeDays.map((day) => {
                const itemTotal = prepOrders
                  .filter((order) => order.deliveryDate === day.date)
                  .reduce((sum, order) => sum + orderItemCount(order), 0);
                return (
                <article key={day.date} className="print-card print-kitchen rounded-lg border border-[#e4d5c3] bg-white px-4 py-4">
                  <h3 className="text-lg font-semibold">{formatDate(day.date)}</h3>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Sales total</dt>
                      <dd className="text-xl font-semibold">{gbp(day.salePrice)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Order total</dt>
                      <dd className="text-xl font-semibold">{`${day.orderCount} order${day.orderCount === 1 ? "" : "s"}`}</dd>
                      <dd className="text-xs text-[#5c5146]">{`${itemTotal} item${itemTotal === 1 ? "" : "s"}`}</dd>
                    </div>
                  </dl>
                  <p className="mt-4 text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Without labour</p>
                  <dl className="mt-2 grid gap-3 sm:grid-cols-3">
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Food, boxes, pots</dt>
                      <dd className="text-xl font-semibold">{gbp(day.foodWithoutLabour)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Delivery mileage</dt>
                      <dd className="text-xl font-semibold">{gbp(day.fuelCost)}</dd>
                      <dd className="text-xs text-[#5c5146]">
                        {day.driverOn
                          ? `${day.chargedMiles.toFixed(1)} miles at £${mileage.rate.toFixed(2)} a mile (driver ${gbp(day.driverCost)} at £15/hr)`
                          : `${day.chargedMiles.toFixed(1)} miles at £${mileage.rate.toFixed(2)} a mile (no driver wage)`}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Oven electricity</dt>
                      <dd className="text-xl font-semibold">{gbp(day.electricityCost)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Profit without labour</dt>
                      <dd className="text-xl font-semibold">{gbp(day.profitWithoutLabour)}</dd>
                    </div>
                  </dl>
                  <p className="mt-4 text-xs font-semibold tracking-wide text-[#5c5146] uppercase">With labour</p>
                  <div className="mt-2 grid gap-3">
                    <div className="rounded-md border border-[#eadfce] px-3 py-3">
                      <label className="flex items-center gap-2 text-sm font-semibold">
                        <input
                          type="checkbox"
                          checked={day.sarahOpen}
                          aria-label={`Sarah working on ${formatDate(day.date)}`}
                          onChange={(event) => setSarahOpen(day.date, event.target.checked)}
                        />
                        Sarah, £100.00 for this day
                      </label>
                      <p className="mt-1 text-sm text-[#5c5146]">Turn this off when the day is closed or has no work for Sarah. It stays on while orders are going out.</p>
                    </div>
                    <div className="rounded-md border border-[#eadfce] px-3 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold">{`Extra staff ${gbp(day.extraStaffCost)}`}</p>
                        <button type="button" className={secondaryClass} onClick={() => addExtraStaff(day.date)}>
                          Add extra staff
                        </button>
                      </div>
                      {day.extraStaff.length === 0 ? (
                        <p className="mt-2 text-sm text-[#5c5146]">
                          {day.extraStaffSuggested && !day.extraStaffOn
                            ? "Suggested extra staff is turned off for this day."
                            : "No extra staff on this day."}
                        </p>
                      ) : null}
                      {day.extraStaffReasons.map((reason) => (
                        <p key={reason} className="mt-2 text-sm text-[#5c5146]">{reason}</p>
                      ))}
                      <ul className="mt-2 space-y-2">
                        {day.extraStaff.map((row) => (
                          <li key={row.id} className="flex flex-wrap items-end gap-2">
                            <label className="text-sm">
                              Hours
                              <input
                                className="mt-1 block w-24 rounded-md border border-[#e4d5c3] bg-white px-3 py-2"
                                type="number"
                                min={0}
                                max={24}
                                step={0.5}
                                value={row.hours}
                                aria-label={`Extra staff hours on ${formatDate(day.date)}`}
                                onChange={(event) => {
                                  const hours = Number(event.target.value);
                                  if (row.id === "suggested") materializeExtraStaff(day.date, hours, row.rate);
                                  else updateExtraStaff(day.date, row.id, { hours });
                                }}
                              />
                            </label>
                            <label className="text-sm">
                              £ per hour
                              <input
                                className="mt-1 block w-24 rounded-md border border-[#e4d5c3] bg-white px-3 py-2"
                                type="number"
                                min={0}
                                max={100}
                                step={0.5}
                                value={row.rate}
                                aria-label={`Extra staff rate on ${formatDate(day.date)}`}
                                onChange={(event) => {
                                  const rate = Number(event.target.value);
                                  if (row.id === "suggested") materializeExtraStaff(day.date, row.hours, rate);
                                  else updateExtraStaff(day.date, row.id, { rate });
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              className={secondaryClass}
                              onClick={() => (row.id === "suggested" ? setExtraStaffOn(day.date, false) : removeExtraStaff(day.date, row.id))}
                            >
                              Remove
                            </button>
                          </li>
                        ))}
                      </ul>
                      {day.extraStaffSuggested && !day.extraStaffOn ? (
                        <button type="button" className={`${secondaryClass} mt-2`} onClick={() => setExtraStaffOn(day.date, true)}>
                          Restore extra staff
                        </button>
                      ) : null}
                    </div>
                    <div className="rounded-md border border-[#eadfce] px-3 py-3">
                      <p className="text-sm font-semibold">{day.driverOn ? `Delivery driver ${gbp(day.driverCost)}` : "Delivery driver off"}</p>
                      {day.driverReasons.length > 0 ? (
                        <ul className="mt-1 list-disc pl-5 text-sm leading-6 text-[#5c5146]">
                          {day.driverReasons.map((reason) => (
                            <li key={reason}>{reason}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-sm text-[#5c5146]">No clash and no large order. Spaced slots, such as 10:00, 11:00, 14:00, and 17:00, stay with Sarah. A driver is suggested for overlapping windows, a slot clash, one order of £250 or more, 15 or more items, or 30 or more guests.</p>
                      )}
                      <p className="mt-1 text-sm text-[#5c5146]">
                        {day.driverOn
                          ? `${(day.driverMinutes / 60).toFixed(1)} hours at £15.00 an hour. Mileage stays separate at £${mileage.rate.toFixed(2)} a mile.`
                          : day.driverSuggested
                            ? "The driver wage is left off this day. Mileage is still charged."
                            : "Mileage is still charged when this day has miles."}
                      </p>
                      <button type="button" className={`${secondaryClass} mt-2`} onClick={() => setDriverOn(day.date, !day.driverOn)}>
                        {day.driverOn ? "Remove driver" : day.driverSuggested ? "Restore driver" : "Add driver"}
                      </button>
                    </div>
                  </div>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Day profit</dt>
                      <dd className="text-xl font-semibold">{gbp(day.profit)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Day margin</dt>
                      <dd className="text-xl font-semibold">{`${day.marginPercent}%`}</dd>
                    </div>
                  </dl>
                </article>
                );
              })}
              {!datesReady ? (
                <p className="print-kitchen text-sm text-[#5c5146]">The next 4 days are being set from the UK date.</p>
              ) : bakeDays.length === 0 ? (
                <p className="print-kitchen text-sm text-[#5c5146]">Nothing to bake in this applied range.</p>
              ) : null}
            </div>

            <details className="print-expand print-kitchen mt-4 rounded-lg border border-[#e4d5c3] bg-white px-4 py-3">
              <summary className="cursor-pointer text-sm font-semibold">What is being baked</summary>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-[#5c5146]">
                {`Compatible items share an oven. One oven holds ${TRAYS_PER_OVEN} trays and both ovens hold ${TRAYS_BOTH_OVENS}. Oven time sets the electricity for the day. Pay for the day is Sarah's £100, not a rate per tray. Quiche keeps a 30-minute pre-bake and then a 40-minute bake.`}
              </p>
              <div className="mt-3 grid gap-4">
                {bakeDays.map((day) => (
                  <div key={`${day.date}-bake`}>
                    <h3 className="font-semibold">{formatDate(day.date)}</h3>
                    <BakeTimeline plan={day.plan} />
                  </div>
                ))}
              </div>
            </details>

            <details className="print-expand print-kitchen mt-4 rounded-lg border border-[#e4d5c3] bg-white px-4 py-3">
              <summary className="cursor-pointer text-sm font-semibold">Kitchen prep sheet</summary>
            <p className="print-kitchen mt-1 text-sm text-[#5c5146]">
              Quantities grouped by item, variant, and modifiers.
            </p>
            <div className="mt-3 grid gap-3">
              {prepRows.map((row) => (
                <article key={row.key} className="print-card print-kitchen rounded-lg border border-[#e4d5c3] bg-white px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{row.name}</h3>
                      <p className="text-sm text-[#5c5146]">
                        {row.variant} · {row.modifiers}
                      </p>
                      <p className="mt-1 text-xs text-[#5c5146]">Orders {row.orderIds.join(", ")}</p>
                    </div>
                    <p className="text-2xl font-semibold tabular-nums">{row.quantity}</p>
                  </div>
                </article>
              ))}
              {!datesReady ? (
                <p className="print-kitchen text-sm text-[#5c5146]">The next 4 days are being set from the UK date.</p>
              ) : prepRows.length === 0 ? (
                <p className="print-kitchen text-sm text-[#5c5146]">Nothing to prep.</p>
              ) : null}
            </div>
            </details>

            <details className="print-expand print-delivery mt-8 rounded-lg border border-[#e4d5c3] bg-white px-4 py-3">
            <summary className="cursor-pointer text-lg font-semibold">Delivery run sheet</summary>
            <p className="mt-3 text-sm text-[#5c5146]">
              One card per day, starting from Silverdale (ST5). Booked times are compared with the shorter route loop. The mileage rate and a mile figure can be changed here. They stay in this browser.
              {!datesReady
                ? " The next 4 days are being set from the UK date."
                : ` ${dayPlans.length} day${dayPlans.length === 1 ? "" : "s"} with drops in this ${inclusiveDayCount(appliedStart, appliedEnd)}-day range.`}
            </p>
            <label className="no-print mt-4 block max-w-xs text-sm font-semibold">
              Mileage £ per mile
              <input
                className="mt-1 block w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm font-normal"
                type="number"
                min={0.05}
                max={5}
                step={0.01}
                value={mileage.rate}
                aria-label="Mileage pounds per mile"
                onChange={(event) => setMileageRate(Number(event.target.value))}
              />
            </label>
            <p className="mt-2 text-sm text-[#5c5146]">
              {deliveryNotes.key === deliveryKey && deliveryNotes.source === "llm"
                ? "Language-model wording. The minutes and pounds stay the desk figures."
                : "Desk figures. A language-model key is not in use for this delivery time."}
            </p>
            <div className="mt-3 grid gap-4">
              {dayPlans.map((day) => {
                const summary = routeNotes.key === routeKey ? (routeNotes.notes[day.date] ?? day.summary) : day.summary;
                const bake = bakeDays.find((entry) => entry.date === day.date);
                const hours = Math.round(((bake?.deliveryMinutes ?? 0) / 60) * 10) / 10;
                const advice = deliveryNotes.key === deliveryKey ? deliveryNotes.notes[day.date] : "";
                return (
                  <details key={day.date} className="print-expand print-card print-delivery rounded-lg border border-[#e4d5c3] bg-white px-4 py-4">
                    <summary className="cursor-pointer">
                      <span className="block text-sm font-semibold tracking-wide text-[#7d3044]">From Silverdale (ST5)</span>
                      <span className="block text-lg font-semibold">{formatDate(day.date)}</span>
                      <span className="mt-1 block text-sm font-normal text-[#5c5146]">
                        {`${(bake?.chargedMiles ?? day.bookedMiles).toFixed(1)} miles${bake?.driverOn ? ` · driver ${gbp(bake.driverCost)}` : bake?.driverSuggested ? " · driver removed" : ""}${day.tightSlots.length >= 3 ? " · delivery conflict" : ""}`}
                      </span>
                    </summary>
                    {day.bookedSequence.length > 0 ? (
                      <p className="mt-1 text-sm text-[#5c5146]">
                        {day.aligned
                          ? `Booked-time loop ${day.bookedMiles.toFixed(1)} miles.`
                          : `Booked-time loop ${day.bookedMiles.toFixed(1)} miles. Shorter loop ${day.efficientMiles.toFixed(1)} miles.`}
                      </p>
                    ) : null}
                    <label className="no-print mt-3 block max-w-xs text-sm font-semibold">
                      Miles for this day
                      <input
                        className="mt-1 block w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm font-normal"
                        type="number"
                        min={0}
                        max={500}
                        step={0.1}
                        value={mileage.overrides[day.date] ?? ""}
                        placeholder={day.bookedMiles.toFixed(1)}
                        aria-label={`Miles for ${formatDate(day.date)}`}
                        onChange={(event) => setMileOverride(day.date, event.target.value === "" ? null : Number(event.target.value))}
                      />
                    </label>
                    <p className="mt-2 text-sm text-[#5c5146]">
                      {`Mileage ${gbp(bake?.fuelCost ?? 0)} for ${(bake?.chargedMiles ?? day.bookedMiles).toFixed(1)} miles at £${mileage.rate.toFixed(2)} a mile${bake?.driverOn ? ` (driver ${gbp(bake.driverCost)} at £15/hr, ${hours.toFixed(1)} ${hours === 1 ? "hour" : "hours"})` : bake?.driverSuggested ? " (driver removed)" : ""}. Sarah's £100 stays on the daily summary.`}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-[#5c5146]">{advice || bake?.deliveryNote}</p>
                    {day.tightSlots.length >= 3 ? (
                      <p
                        role="alert"
                        className="mt-3 rounded-lg px-4 py-3 text-sm leading-6"
                        style={{ backgroundColor: "#fff1ef", color: "#8a2b2b", border: "1px solid #e4b4b4" }}
                      >
                        {`Delivery conflict on ${formatDate(day.date)}. ${tightSlotMessage({ date: day.date, area: "Stoke-on-Trent", withinMinutes: 5, stops: day.tightSlots })}`}
                      </p>
                    ) : null}
                    <details className="print-expand mt-3 rounded-lg border border-[#e4d5c3] bg-[#fffaf3] px-3 py-2">
                      <summary className="cursor-pointer text-sm font-semibold">Route, stops, and advice</summary>
                    <div className="mt-3 rounded-lg border border-[#e7c9a1] bg-[#fff8ee] px-3 py-3">
                      <h4 className="text-sm font-semibold text-[#6b3208]">AI Route & Time Advice</h4>
                      <p className="mt-1 text-sm leading-6 text-[#3d342b]">{summary}</p>
                      {day.rings.length > 0 ? (
                        <ul className="mt-2 space-y-1 text-sm leading-6">
                          {day.rings.map((ring) => (
                            <li key={ring.id}>
                              Ring {ring.customer}
                              {ring.company ? ` (${ring.company})` : ""} · {ring.postcode}. Current time {ring.currentWindow}. Suggested time {ring.suggestedWindow}.
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                    {day.bookedSequence.length > 0 ? (
                      <div className="mt-3">
                        <h4 className="text-sm font-semibold">Booked delivery-time order</h4>
                        <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
                          {day.bookedSequence.map((stop) => (
                            <li key={`${day.date}-booked-${stop.id}`}>
                              {stop.window} · {stop.customer}
                              {stop.company ? ` · ${stop.company}` : ""} · {stop.postcode}
                              {stop.rough ? " · approximate position" : ""}
                            </li>
                          ))}
                        </ol>
                      </div>
                    ) : null}
                    {!day.aligned && day.efficientSequence.length > 0 ? (
                      <div className="mt-3">
                        <h4 className="text-sm font-semibold">Shorter geographic order</h4>
                        <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
                          {day.efficientSequence.map((stop) => (
                            <li key={`${day.date}-short-${stop.id}`}>
                              {stop.window} · {stop.customer}
                              {stop.company ? ` · ${stop.company}` : ""} · {stop.postcode}
                            </li>
                          ))}
                        </ol>
                      </div>
                    ) : null}
                    {day.collections.length > 0 ? (
                      <div className="mt-3">
                        <h4 className="text-sm font-semibold">Collections at Knutton (ST5)</h4>
                        <ul className="mt-1 space-y-1 text-sm">
                          {day.collections.map((stop) => (
                            <li key={`${day.date}-collection-${stop.id}`}>
                              {stop.window} · {stop.customer}
                              {stop.company ? ` · ${stop.company}` : ""}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    </details>
                  </details>
                );
              })}
              {!datesReady ? (
                <p className="text-sm text-[#5c5146]">The next 4 days are being set from the UK date.</p>
              ) : dayPlans.length === 0 ? (
                <p className="text-sm text-[#5c5146]">No drops in this applied range.</p>
              ) : null}
            </div>
            </details>
          </section>
        ) : null}

        {session?.canAccessOpsTabs && (tab === "ingredients" || tab === "trolley") ? (
          <section
            className="mt-6"
            role="tabpanel"
            aria-label={tab === "ingredients" ? "Ingredients" : "Complete shopping list"}
          >
            <h2 className="mb-4 text-xl font-semibold">
              {tab === "ingredients" ? "Ingredients" : "Complete shopping list"}
            </h2>
            {tab === "trolley" ? (
            <>
            <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="grid flex-1 gap-4 sm:grid-cols-2">
                <Field label="From">
                  <input
                    className={controlClass}
                    type="date"
                    value={rangeStart}
                    onChange={(event) => changeRangeStart(event.target.value)}
                  />
                </Field>
                <Field label="To">
                  <input
                    className={controlClass}
                    type="date"
                    value={rangeEnd}
                    onChange={(event) => changeRangeEnd(event.target.value)}
                  />
                </Field>
              </div>
              <button type="button" className={primaryClass} onClick={commitRange} disabled={!datesReady || draftInvalid || !pendingRange || !rangeStart || !rangeEnd}>
                Apply
              </button>
            </div>
            <p className="mt-3 text-sm font-semibold text-[#2c241c]">
              {datesReady
                ? `Applied: ${formatDate(appliedStart)} to ${formatDate(appliedEnd)}.`
                : "Applied: next 4 days, today through today + 3 days, 4 days inclusive."}
            </p>
            {pendingRange ? (
              <p className="mt-1 text-sm text-[#6b3208]">
                {`Pending: ${formatDate(rangeStart)} to ${formatDate(rangeEnd)}. Click Apply to update this list.`}
              </p>
            ) : null}

            <div className="no-print mt-4 flex flex-wrap items-end justify-between gap-3">
              <label className="block min-w-[16rem] flex-1 text-sm">
                <span className="mb-1 block font-medium">Search used supplies</span>
                <input
                  className={controlClass}
                  value={supplySearch}
                  onChange={(event) => setSupplySearch(event.target.value)}
                  placeholder="Search ingredients and boxes"
                  aria-label="Search used supplies"
                />
              </label>
              <button
                type="button"
                className={secondaryClass}
                aria-expanded={showStockAmend}
                onClick={() => setShowStockAmend((open) => !open)}
              >
                {showStockAmend ? "Hide stock editor" : "Amend stock"}
              </button>
            </div>
            {showStockAmend ? (
              <StockAmend catalogue={catalogue} required={requiredStock} stock={stockOnHand} onChange={setStockOnHand} />
            ) : null}

            {draftInvalid ? (
              <p role="alert" className="mt-4 text-sm text-[#8a2b2b]">
                The pending start date is after the end date. Choose a range that runs forward, then click Apply.
              </p>
            ) : (
              <p className="mt-4 text-sm text-[#5c5146]">
                {!datesReady
                  ? "The next 4 days are being set from the UK date."
                  : `${rangedOrders.length} order${rangedOrders.length === 1 ? "" : "s"} from ${formatDate(appliedStart)} to ${formatDate(appliedEnd)}, including local mock orders and Wix bookings in that applied range${rangedOrders.length > 0 ? `: ${rangedOrders.map((order) => order.id).join(", ")}.` : "."}`}
              </p>
            )}
            </>
            ) : null}

            {tab === "ingredients" ? (
              <div className="mt-4">
                <IngredientsPanel
                  catalogue={catalogue}
                  stock={stockOnHand}
                  confirmed={desk.confirmedIngredients}
                  onChangeCatalogue={setCatalogue}
                  onChangeStock={setStockOnHand}
                  onChangeConfirmed={(next) => updateDeskEdits((edits) => ({ ...edits, confirmedIngredients: next }))}
                />
                <h2 className="mt-8 text-lg font-semibold">Raw ingredients, rounded up to shop packs</h2>
                <p className="mt-1 text-sm leading-6 text-[#5c5146]">
                  Each ordered platter or portion uses one recipe unit from the matrix. Required is that
                  amount. Net to buy subtracts what is in stock, then packs round up to the shop pack.
                  Covered lines stay visible at 0. Packaging from other suppliers is listed here
                  and on the complete shopping list with its saved supplier link. An extra large sandwich platter is 10
                  sandwiches and uses 1 seeded loaf plus 1 farmhouse loaf. A standard loaf platter is also
                  10 sandwiches. Smaller boxes keep their own count: small and children&apos;s platters are 5,
                  the large classic platter is 8, gluten-free is 8, brioche and bagels are 8, and bread buns
                  are 12.
                  {ingredientModel.sandwiches > 0
                    ? ` This range makes ${ingredientModel.sandwiches} sandwiches.`
                    : ""}
                </p>
                <div className="print-card mt-4 overflow-x-auto rounded-lg border border-[#e4d5c3] bg-white">
                  <table className="w-full min-w-[1100px] text-left text-sm">
                    <thead className="border-b border-[#eadfce] text-xs tracking-wide text-[#5c5146] uppercase">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Ingredient</th>
                        <th className="px-3 py-2 font-semibold">Pack</th>
                        <th className="px-3 py-2 font-semibold">Required</th>
                        <th className="px-3 py-2 font-semibold">In stock</th>
                        <th className="px-3 py-2 font-semibold">Net to buy</th>
                        <th className="px-3 py-2 font-semibold">Packs to buy</th>
                        <th className="px-3 py-2 font-semibold">Cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleStockRows.map((row) => (
                        <tr key={row.key} className="border-b border-[#f0e6d8]">
                          <td className="px-3 py-3 font-medium">{row.ingredient}</td>
                          <td className="px-3 py-3">
                            {row.packLabel} ({formatNumber(row.packSize)} {unitWord(row.packSize, row.unit)})
                            {(() => {
                              const link = shoppingLinkFor({
                                name: row.ingredient,
                                supplier: row.supplier,
                                shoppingUrl: row.url,
                                channel: row.channel,
                              });
                              return (
                                <>
                                  {" "}
                                  <a className="font-semibold text-[#7d3044] underline" href={link.href} target="_blank" rel="noopener noreferrer">
                                    {link.saved ? "Open supplier link" : "Search link"}
                                  </a>
                                  {row.supplier ? ` · ${row.supplier}` : ""}
                                </>
                              );
                            })()}
                          </td>
                          <td className="px-3 py-3 tabular-nums">
                            {formatNumber(row.rawAmount)} {unitWord(row.rawAmount, row.unit)}
                          </td>
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-2">
                              <input
                                className="w-24 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm tabular-nums"
                                type="number"
                                min="0"
                                step="1"
                                value={row.inStock}
                                aria-label={`${row.ingredient} in stock`}
                                onChange={(event) => {
                                  const next = Math.max(0, Number(event.target.value) || 0);
                                  setStockOnHand((current) => ({ ...current, [row.key]: next }));
                                }}
                              />
                              <span className="text-xs text-[#5c5146]">{row.unit}</span>
                              <button
                                type="button"
                                className="text-xs font-semibold text-[#7d3044] underline"
                                onClick={() =>
                                  setStockOnHand((current) => {
                                    const next = { ...current };
                                    delete next[row.key];
                                    return next;
                                  })
                                }
                              >
                                Clear
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-3 tabular-nums">
                            {formatNumber(row.netAmount)} {unitWord(row.netAmount, row.unit)}
                            {row.netPacks === 0 ? (
                              <span className="ml-2 inline-flex rounded-full bg-[#e5f4ea] px-2 py-0.5 text-xs font-bold text-[#1f6b45]">
                                Covered
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-3 text-lg font-semibold tabular-nums">{row.netPacks}</td>
                          <td className="px-3 py-3 font-semibold tabular-nums">{gbp(row.netPacks * row.packPrice)}</td>
                        </tr>
                      ))}
                      {visibleStockRows.length === 0 ? (
                        <tr>
                          <td className="px-3 py-4 text-[#5c5146]" colSpan={7}>
                            No recipe lines fall in this range.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
                {ingredientModel.uncovered.length > 0 ? (
                  <div className="mt-4 rounded-lg border border-[#e7c9a1] bg-[#fff8ee] px-4 py-3 text-sm">
                    <p className="font-semibold text-[#6b3208]">No recipe on file</p>
                    <ul className="mt-2 list-disc pl-5 text-[#6b3208]">
                      {ingredientModel.uncovered.map((item) => (
                        <li key={item.name}>
                          {item.quantity}× {item.name} is not in the shop list.
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="mt-4">
                <div className="no-print flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={primaryClass}
                    onClick={orderFromMorrisons}
                    disabled={orderList.length === 0}
                  >
                    Order from Morrisons
                  </button>
                  <button type="button" className={secondaryClass} onClick={openSupplierLinks} disabled={restockList.length === 0}>
                    Open supplier links
                  </button>
                  <button
                    type="button"
                    className={secondaryClass}
                    onClick={() => setOrderNote(rememberSupplierOrder(restockList))}
                    disabled={restockList.length === 0}
                  >
                    Save supplier order
                  </button>
                  <MorrisonsWizard />
                  <button
                    type="button"
                    className={secondaryClass}
                    onClick={copyShoppingList}
                    disabled={restockList.length === 0}
                  >
                    <ClipboardCopy aria-hidden="true" size={16} />
                    {copied ? "Copied" : "Copy complete shopping list"}
                  </button>
                  <button
                    type="button"
                    className={secondaryClass}
                    onClick={downloadShoppingList}
                    disabled={restockList.length === 0}
                  >
                    Download shopping-list.json
                  </button>
                </div>
                <p className="mt-3 text-sm leading-6 text-[#5c5146]">
                  The complete shopping list gathers every ingredient that still needs buying in this range, from Morrisons and from other suppliers. Each row opens the saved supplier link. When no link is saved, it opens a search for that item.
                </p>
                {orderNote ? <p className="mt-3 text-sm leading-6 text-[#3d342b]">{orderNote}</p> : null}
                <details className="no-print mt-4 rounded-lg border border-[#e4d5c3] bg-white">
                  <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Userscript setup</summary>
                  <div className="space-y-3 px-4 pb-4 text-sm leading-6 text-[#3d342b]">
                    <ol className="list-decimal space-y-1 pl-5">
                      <li>Install Tampermonkey or Violentmonkey in Chrome.</li>
                      <li>Click Copy userscript code, create a new script, paste, and save.</li>
                      <li>Click Order from Morrisons, then Load from Clipboard in the Morrisons helper. You sign in and pay yourself.</li>
                    </ol>
                    <p>
                      <a className="font-semibold text-[#6b3208] underline" href="/morrisons-helper-test">
                        Open the local dry run
                      </a>{" "}
                      to try the floating panel on mock product and search controls before installing the script in Chrome.
                    </p>
                    <button type="button" className={secondaryClass} onClick={copyUserscript}>
                      <ClipboardCopy aria-hidden="true" size={16} />
                      {scriptCopied ? "Copied" : "Copy userscript code"}
                    </button>
                  </div>
                </details>
                {copyError ? (
                  <p role="alert" className="mt-3 text-sm text-[#8a2b2b]">
                    {copyError}
                  </p>
                ) : null}
                <div className="print-card mt-4 overflow-x-auto rounded-lg border border-[#e4d5c3] bg-white">
                  <table className="w-full min-w-[980px] text-left text-sm">
                    <thead className="border-b border-[#eadfce] text-xs tracking-wide text-[#5c5146] uppercase">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Ingredient</th>
                        <th className="px-3 py-2 font-semibold">Required</th>
                        <th className="px-3 py-2 font-semibold">In stock</th>
                        <th className="px-3 py-2 font-semibold">Net to buy</th>
                        <th className="px-3 py-2 font-semibold">Trolley packs</th>
                        <th className="px-3 py-2 font-semibold">Supplier link</th>
                        <th className="px-3 py-2 font-semibold">Added</th>
                      </tr>
                    </thead>
                    <tbody>
                      {restockList.map((item) => {
                        const progressKey = trolleyProgressKey(item);
                        const added = trolleyAdded[progressKey] === true;
                        const status = stockStatus(item.inStock, item.required);
                        return (
                          <tr key={progressKey} className="border-b border-[#f0e6d8]" style={stockRowStyle(item.inStock, item.required)}>
                            <td className="px-3 py-3 font-medium">
                              {item.name}
                              <span className="mt-1 block text-xs font-semibold">{item.supplier}</span>
                              <span className="mt-1 block text-xs font-semibold">{status}</span>
                            </td>
                            <td className="px-3 py-3 tabular-nums">
                              {formatNumber(item.required)} {unitWord(item.required, item.requiredUnit)}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex items-center gap-2">
                                <input
                                  className="w-24 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm tabular-nums"
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.inStock}
                                  aria-label={`${item.name} in stock`}
                                  onChange={(event) => {
                                    const next = Math.max(0, Number(event.target.value) || 0);
                                    setStockOnHand((current) => ({ ...current, [item.stockKey]: next }));
                                  }}
                                />
                                <span className="text-xs">{unitWord(item.inStock, item.requiredUnit)}</span>
                              </div>
                            </td>
                            <td className="px-3 py-3 tabular-nums">
                              {formatNumber(item.netToBuy)} {unitWord(item.netToBuy, item.requiredUnit)}
                              {item.trolleyPacks === 0 ? (
                                <span className="ml-2 inline-flex rounded-full bg-[#e5f4ea] px-2 py-0.5 text-xs font-bold text-[#1f6b45]">
                                  Covered
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3 py-3 text-lg font-semibold tabular-nums">{item.trolleyPacks}</td>
                            <td className="px-3 py-3">
                              <a
                                className="font-semibold text-[#7d3044] underline"
                                href={item.shoppingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {item.savedLink ? "Open supplier link" : "Search link"}
                              </a>
                            </td>
                            <td className="px-3 py-3">
                              {item.trolleyPacks > 0 ? (
                                <label className="inline-flex items-center gap-2 text-sm">
                                  <input
                                    type="checkbox"
                                    checked={added}
                                    aria-label={`Added ${item.name} to trolley`}
                                    onChange={(event) =>
                                      setTrolleyAdded((current) => ({ ...current, [progressKey]: event.target.checked }))
                                    }
                                  />
                                  Added to trolley
                                </label>
                              ) : null}
                            </td>
                          </tr>
                        );
                      })}
                      {restockList.length === 0 ? (
                        <tr>
                          <td className="px-3 py-4 text-[#5c5146]" colSpan={7}>
                            Nothing needs restocking in this range.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
                <section className="mt-6" aria-label="Past supplier orders">
                  <h3 className="text-lg font-semibold">Past supplier orders</h3>
                  <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
                    Orders saved from this shopping list stay here. Confirmed arrived adds the bought amount to each ingredient stock count and then locks that order so it cannot add stock again.
                  </p>
                  {supplierOrders.length === 0 ? (
                    <p className="mt-3 text-sm text-[#5c5146]">No supplier orders saved yet. Save supplier order, Order from Morrisons, or Open supplier links to keep one here.</p>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {supplierOrders.map((order) => {
                        const arrived = Boolean(order.arrivedAt);
                        return (
                          <article key={order.id} className="rounded-lg border border-[#e4d5c3] bg-white p-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div>
                                <h4 className="font-semibold">{order.supplier}</h4>
                                <p className="text-sm text-[#5c5146]">
                                  {arrived
                                    ? `Arrived ${formatDate(order.arrivedAt.slice(0, 10))}. Saved ${formatDate(order.savedAt.slice(0, 10))}.`
                                    : `Waiting. Saved ${formatDate(order.savedAt.slice(0, 10))}.`}
                                </p>
                              </div>
                              <button
                                type="button"
                                className={secondaryClass}
                                disabled={arrived}
                                onClick={() => confirmSupplierArrived(order.id)}
                              >
                                {arrived ? "Arrived" : "Confirmed arrived"}
                              </button>
                            </div>
                            <ul className="mt-3 space-y-1 text-sm">
                              {order.lines.map((line) => (
                                <li key={`${order.id}-${line.stockKey}`}>
                                  {`${line.name}: ${line.packs} packs, adds ${formatNumber(line.quantity)} ${unitWord(line.quantity, line.unit)} to stock`}
                                </li>
                              ))}
                            </ul>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
                <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm leading-6 text-[#3d342b]">
                  <li>Click Order from Morrisons. Packs still to buy are copied, and groceries.morrisons.com opens in a new tab. Chrome uses its own saved sign-in.</li>
                  <li>In the helper, click Load from Clipboard. A saved product link opens directly. A line without one searches for the item name.</li>
                  <li>Tick Added to trolley here as you go. Checkout and payment stay on the Morrisons site for you to confirm.</li>
                </ol>
                <pre className="print-card mt-4 max-h-[32rem] overflow-auto rounded-lg border border-[#e4d5c3] bg-[#fffaf3] p-4 text-xs leading-5">
                  {JSON.stringify(shoppingListExport(shoppingList), null, 2)}
                </pre>
              </div>
            )}
          </section>
        ) : null}

        {session?.canAccessOpsTabs && tab === "accounts" ? (
          <>
          <CorporateAccountsPanel
            view="summary"
            onOpenBook={() => openBackend("invoices")}
            orders={orders}
            historicalOrders={historicalOrders}
            catalog={catalog}
            matrix={liveMatrix}
            catalogue={catalogue}
            recipes={editableRecipes}
            bakeSettings={bakeSettings}
            defaultFrom={initialStart}
            defaultTo={initialEnd}
          />
          </>
        ) : null}

        {session?.canAccessOpsTabs && tab === "supplies" ? (
          <>
            <h2 className="mt-6 text-xl font-semibold">Ingredients & suppliers</h2>
            <SupplierAdmin catalogue={catalogue} onChangeCatalogue={setCatalogue} />
            <StockAmend catalogue={catalogue} required={requiredStock} stock={stockOnHand} onChange={setStockOnHand} />
          </>
        ) : null}

        {session?.canAccessOpsTabs && tab === "cups" ? (
          <div className="mt-6">
            <h2 className="text-xl font-semibold">Cups Direct</h2>
            <CupsDirectBoxes
              catalogue={catalogue}
              stock={stockOnHand}
              onChangeCatalogue={setCatalogue}
              onChangeStock={setStockOnHand}
            />
          </div>
        ) : null}

        {session?.canAccessOpsTabs && tab === "add-supplier" ? (
          <AddSupplierPanel
            onAdded={(name) => {
              setSupplierPage(name);
              setTab("supplier");
            }}
          />
        ) : null}

        {session?.canAccessOpsTabs && tab === "supplier" ? <SupplierOrderPage supplier={supplierPage} /> : null}

        {session?.canAccessOpsTabs && tab === "templates" ? <MenuTemplateEditor catalog={websiteCatalog} /> : null}

        {session?.canAccessOpsTabs && tab === "menu" ? (
          <>
          <MenuItemsPanel
            catalog={websiteCatalog}
            catalogue={catalogue}
            recipes={editableRecipes}
            orders={orders}
            stock={stockOnHand}
            todayIso={datesReady ? seededStart : ""}
            onChangeRecipes={setEditableRecipes}
            onChangeCatalog={setWebsiteCatalog}
            onChangeCatalogue={setCatalogue}
            onChangeStock={setStockOnHand}
            bakeSettings={bakeSettings}
            onChangeBakeSettings={setBakeSettings}
          />
          <MenuTemplateEditor catalog={websiteCatalog} />
          </>
        ) : null}

        {session?.canAccessOpsTabs && tab === "warnings" ? (
          <WarningsPanel
            orders={orders}
            recipes={editableRecipes}
            catalogue={catalogue}
            stock={stockOnHand}
            catalogItems={websiteCatalog.items}
            todayIso={datesReady ? seededStart : ""}
            bakeSettings={bakeSettings}
          />
        ) : null}

        {session?.canAccessOpsTabs && tab === "overheads" ? <OverheadsPanel /> : null}

        {staff && tab === "backend" ? (
          <div className="space-y-6">
            <h2 className="mt-6 text-xl font-semibold">Backend analytics and modeling</h2>
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Backend sections">
              {([
                ["sync", "Sync sites"],
                ["receipts", "Receipts and scanner"],
                ["invoices", "Invoices"],
                ["accounts", "Accounts"],
                ["ai", "AI"],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={backendPane === id}
                  className={backendPane === id ? primaryClass : secondaryClass}
                  onClick={() => setBackendPane(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            {backendPane === "sync" ? (
              <div className="space-y-4">
                <p className="max-w-3xl text-sm leading-6 text-[#5c5146]">
                  Staff sign-in starts a read-only Wix check. If Wix is not configured or cannot be reached, the saved snapshot stays in place. Push to Wix stays locked.
                </p>
                <WixAnalyticsCard
                  orders={orders}
                  menuPrices={menuPrices}
                  syncNote={wixSyncNote}
                  syncPending={wixSyncPending}
                  onSync={() => void refreshReadonlyWix()}
                />
              </div>
            ) : null}
            {backendPane === "receipts" ? (
              <div>
                {receiptNote ? <p className="mb-3 text-sm leading-6 text-[#5c5146]">{receiptNote}</p> : null}
                <ReceiptScanner />
              </div>
            ) : null}
            {backendPane === "invoices" ? (
              <CorporateAccountsPanel
                view="book"
                orders={orders}
                historicalOrders={historicalOrders}
                catalog={catalog}
                matrix={liveMatrix}
                catalogue={catalogue}
                recipes={editableRecipes}
                bakeSettings={bakeSettings}
                defaultFrom={initialStart}
                defaultTo={initialEnd}
                menuPrices={menuPrices}
                logo={brandLogo}
                pendingOrderId={pendingInvoiceId}
                part="invoices"
              />
            ) : null}
            {backendPane === "accounts" ? (
              <div className="space-y-8">
                <CorporateAccountsPanel
                  view="summary"
                  onOpenBook={() => setBackendPane("invoices")}
                  orders={orders}
                  historicalOrders={historicalOrders}
                  catalog={catalog}
                  matrix={liveMatrix}
                  catalogue={catalogue}
                  recipes={editableRecipes}
                  bakeSettings={bakeSettings}
                  defaultFrom={initialStart}
                  defaultTo={initialEnd}
                />
                <CorporateAccountsPanel
                  view="book"
                  part="ledger"
                  orders={orders}
                  historicalOrders={historicalOrders}
                  catalog={catalog}
                  matrix={liveMatrix}
                  catalogue={catalogue}
                  recipes={editableRecipes}
                  bakeSettings={bakeSettings}
                  defaultFrom={initialStart}
                  defaultTo={initialEnd}
                  menuPrices={menuPrices}
                />
                <BusinessOverviewPanel
                  orders={orders}
                  historicalOrders={historicalOrders}
                  recipes={editableRecipes}
                  catalogue={catalogue}
                  bakeSettings={bakeSettings}
                  todayIso={datesReady ? seededStart : ""}
                  catalogItems={websiteCatalog.items}
                  snapshotCoverage={snapshotCoverage}
                />
                <OverheadsPanel adviseVat />
              </div>
            ) : null}
            {backendPane === "ai" ? (
              <div className="space-y-4">
                <SiteAdvicePanel orders={orders} menuPrices={menuPrices} quietDates={quietDates} />
                <GuardianPanel warnings={deskWarnings} orderCount={orders.length} shortStock={shoppingList.filter((item) => item.netToBuy > 0).length} />
                <AssistantPanel todayIso={datesReady ? seededStart : ""} orders={orders} recipes={editableRecipes} catalogue={catalogue} stock={stockOnHand} />
                <MarketingPanel menuNames={websiteCatalog.items.filter((item) => item.visible).slice(0, 6).map((item) => item.name)} quietDates={quietDates} />
              </div>
            ) : null}
          </div>
        ) : null}
      </main>
    </div>
  );
}
