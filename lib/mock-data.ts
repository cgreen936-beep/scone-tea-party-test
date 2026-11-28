import { SNAPSHOT_RECIPES } from "@/lib/snapshot-recipes";

export interface PriceVariant {
    option: string;
    price: number;
  }
  
  export interface ModifierGroup {
    name: string;
    options: string[];
    minSelections?: number;
    maxSelections?: number;
  }

  export const MODIFIER_CHOICE_JOIN = " | ";

  export function modifierChoiceLimit(group: ModifierGroup): { min: number; max: number } {
    const max = group.maxSelections && group.maxSelections > 0 ? group.maxSelections : 1;
    const minRaw = group.minSelections ?? 1;
    const min = Math.max(0, Math.min(minRaw, max));
    return { min, max };
  }

  export function splitModifierChoice(value: string | undefined): string[] {
    return (value ?? "")
      .split(MODIFIER_CHOICE_JOIN)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  export function joinModifierChoice(values: string[]): string {
    return values.join(MODIFIER_CHOICE_JOIN);
  }

  /** Picks the minimum number of options so a new line already satisfies a required group. */
  export function defaultModifierMap(groups: ModifierGroup[] | undefined): Record<string, string> {
    const modifiers: Record<string, string> = {};
    for (const group of groups ?? []) {
      const { min } = modifierChoiceLimit(group);
      const picked = group.options.slice(0, min);
      if (picked.length > 0) modifiers[group.name] = joinModifierChoice(picked);
    }
    return modifiers;
  }

  export function modifierChoiceLabel(modifiers: Record<string, string> | undefined): string {
    return Object.entries(modifiers ?? {})
      .filter(([, value]) => value.trim())
      .sort(([left], [right]) => left.localeCompare(right, "en-GB"))
      .map(([name, value]) => `${name}: ${value}`)
      .join("; ");
  }

  export function modifierChoiceError(groups: ModifierGroup[] | undefined, modifiers: Record<string, string>): string {
    for (const group of groups ?? []) {
      const { min, max } = modifierChoiceLimit(group);
      const count = splitModifierChoice(modifiers[group.name]).length;
      if (count < min || count > max) {
        const span = min === max ? String(min) : `${min} to ${max}`;
        return `Choose ${span} for ${group.name}.`;
      }
    }
    return "";
  }

  export type DietaryTag = "V" | "VE" | "GF";

  export const MENU_SECTIONS = [
    "Sandwich Platters",
    "Grazing Boxes",
    "Savoury Treats",
    "Cakes",
    "Cupcakes",
    "Scones",
    "Sweet Treats",
    "Gluten Free Menu",
    "Extras",
    "Afternoon Tea",
  ] as const;
  
  export interface MenuItem {
    id: string;
    name: string;
    category: string;
    description?: string;
    dietaryTags?: DietaryTag[];
    imageUrl?: string;
    priceVariants: PriceVariant[];
    modifierGroups?: ModifierGroup[];
  }

  const RETIRED_MENU_IDS = new Set(["d8308752-a134-42b5-95c6-12ba9602a88f"]);
  const RETIRED_MENU_NAMES = new Set(["classic afternoon tea"]);

  /** Classic Afternoon Tea is retired from ordering, including snapshot copies of the same item. */
  export function isRetiredMenuItem(id: string, name: string): boolean {
    return RETIRED_MENU_IDS.has(id.trim()) || RETIRED_MENU_NAMES.has(name.trim().toLowerCase());
  }

  export function withoutRetiredMenuItems(items: MenuItem[]): MenuItem[] {
    return items.filter((item) => !isRetiredMenuItem(item.id, item.name));
  }
  
  export interface OrderLineItem {
    /** Local menu id. A Wix catalog GUID is copied into the Create Order body. Other ids stay on the desk. */
    catalogItemId: string;
    name: string;
    variant?: string;
    quantity: number;
    /** Pounds as a number. The Wix payload turns this into a decimal string. */
    unitPrice: number;
    modifiers?: Record<string, string>;
    specialInstructions?: string;
  }
  
  export interface UnifiedOrder {
    id: string;
    source: "WIX_RETAIL" | "CORPORATE_PORTAL" | "WIX_BOOKING";
    poReference?: string;
    companyName?: string;
    /** Full name kept for the desk, invoices, and older saved rows. */
    contactName: string;
    contactFirstName?: string;
    contactLastName?: string;
    contactEmail: string;
    contactPhone: string;
    /** Flat address kept for routes, invoices, and older saved rows. */
    deliveryAddress: string;
    addressLine?: string;
    city?: string;
    postalCode?: string;
    country?: "GB";
    /** Wix contact GUID. Omitted from the payload unless it is a real GUID. */
    wixContactId?: string;
    deliveryDate: string;
    deliveryWindow: string;
    paymentStatus: "PAID" | "NOT_PAID";
    /** Canceled Wix orders stay visible on the schedule and are left out of prep. */
    orderStatus?: "CANCELED";
    fulfillment?: "DELIVERY" | "COLLECTION";
    dietaryNotes?: string;
    /** Wix eCom order id once a live push exists. Empty while writes are off. */
    wixOrderId?: string;
    /** ISO time of the last read-only pull that matched this order. */
    lastSyncedAt?: string;
    /** While true, a Wix pull must not replace this order. */
    syncHold?: boolean;
    /** Catering, labour, and stock notes that a Wix pull must keep. */
    localMeta?: {
      cateringNote?: string;
      labourNote?: string;
      stockNote?: string;
    };
    lineItems: OrderLineItem[];
  }
  
  export interface IngredientRequirement {
    name: string;
    amountPerUnit: number;
    unit: "g" | "ml" | "loaves" | "units";
    packSize: number;
    packLabel: string;
    morrisonsUrl: string;
  }
  
  export interface RecipeMatrixItem {
    itemId: string;
    itemName: string;
    ingredients: IngredientRequirement[];
    /** Sandwiches this one platter or box produces. Omitted for items that are not sandwiches. */
    sandwichesPerUnit?: number;
    /** Extra £ added to every platter, on top of the ingredient lines. */
    constantCost?: number;
  }
  
  export const WIX_REFERENCE = {
    siteId: "f60551ee-19a7-4963-973d-519aaeeac55e",
    locationId: "9cda4b95-db61-4d43-8c5e-fbf559c4b4ef",
    operationId: "8a2ef506-4344-40c3-b826-7624ed137e2d",
    appId: "9a5d83fd-8570-482e-81ab-cfa88942ee60",
    classicMenuId: "e7085c07-e3e2-4f2a-b5f0-e57effecd032",
  };
  
  export const MOCK_CATALOG: MenuItem[] = [
    {
      id: "a33745c2-bdd0-4b27-b840-70aba010db86",
      name: "Classic Flavours Scone Platter",
      category: "Scones",
      imageUrl: "/images/scone-platter.svg",
      description: "A platter of freshly baked scones, served with preserve and Cornish clotted cream.",
      priceVariants: [
        { option: "Small (4 Scones)", price: 8.5 },
        { option: "Medium (8 Scones)", price: 13.5 },
        { option: "Large (12 Scones)", price: 18.0 },
      ],
      modifierGroups: [
        { name: "Flavours", options: ["Plain", "Fruit", "Cheese", "Mixed"] },
        { name: "Preserve", options: ["Strawberry Jam", "Raspberry Jam", "Clotted Cream Only"] },
      ],
    },
    {
      id: "d13672f8-50d1-4c7a-9709-601354f28010",
      name: "Small Classic Sandwich Platter",
      category: "Sandwich Platters",
      imageUrl: "/images/sandwich-small.svg",
      description: "Classic fillings on soft bakery bread, sized for 3–4 people.",
      priceVariants: [{ option: "Small (3-4 People)", price: 10.0 }],
      modifierGroups: [
        { name: "Fillings Choice", options: ["Ham & Mustard", "Egg Mayonnaise", "Cheese & Chutney", "Mixed Selection"] },
      ],
    },
    {
      id: "4d8483a6-9826-4136-941e-627df9023b86",
      name: "Large Classic Sandwich Platter",
      category: "Sandwich Platters",
      imageUrl: "/images/sandwich-large.svg",
      description: "Classic fillings on soft bakery bread, sized for 6–8 people.",
      priceVariants: [{ option: "Large (6-8 People)", price: 18.0 }],
      modifierGroups: [
        { name: "Fillings Choice", options: ["Ham & Mustard", "Egg Mayonnaise", "Cheese & Chutney", "Cucumber & Cream Cheese"] },
      ],
    },
    {
      id: "05261f77-5dd2-480d-a82e-2787cc0d09ba",
      name: "Extra Large Classic Sandwich Platter",
      category: "Sandwich Platters",
      imageUrl: "/images/sandwich-xl.svg",
      description: "A larger classic platter for about 10 people.",
      priceVariants: [{ option: "Extra Large (10 People)", price: 27.0 }],
      modifierGroups: [
        { name: "Fillings Choice", options: ["Mixed Classic", "No Fish / Meat Heavy", "Vegetarian Mix"] },
      ],
    },
    {
      id: "0c5e1611-5679-4000-a6e4-bcd0aa50c9c5",
      name: "Vegan Sandwich Platter",
      category: "Sandwich Platters",
      imageUrl: "/images/sandwich-vegan.svg",
      description: "Plant-based fillings on soft bread. No meat, fish, eggs, or dairy.",
      dietaryTags: ["VE"],
      priceVariants: [
        { option: "Small", price: 10.0 },
        { option: "Large", price: 18.0 },
        { option: "Extra Large", price: 27.0 },
      ],
      modifierGroups: [
        { name: "Fillings Choice", options: ["Hummus & Roasted Pepper", "Vegan Cheese & Pickle", "Falafel & Spinach"] },
      ],
    },
    {
      id: "d3110813-7bf4-4d18-b2f0-5f39f4e66719",
      name: "Gluten Free Sandwich Platter",
      category: "Gluten Free Menu",
      imageUrl: "/images/sandwich-gf.svg",
      description: "Sandwiches on gluten-free bread, labelled and packed separately.",
      dietaryTags: ["GF"],
      priceVariants: [{ option: "Standard Platter", price: 11.5 }],
      modifierGroups: [
        { name: "Fillings Choice", options: ["Cheddar & Tomato", "Ham & Salad", "Egg Mayo"] },
      ],
    },
    {
      id: "692ddbc9-a009-4691-b87e-1bf8ae481bb2",
      name: "Classic Grazing Platter",
      category: "Grazing Boxes",
      imageUrl: "/images/grazing-box.svg",
      description: "A sharing box of cheese, cured meat, crackers, fruit, and chutney.",
      priceVariants: [
        { option: "Standard Box", price: 28.5 },
        { option: "Deluxe Box", price: 30.0 },
      ],
    },
    {
      id: "236df360-95d9-451c-ba61-1f0d6ba9d166",
      name: "Lemon Traybake Cake",
      category: "Cakes",
      imageUrl: "/images/lemon-traybake.svg",
      description: "A zesty lemon traybake, sliced for sharing.",
      dietaryTags: ["V"],
      priceVariants: [{ option: "Full Traybake", price: 12.5 }],
    },
    {
      id: "7423d8e8-7a70-4f73-b586-9cd3bcff3b76",
      name: "Biscoff Traybake Cake",
      category: "Cakes",
      imageUrl: "/images/biscoff-traybake.svg",
      description: "A biscuit-buttercream traybake finished with Biscoff.",
      dietaryTags: ["V"],
      priceVariants: [{ option: "Full Traybake", price: 15.0 }],
    },
    {
      id: "b22d540e-4c09-4882-90bf-4f02784b3d11",
      name: "Pork Sausage Rolls",
      category: "Savoury Treats",
      imageUrl: "/images/sausage-rolls.svg",
      description: "Seasoned pork sausage rolls, baked until golden. Sold as a box of 12.",
      priceVariants: [{ option: "Box of 12", price: 14.0 }],
    },
  ];

  function asRecord(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  }

  function safeImageUrl(value: unknown): string | undefined {
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    if (!trimmed || trimmed.startsWith("//")) return undefined;
    if (trimmed.startsWith("https://") || trimmed.startsWith("http://") || trimmed.startsWith("/")) {
      return trimmed;
    }
    return undefined;
  }

  function nestedImageUrl(value: unknown): string | undefined {
    return safeImageUrl(asRecord(value)?.url);
  }

  export function snapshotItemImageUrl(item: unknown): string | undefined {
    const record = asRecord(item);
    if (!record) return undefined;
    const media = asRecord(record.media);
    const mainMedia = asRecord(media?.mainMedia);
    const additional = Array.isArray(record.additionalImages) ? record.additionalImages[0] : undefined;
    const images = Array.isArray(record.images) ? record.images[0] : undefined;
    return (
      nestedImageUrl(record.image) ||
      nestedImageUrl(mainMedia?.image) ||
      nestedImageUrl(additional) ||
      safeImageUrl(additional) ||
      nestedImageUrl(images) ||
      safeImageUrl(images)
    );
  }

  function snapshotItemName(value: unknown): string {
    if (typeof value === "string") return value.trim();
    const record = asRecord(value);
    if (!record) return "";
    for (const key of ["original", "translated", "name"]) {
      if (typeof record[key] === "string" && record[key].trim()) return record[key].trim();
    }
    return "";
  }

  function localImageUrl(id: string, name: string): string | undefined {
    const lowered = name.trim().toLowerCase();
    return MOCK_CATALOG.find(
      (item) => item.id === id || item.name.trim().toLowerCase() === lowered,
    )?.imageUrl;
  }

  /**
   * Copies image URLs from a local snapshot onto catalog items.
   * Matches mediaMap keys and item records by id, then by name.
   * Leaves the built-in /images path in place when the snapshot has no picture.
   */
  export function applySnapshotMedia(items: MenuItem[], snapshot: unknown): MenuItem[] {
    const record = asRecord(snapshot);
    if (!record) return items;

    const mediaMap = asRecord(record.mediaMap);
    const fromItems = new Map<string, string>();
    if (Array.isArray(record.items)) {
      for (const raw of record.items) {
        const url = snapshotItemImageUrl(raw);
        const item = asRecord(raw);
        if (!url || !item) continue;
        const id = typeof item.id === "string" ? item.id.trim() : "";
        const name = snapshotItemName(item.name).toLowerCase();
        if (id && !fromItems.has(id)) fromItems.set(id, url);
        if (name && !fromItems.has(`name:${name}`)) fromItems.set(`name:${name}`, url);
      }
    }

    return items.map((item) => {
      const nameKey = item.name.trim().toLowerCase();
      const url =
        safeImageUrl(mediaMap?.[item.id]) ||
        safeImageUrl(mediaMap?.[item.name]) ||
        fromItems.get(item.id) ||
        fromItems.get(`name:${nameKey}`) ||
        item.imageUrl ||
        localImageUrl(item.id, item.name);
      if (!url || url === item.imageUrl) return item;
      return { ...item, imageUrl: url };
    });
  }

  export interface PublicSiteImage {
    sourceUrl: string;
    localPath: string;
    alt?: string;
    heading?: string;
    pageUrl?: string;
    role?: string;
  }

  export interface PublicSiteAssets {
    logo?: { sourceUrl: string; localPath: string };
    images?: PublicSiteImage[];
  }

  const SECTION_HINTS: Record<string, string[]> = {
    "Afternoon Tea": ["afternoon", "tea"],
    Scones: ["scone"],
    "Sandwich Platters": ["sandwich"],
    "Grazing Boxes": ["grazing"],
    Cakes: ["cake", "cupcake"],
    "Savoury Treats": ["savoury", "savory", "sausage"],
    "Gluten Free Menu": ["gluten"],
  };

  const BANNER_ALTS = new Set([
    "sandwich platters",
    "grazing boxes",
    "savoury treats",
    "cakes",
    "cupcakes",
    "scones",
    "sweet treats",
    "gluten free menu",
    "extras",
    "christmas menu 2026",
    "online ordering",
  ]);

  function publicPhoto(image: PublicSiteImage): boolean {
    const path = image.localPath ?? "";
    if (!path.startsWith("/wix-clone-assets/") || !/\.(jpe?g|webp)$/i.test(path)) return false;
    if (image.role === "logo") return false;
    if (BANNER_ALTS.has((image.alt ?? "").trim().toLowerCase())) return false;
    const label = `${image.alt ?? ""} ${image.sourceUrl ?? ""} ${path}`.toLowerCase();
    if (/twitter|facebook|instagram|logo|favicon|coming soon/.test(label)) return false;
    if (path.includes("453b7f-dc645bd1fc6b46bba1e4006503802ea8")) return false;
    return true;
  }

  function sectionScore(category: string, heading: string): number {
    const value = heading.toLowerCase();
    const hints = SECTION_HINTS[category] ?? [];
    if (hints.some((hint) => value.includes(hint))) return 6;
    if (category === "Afternoon Tea" && /cake|scone|homemade|sweet/.test(value)) return 4;
    return 0;
  }

  /**
   * Replaces built-in card art with photographs from data/public-site-assets.json
   * when a downloaded picture sits under the same menu section.
   * Items with no matching photograph keep their local /images fallback.
   */
  export function applyPublicAssetImages(items: MenuItem[], assets: PublicSiteAssets | null): MenuItem[] {
    const photos = (assets?.images ?? []).filter(publicPhoto);
    if (photos.length === 0) return items;
    const used = new Set<string>();
    return items.map((item) => {
      let bestPath = "";
      let bestScore = 0;
      let bestIndex = Number.POSITIVE_INFINITY;
      photos.forEach((image, index) => {
        if (used.has(image.localPath)) return;
        const score = sectionScore(item.category, image.heading ?? "");
        if (score > bestScore || (score === bestScore && score > 0 && index < bestIndex)) {
          bestScore = score;
          bestIndex = index;
          bestPath = image.localPath;
        }
      });
      if (bestScore < 4 || !bestPath) return item;
      used.add(bestPath);
      if (bestPath === item.imageUrl) return item;
      return { ...item, imageUrl: bestPath };
    });
  }

  export function publicBrandLogo(assets: PublicSiteAssets | null): string | undefined {
    const fromLogo = safeImageUrl(assets?.logo?.localPath);
    if (fromLogo?.startsWith("/wix-clone-assets/")) return fromLogo;
    const image = assets?.images?.find(
      (entry) =>
        entry.role === "logo" ||
        /logo/i.test(entry.alt ?? "") ||
        /logobg/i.test(entry.sourceUrl ?? ""),
    );
    const path = safeImageUrl(image?.localPath);
    return path?.startsWith("/wix-clone-assets/") ? path : undefined;
  }
  
  export const RECIPE_MATRIX: RecipeMatrixItem[] = [
    {
      itemId: "a33745c2-bdd0-4b27-b840-70aba010db86",
      itemName: "Classic Flavours Scone Platter",
      ingredients: [
        { name: "Self-Raising Flour", amountPerUnit: 500, unit: "g", packSize: 1000, packLabel: "Self-Raising Flour per kg", morrisonsUrl: "" },
        { name: "Unsalted Butter", amountPerUnit: 125, unit: "g", packSize: 1000, packLabel: "Unsalted Butter per kg", morrisonsUrl: "" },
        { name: "Whole Milk", amountPerUnit: 150, unit: "ml", packSize: 1000, packLabel: "Whole Milk per litre", morrisonsUrl: "" },
        { name: "Free Range Egg", amountPerUnit: 2, unit: "units", packSize: 1, packLabel: "Free Range Egg each", morrisonsUrl: "" },
        { name: "Blueberries", amountPerUnit: 40, unit: "g", packSize: 1000, packLabel: "Blueberries per kg", morrisonsUrl: "" },
        { name: "Cornish Clotted Cream", amountPerUnit: 200, unit: "g", packSize: 1000, packLabel: "Cornish Clotted Cream per kg", morrisonsUrl: "" },
        { name: "Strawberry Jam", amountPerUnit: 170, unit: "g", packSize: 100, packLabel: "Strawberry Jam per 100g", morrisonsUrl: "" },
      ],
    },
    {
      itemId: "4d8483a6-9826-4136-941e-627df9023b86",
      itemName: "Large Classic Sandwich Platter",
      sandwichesPerUnit: 8,
      ingredients: [
        { name: "Thick White Bread Loaf", amountPerUnit: 1.5, unit: "loaves", packSize: 1, packLabel: "Thick White Bread Loaf each", morrisonsUrl: "" },
        { name: "Unsalted Butter", amountPerUnit: 75, unit: "g", packSize: 1000, packLabel: "Unsalted Butter per kg", morrisonsUrl: "" },
        { name: "Honey Roast Ham", amountPerUnit: 160, unit: "g", packSize: 1000, packLabel: "Honey Roast Ham per kg", morrisonsUrl: "" },
        { name: "Mature Cheddar", amountPerUnit: 140, unit: "g", packSize: 1000, packLabel: "Mature Cheddar per kg", morrisonsUrl: "" },
        { name: "Free Range Egg", amountPerUnit: 2, unit: "units", packSize: 1, packLabel: "Free Range Egg each", morrisonsUrl: "" },
        { name: "Mayonnaise", amountPerUnit: 40, unit: "ml", packSize: 1000, packLabel: "Mayonnaise per litre", morrisonsUrl: "" },
        { name: "Tuna", amountPerUnit: 80, unit: "g", packSize: 1000, packLabel: "Tuna per kg", morrisonsUrl: "" },
        { name: "Cucumber", amountPerUnit: 50, unit: "g", packSize: 1000, packLabel: "Cucumber per kg", morrisonsUrl: "" },
        { name: "English Mustard", amountPerUnit: 15, unit: "g", packSize: 100, packLabel: "English Mustard per 100g", morrisonsUrl: "" },
      ],
    },
    {
      itemId: "236df360-95d9-451c-ba61-1f0d6ba9d166",
      itemName: "Lemon Traybake Cake",
      ingredients: [
        { name: "Self-Raising Flour", amountPerUnit: 275, unit: "g", packSize: 1000, packLabel: "Self-Raising Flour per kg", morrisonsUrl: "" },
        { name: "Unsalted Butter", amountPerUnit: 275, unit: "g", packSize: 1000, packLabel: "Unsalted Butter per kg", morrisonsUrl: "" },
        { name: "Caster Sugar", amountPerUnit: 350, unit: "g", packSize: 1000, packLabel: "Caster Sugar per kg", morrisonsUrl: "" },
        { name: "Free Range Egg", amountPerUnit: 4, unit: "units", packSize: 1, packLabel: "Free Range Egg each", morrisonsUrl: "" },
        { name: "Lemon", amountPerUnit: 2, unit: "units", packSize: 1, packLabel: "Lemon each", morrisonsUrl: "" },
        { name: "Lemon Curd", amountPerUnit: 80, unit: "g", packSize: 100, packLabel: "Lemon Curd per 100g", morrisonsUrl: "" },
        { name: "Icing Sugar", amountPerUnit: 120, unit: "g", packSize: 1000, packLabel: "Icing Sugar per kg", morrisonsUrl: "" },
      ],
    },
    ...SNAPSHOT_RECIPES,
  ];
  
  /** Schedule rows come from the read-only Wix snapshot and bookings saved on this desk. */
  export const INITIAL_ORDERS: UnifiedOrder[] = [];
