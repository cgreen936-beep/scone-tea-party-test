"use client";

import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { CatalogueItem, SupplyUnit } from "@/lib/costing";
import { applyIngredientDeskState, ingredientDeskPayload, ingredientSaveNote, syncIngredientDesk } from "@/lib/ingredient-desk-sync";
import { parseIngredientDeskState } from "@/lib/ingredient-desk-state";
import { cupsDirectLinksFor } from "@/lib/cups-direct";
import { morrisonsSearchUrl } from "@/lib/morrisons-url";
import { isHttpUrl } from "@/lib/shopping-link";
import { supplyStockKey } from "./stock-amend";

const UNITS: SupplyUnit[] = ["g", "ml", "loaves", "units"];

const controlClass =
  "w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c] shadow-sm outline-none focus:border-[#7d3044] focus:ring-2 focus:ring-[#7d3044]/30";

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white hover:bg-[#682736]";

const quietClass =
  "inline-flex items-center justify-center rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm font-semibold text-[#2c241c] hover:bg-[#faf6ef]";

function roundAmount(value: number): number {
  return Math.round((Number.isFinite(value) ? value : 0) * 1000) / 1000;
}

function amountText(value: number): string {
  return String(roundAmount(value));
}

function packsFromStock(onHand: number, packSize: number): string {
  if (!(packSize > 0)) return "0";
  return amountText(onHand / packSize);
}

function gbp(value: number): string {
  return `£${(Number.isFinite(value) ? value : 0).toFixed(2)}`;
}

function IngredientEditor({
  item,
  onHand,
  confirmed,
  onSave,
  onNote,
}: {
  item: CatalogueItem;
  onHand: number;
  confirmed: boolean;
  onSave: (item: CatalogueItem, patch: Partial<CatalogueItem>, stockCount: number, ticked: boolean) => void;
  onNote: (message: string) => void;
}) {
  const [supplier, setSupplier] = useState(item.supplier);
  const [packSize, setPackSize] = useState(String(item.packSize));
  const [price, setPrice] = useState(amountText(item.cost));
  const [count, setCount] = useState(amountText(onHand));
  const [packs, setPacks] = useState(packsFromStock(onHand, item.packSize));
  const [link, setLink] = useState(item.morrisonsUrl);
  const [ticked, setTicked] = useState(confirmed);
  const [open, setOpen] = useState(false);
  const [linkUnlocked, setLinkUnlocked] = useState(false);
  const [saved, setSaved] = useState("");
  const savedKey = `${item.supplier}|${item.packSize}|${item.cost}|${item.morrisonsUrl}|${onHand}|${confirmed ? 1 : 0}`;
  const [baseline, setBaseline] = useState(savedKey);
  if (saved === "" && savedKey !== baseline) {
    setSupplier(item.supplier);
    setPackSize(String(item.packSize));
    setPrice(amountText(item.cost));
    setCount(amountText(onHand));
    setPacks(packsFromStock(onHand, item.packSize));
    setLink(item.morrisonsUrl);
    setTicked(confirmed);
    setLinkUnlocked(false);
    setBaseline(savedKey);
  }
  const size = Number(packSize);
  const savedLink = isHttpUrl(item.morrisonsUrl) ? item.morrisonsUrl.trim() : "";
  const linkLocked = confirmed && Boolean(savedLink) && !linkUnlocked;
  const cupsLinks = cupsDirectLinksFor(item);
  const searchHref = morrisonsSearchUrl(item.name);

  function touch() {
    setSaved("");
  }

  function onStockChange(value: string) {
    setCount(value);
    const next = Number(value);
    if (size > 0 && Number.isFinite(next) && next >= 0) setPacks(amountText(next / size));
    touch();
  }

  function onPacksChange(value: string) {
    setPacks(value);
    const next = Number(value);
    if (size > 0 && Number.isFinite(next) && next >= 0) setCount(amountText(next * size));
    touch();
  }

  function onPackSizeChange(value: string) {
    setPackSize(value);
    const nextSize = Number(value);
    const nextPacks = Number(packs);
    if (nextSize > 0 && Number.isFinite(nextPacks) && nextPacks >= 0) setCount(amountText(nextPacks * nextSize));
    touch();
  }

  function save(nextTicked = ticked) {
    if (!(size > 0)) {
      onNote(`Enter a pack size greater than 0 for ${item.name}.`);
      setSaved("");
      return;
    }
    const trimmed = link.trim();
    if (trimmed && !isHttpUrl(trimmed)) {
      onNote("A shopping link needs to start with http:// or https://. Leave it blank to use a search link.");
      setSaved("");
      return;
    }
    const nextPrice = roundAmount(Math.max(0, Number(price) || 0));
    const nextSupplier = (/groceries\.morrisons\.com/i.test(trimmed) ? "Morrisons" : supplier.trim()) || item.supplier;
    const stockCount = roundAmount(Math.max(0, Number(count) || 0));
    const nextSize = roundAmount(size);
    if (/groceries\.morrisons\.com/i.test(trimmed)) setSupplier(nextSupplier);
    onSave(item, {
      supplier: nextSupplier,
      channel: /morrison/i.test(nextSupplier) ? "morrisons" : "other",
      packSize: nextSize,
      cost: nextPrice,
      morrisonsUrl: trimmed,
    }, stockCount, nextTicked);
    setTicked(nextTicked);
    setPrice(amountText(nextPrice));
    setCount(amountText(stockCount));
    setPacks(packsFromStock(stockCount, nextSize));
    setBaseline(`${nextSupplier}|${nextSize}|${nextPrice}|${trimmed}|${stockCount}|${nextTicked ? 1 : 0}`);
    if (nextTicked) setLinkUnlocked(false);
    setSaved("Saved");
    void syncIngredientDesk().then((where) => onNote(ingredientSaveNote(where, item.name)));
  }

  function onEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    save();
  }

  return (
    <article className="border-b border-[#f0e6d8] px-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-44">
          <h3 className="font-medium">{item.name}</h3>
          {confirmed ? null : (
            <span className="mt-1 block text-xs font-semibold text-[#8a4b12]">Unconfirmed by Sarah</span>
          )}
          <label className="mt-2 flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={ticked}
              aria-label={`Confirmed by Sarah for ${item.name}`}
              onChange={(event) => save(event.target.checked)}
            />
            Confirmed by Sarah
          </label>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-semibold text-[#5c5146]">
            In stock
            <span className="mt-1 flex items-center gap-1 text-sm font-normal text-[#2c241c]">
              <input
                className="w-24 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 tabular-nums"
                type="number"
                min="0"
                step="any"
                value={count}
                aria-label={`${item.name} stock count`}
                onChange={(event) => onStockChange(event.target.value)}
                onKeyDown={onEnter}
              />
              {item.unit}
            </span>
          </label>
          <label className="text-xs font-semibold text-[#5c5146]">
            Packs
            <input
              className="mt-1 block w-24 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm font-normal text-[#2c241c] tabular-nums"
              type="number"
              min="0"
              step="any"
              value={packs}
              aria-label={`${item.name} pack count`}
              onChange={(event) => onPacksChange(event.target.value)}
              onKeyDown={onEnter}
            />
          </label>
          <button type="button" className={`${primaryClass} px-3 py-1.5`} onClick={() => save()}>
            Save
          </button>
        </div>
        <div className="min-w-40 text-sm">
          {savedLink ? (
            <a className="block font-semibold text-[#7d3044] underline" href={savedLink} target="_blank" rel="noopener noreferrer">
              Actual item link
            </a>
          ) : cupsLinks.length === 0 ? (
            <p className="text-[#5c5146]">No item link yet</p>
          ) : null}
          {cupsLinks.length > 0 ? (
            cupsLinks.map((link) => (
              <a key={link.href} className="mt-1 block font-semibold text-[#7d3044] underline" href={link.href} target="_blank" rel="noopener noreferrer">
                {link.label}
              </a>
            ))
          ) : (
            <a className="mt-1 block font-semibold text-[#7d3044] underline" href={searchHref} target="_blank" rel="noopener noreferrer">
              Search Morrisons
            </a>
          )}
          {linkLocked ? (
            <button
              type="button"
              className={`${quietClass} mt-2 px-2 py-1`}
              onClick={() => {
                setLinkUnlocked(true);
                setOpen(true);
              }}
            >
              Edit item link
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className={quietClass}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          {open ? "Hide details" : "More details"}
        </button>
      </div>
      {saved ? <p className="mt-2 text-xs font-semibold text-[#1f6b45]">{saved}</p> : null}
      {open ? (
        <div className="mt-3 grid gap-3 rounded-md bg-[#faf6ef] p-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block font-medium">Supplier</span>
            <input
              className={controlClass}
              value={supplier}
              aria-label={`${item.name} supplier`}
              onChange={(event) => {
                setSupplier(event.target.value);
                touch();
              }}
              onKeyDown={onEnter}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Pack size</span>
            <span className="flex items-center gap-2">
              <input
                className={controlClass}
                type="number"
                min="0"
                step="any"
                value={packSize}
                aria-label={`${item.name} pack size`}
                onChange={(event) => onPackSizeChange(event.target.value)}
                onKeyDown={onEnter}
              />
              <span className="text-xs text-[#5c5146]">{item.unit}</span>
            </span>
          </label>
          <p className="text-sm">
            <span className="mb-1 block font-medium">Pack label</span>
            <span className="text-[#5c5146]">{item.packLabel}</span>
          </p>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Price (£)</span>
            <input
              className={controlClass}
              type="number"
              min="0"
              step="0.01"
              value={price}
              aria-label={`${item.name} price`}
              onChange={(event) => {
                setPrice(event.target.value);
                touch();
              }}
              onKeyDown={onEnter}
            />
            <span className="mt-1 block text-xs text-[#5c5146]">{gbp(Number(price) || 0)}</span>
          </label>
          <div className="text-sm sm:col-span-2">
            <span className="mb-1 block font-medium">Item link</span>
            {linkLocked ? (
              <p className="text-[#5c5146]">This link is locked because the row is confirmed. Use Edit item link to change it.</p>
            ) : (
              <input
                className={controlClass}
                value={link}
                aria-label={`${item.name} shopping link`}
                placeholder="https://"
                onChange={(event) => {
                  setLink(event.target.value);
                  touch();
                }}
                onKeyDown={onEnter}
              />
            )}
          </div>
          <div className="sm:col-span-2">
            <button type="button" className={primaryClass} onClick={() => save()}>
              Save changes
            </button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

type SupplyFilter = "all" | "morrisons" | "cups" | "cleaning" | "other";

const SUPPLY_FILTERS: Array<{ id: SupplyFilter; label: string }> = [
  { id: "all", label: "All / default view" },
  { id: "morrisons", label: "Morrisons" },
  { id: "cups", label: "Cups Direct" },
  { id: "cleaning", label: "Cleaning / office" },
  { id: "other", label: "Other" },
];

function supplyGroup(item: CatalogueItem): Exclude<SupplyFilter, "all"> {
  if (/cups\s*direct/i.test(item.supplier) || /cups\s*direct/i.test(item.name) || /^box:cups-/.test(item.id) || /^pot:[1-4]$/.test(item.id)) return "cups";
  const blob = `${item.name} ${item.supplier} ${item.packLabel}`.toLowerCase();
  if (/\bclean|\boffice\b|stationery|bleach|detergent|washing up|fairy|consumable|bin bag|kitchen roll|blue roll|tissue/.test(blob)) return "cleaning";
  if (item.channel === "morrisons" || /morrison/i.test(item.supplier)) return "morrisons";
  return "other";
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "ingredient";
}

export default function IngredientsPanel({
  catalogue,
  stock,
  confirmed,
  onChangeCatalogue,
  onChangeStock,
  onChangeConfirmed,
}: {
  catalogue: CatalogueItem[];
  stock: Record<string, number>;
  confirmed: Record<string, true>;
  onChangeCatalogue: (next: CatalogueItem[]) => void;
  onChangeStock: (next: Record<string, number>) => void;
  onChangeConfirmed: (next: Record<string, true>) => void;
}) {
  const [query, setQuery] = useState("");
  const [supplyFilter, setSupplyFilter] = useState<SupplyFilter>("all");
  const [note, setNote] = useState("");
  const importRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState({
    name: "",
    supplier: "Morrisons",
    unit: "g" as SupplyUnit,
    packSize: "1",
    packLabel: "",
    price: "",
    url: "",
    stock: "",
  });

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return catalogue
      .filter((item) => {
        if (supplyFilter !== "all" && supplyGroup(item) !== supplyFilter) return false;
        if (!needle) return true;
        return `${item.name} ${item.supplier} ${item.packLabel} ${item.morrisonsUrl}`.toLowerCase().includes(needle);
      })
      .slice()
      .sort((a, b) => {
        const rank = (confirmed[a.id] ? 1 : 0) - (confirmed[b.id] ? 1 : 0);
        if (rank !== 0) return rank;
        return a.name.localeCompare(b.name, "en-GB") || a.packLabel.localeCompare(b.packLabel, "en-GB");
      });
  }, [catalogue, confirmed, query, supplyFilter]);

  function saveIngredient(item: CatalogueItem, patch: Partial<CatalogueItem>, stockCount: number, ticked: boolean) {
    onChangeCatalogue(catalogue.map((entry) => (entry.id === item.id ? { ...entry, ...patch } : entry)));
    onChangeStock({ ...stock, [supplyStockKey(item)]: Math.max(0, stockCount) });
    const next = { ...confirmed };
    if (ticked) next[item.id] = true;
    else delete next[item.id];
    onChangeConfirmed(next);
  }

  function addIngredient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name) {
      setNote("Enter an ingredient name.");
      return;
    }
    const supplier = draft.supplier.trim() || "Other supplier";
    const packSize = Number(draft.packSize);
    const url = draft.url.trim();
    const price = roundAmount(Math.max(0, Number(draft.price) || 0));
    if (url && !isHttpUrl(url)) {
      setNote("A shopping link needs to start with http:// or https://.");
      return;
    }
    const item: CatalogueItem = {
      id: `extra:${slug(name)}:${catalogue.length + 1}`,
      name,
      supplier,
      channel: /morrison/i.test(supplier) ? "morrisons" : "other",
      unit: draft.unit,
      packSize: packSize > 0 ? packSize : 1,
      packLabel: draft.packLabel.trim() || name,
      cost: price,
      morrisonsUrl: url,
    };
    onChangeCatalogue([...catalogue, item]);
    const opening = Number(draft.stock);
    if (Number.isFinite(opening) && opening > 0) {
      onChangeStock({ ...stock, [supplyStockKey(item)]: opening });
    }
    setDraft({ name: "", supplier: "Morrisons", unit: "g", packSize: "1", packLabel: "", price: "", url: "", stock: "" });
    setNote(`${name} is unconfirmed and stays at the top until you tick Confirmed by Sarah and click Save changes.`);
  }

  function exportSave() {
    const blob = new Blob([JSON.stringify(ingredientDeskPayload(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "ingredient-desk-save.json";
    anchor.click();
    URL.revokeObjectURL(url);
    setNote("Exported the ingredient save. Keep that file if you want the same prices, packs, stock, and ticks after a redeploy.");
  }

  async function importSave(file: File) {
    try {
      const parsed = parseIngredientDeskState(JSON.parse(await file.text()) as unknown);
      if (!parsed) {
        setNote("That file is not an ingredient save.");
        return;
      }
      applyIngredientDeskState(parsed);
      const where = await syncIngredientDesk();
      setNote(ingredientSaveNote(where, "the imported ingredients"));
    } catch {
      setNote("That file could not be read.");
    }
  }

  return (
    <div>
      <h2 className="text-lg font-semibold">{`Ingredients and stock and suppliers (${catalogue.length})`}</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
        Each row shows the name, stock, pack count, and links. Stock and packs update each other from the pack size, so 1.5 packs of 160 g is 240 g. Press Enter or click Save to store the row. More details opens the supplier, pack size, price, and item link. Unconfirmed rows stay at the top. A confirmed link stays as Actual item link until you choose Edit item link. Cups Direct boxes, lids, and pots open their Cups Direct pages. The supplier list below narrows the rows.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={quietClass} onClick={exportSave}>Export ingredient save</button>
        <button type="button" className={quietClass} onClick={() => importRef.current?.click()}>Import ingredient save</button>
        <input
          ref={importRef}
          className="hidden"
          type="file"
          accept="application/json,.json"
          aria-label="Import ingredient save"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importSave(file);
          }}
        />
      </div>
      {note ? (
        <p role="status" className="mt-3 rounded-md border border-[#b7d7c4] bg-[#f1faf4] px-3 py-2 text-sm text-[#1f6b45]">
          {note}
        </p>
      ) : null}
      <label className="mt-3 block max-w-md text-sm">
        <span className="mb-1 block font-medium">Search ingredients</span>
        <input
          className={controlClass}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Name, supplier, or pack"
          aria-label="Search ingredients"
        />
      </label>
      <details className="mt-4 rounded-lg border border-[#e4d5c3] bg-[#faf6ef]">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Add a new ingredient</summary>
        <form className="grid gap-3 px-4 pb-4 sm:grid-cols-2" onSubmit={addIngredient}>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Name</span>
            <input className={controlClass} value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Supplier</span>
            <input className={controlClass} value={draft.supplier} onChange={(event) => setDraft((current) => ({ ...current, supplier: event.target.value }))} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Unit</span>
            <select className={controlClass} value={draft.unit} onChange={(event) => setDraft((current) => ({ ...current, unit: event.target.value as SupplyUnit }))}>
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>{unit}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Pack size</span>
            <input className={controlClass} type="number" min="0" step="any" value={draft.packSize} onChange={(event) => setDraft((current) => ({ ...current, packSize: event.target.value }))} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Pack label</span>
            <input className={controlClass} value={draft.packLabel} onChange={(event) => setDraft((current) => ({ ...current, packLabel: event.target.value }))} placeholder="Optional" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Price (£)</span>
            <input className={controlClass} type="number" min="0" step="0.01" value={draft.price} onChange={(event) => setDraft((current) => ({ ...current, price: event.target.value }))} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Starting stock</span>
            <input className={controlClass} type="number" min="0" step="any" value={draft.stock} onChange={(event) => setDraft((current) => ({ ...current, stock: event.target.value }))} />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block font-medium">Shopping link</span>
            <input className={controlClass} value={draft.url} onChange={(event) => setDraft((current) => ({ ...current, url: event.target.value }))} placeholder="https://" />
          </label>
          <button type="submit" className={primaryClass}>Add ingredient</button>
          <p className="text-sm text-[#5c5146] sm:col-span-2">A new ingredient stays unconfirmed until you tick Confirmed by Sarah and click Save changes.</p>
        </form>
      </details>
      <label className="mt-4 block max-w-sm text-sm">
        <span className="mb-1 block font-medium">Supplier or type</span>
        <select
          className={controlClass}
          value={supplyFilter}
          aria-label="Supplier or type"
          onChange={(event) => setSupplyFilter(event.target.value as SupplyFilter)}
        >
          {SUPPLY_FILTERS.map((option) => (
            <option key={option.id} value={option.id}>{option.label}</option>
          ))}
        </select>
      </label>
      <div className="mt-4 overflow-hidden rounded-lg border border-[#e4d5c3] bg-white">
        {rows.map((item) => (
          <IngredientEditor
            key={item.id}
            item={item}
            onHand={stock[supplyStockKey(item)] ?? 0}
            confirmed={confirmed[item.id] === true}
            onSave={saveIngredient}
            onNote={setNote}
          />
        ))}
        {rows.length === 0 ? <p className="px-3 py-4 text-sm text-[#5c5146]">No ingredients match that supplier or search.</p> : null}
      </div>
    </div>
  );
}
