import {
  potCatalogueId,
  potStockKey,
  stockDrawForOrder,
  type CatalogueItem,
  type EditableRecipe,
  type PotSize,
  type SupplyUnit,
} from "@/lib/costing";
import { resolvedCupsBoxType } from "@/lib/cups-direct";
import { addIsoDays } from "@/lib/uk-date";

export interface AssistantLine {
  catalogItemId?: string;
  name: string;
  quantity: number;
}

export interface AssistantOrder {
  id: string;
  deliveryDate: string;
  deliveryWindow: string;
  fulfillment: string;
  status: string;
  lines: AssistantLine[];
}

export interface AssistantRecipe {
  itemId: string;
  itemName: string;
  boxType: string;
  coversUnits?: number;
  potSize?: string;
  potCount?: number;
  lines: Array<{ catalogueId: string; quantity: number }>;
}

export interface AssistantCatalogueItem {
  id: string;
  name: string;
  packLabel: string;
  unit: string;
}

export interface WeekOrderRow {
  id: string;
  deliveryDate: string;
  deliveryWindow: string;
  fulfillment: string;
  itemCount: number;
  items: string[];
}

export interface WeekShortfall {
  kind: "box" | "pot" | "ingredient";
  label: string;
  required: number;
  stock: number;
  deficit: number;
  unit: string;
}

export interface AssistantWeek {
  today: string;
  through: string;
  orderCount: number;
  orders: WeekOrderRow[];
  boxes: WeekShortfall[];
  pots: WeekShortfall[];
  ingredients: WeekShortfall[];
  ingredientShortfallCount: number;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const POT_SIZES = ["1", "2", "3", "4"] as const;
const UNITS = new Set<SupplyUnit>(["g", "ml", "loaves", "units"]);

export function longDeskDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function amountText(value: number): string {
  const rounded = round3(value);
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
}

function readStock(stock: Record<string, number>, key: string, legacy?: string): number {
  const amount = stock[key];
  if (typeof amount === "number" && Number.isFinite(amount)) return Math.max(0, amount);
  if (!legacy) return 0;
  const older = stock[legacy];
  return typeof older === "number" && Number.isFinite(older) ? Math.max(0, older) : 0;
}

function asUnit(value: string): SupplyUnit {
  return UNITS.has(value as SupplyUnit) ? (value as SupplyUnit) : "units";
}

function toRecipe(recipe: AssistantRecipe): EditableRecipe {
  const potSize = POT_SIZES.includes(recipe.potSize as PotSize) ? (recipe.potSize as PotSize) : undefined;
  return {
    itemId: recipe.itemId,
    itemName: recipe.itemName,
    sandwichesPerUnit: 0,
    boxType: recipe.boxType,
    notes: "",
    constantCost: 0,
    coversUnits: recipe.coversUnits,
    potSize,
    potCount: recipe.potCount,
    lines: recipe.lines.map((line) => ({ catalogueId: line.catalogueId, quantity: line.quantity })),
  };
}

function toCatalogue(item: AssistantCatalogueItem): CatalogueItem {
  return {
    id: item.id,
    name: item.name,
    channel: "other",
    supplier: "",
    unit: asUnit(item.unit),
    packSize: 1,
    packLabel: item.packLabel,
    cost: 0,
    morrisonsUrl: "",
  };
}

function fulfillmentLabel(value: string): string {
  if (value === "COLLECTION") return "collection";
  if (value === "DELIVERY") return "delivery";
  return "delivery";
}

function shortfall(kind: WeekShortfall["kind"], label: string, required: number, stock: number, unit: string): WeekShortfall {
  const needed = round3(Math.max(0, required));
  const held = round3(Math.max(0, stock));
  return { kind, label, required: needed, stock: held, deficit: round3(Math.max(0, needed - held)), unit };
}

export function buildAssistantWeek(input: {
  todayIso: string;
  orders: AssistantOrder[];
  stock: Record<string, number>;
  recipes: AssistantRecipe[];
  catalogue: AssistantCatalogueItem[];
}): AssistantWeek {
  const today = /^\d{4}-\d{2}-\d{2}$/.test(input.todayIso) ? input.todayIso : "";
  const through = today ? addIsoDays(today, 6) : "";
  const recipes = input.recipes.map(toRecipe);
  const catalogue = input.catalogue.map(toCatalogue);
  const booked = today
    ? input.orders
        .filter((order) => order.status !== "CANCELED" && order.deliveryDate >= today && order.deliveryDate <= through)
        .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate) || a.id.localeCompare(b.id))
    : [];
  const drawn: Record<string, number> = {};
  for (const order of booked) {
    const used = stockDrawForOrder(
      { lineItems: order.lines.map((line) => ({ catalogItemId: line.catalogItemId, name: line.name, quantity: line.quantity })) },
      recipes,
      catalogue,
    );
    for (const [key, amount] of Object.entries(used)) {
      drawn[key] = round3((drawn[key] ?? 0) + amount);
    }
  }

  const boxes = POT_SIZES.map((size) => {
    const item = catalogue.find((entry) => entry.id === `box:${resolvedCupsBoxType(`cups-${size}`)}`);
    const key = item ? `${item.name}|${item.packLabel}` : `Cups Direct box size ${size}|Cups Direct box size ${size}`;
    return shortfall("box", `Cups Direct box size ${size}`, drawn[key] ?? 0, readStock(input.stock, key), "units");
  });
  const pots = POT_SIZES.map((size) => {
    const item = catalogue.find((entry) => entry.id === potCatalogueId(size));
    const key = item ? `${item.name}|${item.packLabel}` : potStockKey(size);
    const legacy = size === "1" ? "Small pot|Small pot" : undefined;
    return shortfall("pot", `Pot size ${size}`, drawn[key] ?? 0, readStock(input.stock, key, legacy), "units");
  });
  const packaging = new Set<string>([
    ...boxes.map((row) => row.label),
    ...pots.map((row) => row.label),
    "Small pot",
  ]);
  const ingredients = Object.entries(drawn)
    .flatMap(([key, required]) => {
      const label = key.split("|")[0] || key;
      if (packaging.has(label) || /lid/i.test(label)) return [];
      const item = catalogue.find((entry) => `${entry.name}|${entry.packLabel}` === key);
      const row = shortfall("ingredient", label, required, readStock(input.stock, key), item?.unit ?? "units");
      return row.deficit > 0 ? [row] : [];
    })
    .sort((a, b) => b.deficit - a.deficit || a.label.localeCompare(b.label, "en-GB"));

  return {
    today,
    through,
    orderCount: booked.length,
    orders: booked.map((order) => ({
      id: order.id,
      deliveryDate: order.deliveryDate,
      deliveryWindow: order.deliveryWindow || "no window",
      fulfillment: fulfillmentLabel(order.fulfillment),
      itemCount: round3(order.lines.reduce((sum, line) => sum + (Number.isFinite(line.quantity) ? line.quantity : 0), 0)),
      items: order.lines.slice(0, 12).map((line) => `${line.name} x ${amountText(line.quantity)}`),
    })),
    boxes,
    pots,
    ingredients: ingredients.slice(0, 40),
    ingredientShortfallCount: ingredients.length,
  };
}

