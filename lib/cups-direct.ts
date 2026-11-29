/** Kraft platter boxes and lids from cupsdirect.co.uk. Prices are the shop figures before VAT. */

export const CUPS_DIRECT_SIZES = ["1", "2", "3", "4"] as const;

export type CupsDirectSize = (typeof CUPS_DIRECT_SIZES)[number];

export interface CupsDirectPack {
  size: CupsDirectSize;
  boxSku: string;
  lidSku: string;
  boxCase: number;
  lidCase: number;
  boxCasePrice: number;
  lidCasePrice: number;
  boxUrl: string;
  lidUrl: string;
}

const BOX_PAGE = "https://cupsdirect.co.uk/products/kraft-catering-platter-sandwich-box-range";
const LID_PAGE = "https://cupsdirect.co.uk/products/kraft-platter-box-lids";

export const CUPS_DIRECT_PACKS: CupsDirectPack[] = [
  {
    size: "1",
    boxSku: "CD3621",
    lidSku: "CD3631",
    boxCase: 100,
    lidCase: 100,
    boxCasePrice: 34.95,
    lidCasePrice: 30.95,
    boxUrl: `${BOX_PAGE}?variant=39468901466187`,
    lidUrl: `${LID_PAGE}?variant=39468922798155`,
  },
  {
    size: "2",
    boxSku: "CD3622",
    lidSku: "CD3632",
    boxCase: 100,
    lidCase: 100,
    boxCasePrice: 35.95,
    lidCasePrice: 32.95,
    boxUrl: `${BOX_PAGE}?variant=39468901498955`,
    lidUrl: `${LID_PAGE}?variant=39468922830923`,
  },
  {
    size: "3",
    boxSku: "CD3623",
    lidSku: "CD3633",
    boxCase: 100,
    lidCase: 100,
    boxCasePrice: 40.95,
    lidCasePrice: 34.95,
    boxUrl: `${BOX_PAGE}?variant=39468901531723`,
    lidUrl: `${LID_PAGE}?variant=39468922863691`,
  },
  {
    size: "4",
    boxSku: "CD3624",
    lidSku: "CD3634",
    boxCase: 50,
    lidCase: 50,
    boxCasePrice: 32.95,
    lidCasePrice: 28.95,
    boxUrl: `${BOX_PAGE}?variant=39978989551691`,
    lidUrl: `${LID_PAGE}?variant=39978994991179`,
  },
];

/** The each price Cups Direct prints on the product page. */
export function shopEach(casePrice: number, pack: number): number {
  if (pack <= 0) return 0;
  return Math.floor((casePrice / pack) * 100) / 100;
}

export function cupsPack(size: string): CupsDirectPack | undefined {
  return CUPS_DIRECT_PACKS.find((pack) => pack.size === size);
}

export function cupsBoxEach(size: string): number {
  const pack = cupsPack(size);
  return pack ? shopEach(pack.boxCasePrice, pack.boxCase) : 0;
}

export function cupsLidEach(size: string): number {
  const pack = cupsPack(size);
  return pack ? shopEach(pack.lidCasePrice, pack.lidCase) : 0;
}

/** One sold item uses one box and one matching lid. */
export function cupsPairEach(size: string): number {
  return Math.round((cupsBoxEach(size) + cupsLidEach(size)) * 100) / 100;
}

/** Kraft portion pots only. Lids are a separate Cups Direct product and are not tracked here. */
export interface CupsDirectPot {
  size: CupsDirectSize;
  sku: string;
  caseCount: number;
  casePrice: number;
  url: string;
}

const POT_PAGE = "https://cupsdirect.co.uk/products/kraft-paper-portion-pot-range";

export const CUPS_DIRECT_POTS: CupsDirectPot[] = [
  { size: "1", sku: "CD3761", caseCount: 1000, casePrice: 24.95, url: `${POT_PAGE}?variant=40061986504779` },
  { size: "2", sku: "CD3762", caseCount: 1000, casePrice: 25.95, url: `${POT_PAGE}?variant=40061986537547` },
  { size: "3", sku: "CD3763", caseCount: 1000, casePrice: 26.95, url: `${POT_PAGE}?variant=40061986570315` },
  { size: "4", sku: "CD3764", caseCount: 1000, casePrice: 27.95, url: `${POT_PAGE}?variant=40061986603083` },
];

export function cupsPot(size: string): CupsDirectPot | undefined {
  return CUPS_DIRECT_POTS.find((pot) => pot.size === size);
}

/** Product pages for a Cups Direct box, lid, or pot already stored on the catalogue. */
export function cupsDirectLinksFor(item: { id?: string; name: string; supplier?: string }): Array<{ label: string; href: string }> {
  const id = item.id ?? "";
  const boxSize = id.match(/^box:cups-([1-4])$/)?.[1];
  const potSize = id.match(/^pot:([1-4])$/)?.[1];
  const namedSize = item.name.match(/size\s*([1-4])/i)?.[1] ?? "";
  const cupsNamed = /cups\s*direct/i.test(item.supplier ?? "") || /cups\s*direct/i.test(item.name);
  if (!boxSize && !potSize && !cupsNamed) return [];
  const potItem = Boolean(potSize) || (/pot/i.test(item.name) && !/box/i.test(item.name));
  if (potItem) {
    const pot = cupsPot(potSize || namedSize);
    return pot ? [{ label: `Order size ${pot.size} pot`, href: pot.url }] : [];
  }
  const pack = cupsPack(boxSize || namedSize);
  if (!pack) return [];
  return [
    { label: `Order size ${pack.size} box`, href: pack.boxUrl },
    { label: `Order size ${pack.size} lid`, href: pack.lidUrl },
  ];
}

/** Pot each price only. Sizes 1 and 2 are 3p. Sizes 3 and 4 are 4p. Lids are not included. */
const POT_EACH: Record<CupsDirectSize, number> = {
  "1": 0.03,
  "2": 0.03,
  "3": 0.04,
  "4": 0.04,
};

export function cupsPotEach(size: string): number {
  if (size === "1" || size === "2" || size === "3" || size === "4") return POT_EACH[size];
  return 0;
}

export function resolvedCupsBoxType(boxType: string): string {
  if (!boxType.startsWith("cups-")) return boxType;
  const size = boxType.slice(5) === "5" ? "4" : boxType.slice(5);
  return (CUPS_DIRECT_SIZES as readonly string[]).includes(size) ? `cups-${size}` : boxType;
}