function rowPoint(row: WeekShortfall): string {
  const tail = row.kind === "pot" ? " The price is the pot only, with no lid." : row.kind === "box" ? " This count is the box. The box price on the desk already includes the matching lid." : "";
  return `${row.label}: ${amountText(row.required)} ${row.unit} booked, ${amountText(row.stock)} in stock, ${amountText(row.deficit)} short.${tail}`;
}

export function localAssistantReply(week: AssistantWeek, question: string): { text: string; points: string[] } {
  const asked = question.toLowerCase();
  const orderSentence = week.today
    ? `The next 7 days run from ${longDeskDate(week.today)} through ${longDeskDate(week.through)}. ${week.orderCount} ${week.orderCount === 1 ? "order is" : "orders are"} booked. Canceled orders are left out.`
    : "The desk date is not ready, so the 7 day count is 0.";
  const boxShort = week.boxes.filter((row) => row.deficit > 0);
  const potShort = week.pots.filter((row) => row.deficit > 0);
  const boxSentence = boxShort.length === 0
    ? "No Cups Direct box size is short in these 7 days."
    : `${boxShort.length} Cups Direct box ${boxShort.length === 1 ? "size is" : "sizes are"} short in these 7 days.`;
  const potSentence = potShort.length === 0
    ? "No pot size is short in these 7 days. Pots do not include lids."
    : `${potShort.length} pot ${potShort.length === 1 ? "size is" : "sizes are"} short in these 7 days. Pots do not include lids.`;
  const ingredientSentence = week.ingredientShortfallCount === 0
    ? "No ingredient line is short for these 7 days."
    : `${week.ingredientShortfallCount} ingredient ${week.ingredientShortfallCount === 1 ? "line is" : "lines are"} short for these 7 days.`;
  let focus = `${boxSentence} ${potSentence} ${ingredientSentence}`;
  if (/\bpot/.test(asked)) focus = potSentence;
  else if (/\bbox/.test(asked)) focus = boxSentence;
  else if (/ingredient|stock|short/.test(asked)) focus = `${ingredientSentence} ${boxSentence} ${potSentence}`;
  const shortBoxes = week.boxes.filter((row) => row.deficit > 0);
  const shortPots = week.pots.filter((row) => row.deficit > 0);
  const topIngredients = week.ingredients.slice(0, 8);
  const hidden = Math.max(0, week.ingredientShortfallCount - topIngredients.length);
  const points = [
    ...week.orders.map((order) => {
      const count = amountText(order.itemCount);
      return `${longDeskDate(order.deliveryDate)}, ${order.deliveryWindow}, ${order.fulfillment}, ${count} ${count === "1" ? "item" : "items"}, ${order.id}.`;
    }),
    ...shortBoxes.map(rowPoint),
    ...shortPots.map(rowPoint),
    ...topIngredients.map(rowPoint),
  ];
  if (shortBoxes.length === 0) points.push("No Cups Direct box size is short in these 7 days.");
  if (shortPots.length === 0) points.push("No pot size is short in these 7 days.");
  if (hidden > 0) points.push(`${hidden} more ingredient lines are short. The shopping list has the full set.`);
  if (points.length === 0) points.push("No orders are booked in the next 7 days.");
  return { text: `${orderSentence} ${focus}`, points };
}
