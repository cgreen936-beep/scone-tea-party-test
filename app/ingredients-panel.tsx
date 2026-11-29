"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import type { CatalogueItem, SupplyUnit } from "@/lib/costing";
import { applyIngredientDeskState, ingredientDeskPayload, ingredientSaveNote, syncIngredientDesk } from "@/lib/ingredient-desk-sync";
import { parseIngredientDeskState } from "@/lib/ingredient-desk-state";
import { isHttpUrl, shoppingLinkFor } from "@/lib/shopping-link";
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
    setBaseline(savedKey);
  }
  const preview = shoppingLinkFor({
    name: item.name,
    supplier: supplier.trim() || item.supplier,
    shoppingUrl: link.trim(),
    channel: /morrison/i.test(supplier) ? "morrisons" : "other",
  });
  const size = Number(packSize);
  const packCount = Number(packs);
  const packReady = size > 0 && Number.isFinite(packCount) && packCount >= 0;
  const packTotal = packReady ? roundAmount(packCount * size) : 0;

  function touch() {
    setSaved("");
  }

  function applyPacks() {
    if (!packReady) {
      onNote(`Enter a pack size and a pack count for ${item.name}. Decimals such as 0.5, 1.5, and 1.8 are allowed.`);
      setSaved("");
      return;
    }
    setCount(amountText(packTotal));
    setSaved("");
    onNote(`${amountText(packCount)} packs of ${amountText(size)} ${item.unit} is ${amountText(packTotal)} ${item.unit}. Click Save changes to store ${item.name}.`);
  }

  function save() {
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
    }, stockCount, ticked);
    setPrice(amountText(nextPrice));
    setCount(amountText(stockCount));
    setPacks(packsFromStock(stockCount, nextSize));
    setBaseline(`${nextSupplier}|${nextSize}|${nextPrice}|${trimmed}|${stockCount}|${ticked ? 1 : 0}`);
    setSaved("Saved");
    void syncIngredientDesk().then((where) => onNote(ingredientSaveNote(where, item.name)));
  }

  return (
    <tr className="border-b border-[#f0e6d8] align-top">
      <td className="px-3 py-3 font-medium">
        {item.name}
        {confirmed ? null : (
          <span className="mt-1 block text-xs font-semibold text-[#8a4b12]">Unconfirmed by Sarah</span>
        )}
      </td>
      <td className="px-3 py-3">
        <input
          className="w-36 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm"
          value={supplier}
          aria-label={`${item.name} supplier`}
          onChange={(event) => {
            setSupplier(event.target.value);
            touch();
          }}
        />
      </td>
      <td className="px-3 py-3">
        <div className="flex items-center gap-2">
          <input
            className="w-20 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm tabular-nums"
            type="number"
            min="0"
            step="any"
            value={packSize}
            aria-label={`${item.name} pack size`}
            onChange={(event) => {
              setPackSize(event.target.value);
              touch();
            }}
          />
          <span className="text-xs text-[#5c5146]">{item.unit}</span>
        </div>
        <p className="mt-1 text-xs text-[#5c5146]">{item.packLabel}</p>
        <label className="mt-2 block text-xs font-semibold text-[#5c5146]">
          Packs in stock
          <input
            className="mt-1 w-24 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm font-normal text-[#2c241c] tabular-nums"
            type="number"
            min="0"
            step="any"
            value={packs}
            aria-label={`${item.name} pack count`}
            onChange={(event) => {
              setPacks(event.target.value);
              touch();
            }}
          />
        </label>
        <button type="button" className={`${quietClass} mt-2 px-2 py-1`} onClick={applyPacks}>
          Apply packs
        </button>
        <p className="mt-1 text-xs text-[#5c5146]">
          {packReady
            ? `${amountText(packCount)} packs of ${amountText(size)} ${item.unit} is ${amountText(packTotal)} ${item.unit}.`
            : "Enter a pack size above 0."}
        </p>
      </td>
      <td className="px-3 py-3">
        <input
          className="w-24 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm tabular-nums"
          type="number"
          min="0"
          step="any"
          value={count}
          aria-label={`${item.name} stock count`}
          onChange={(event) => {
            setCount(event.target.value);
            touch();
          }}
        />
        <p className="mt-1 text-xs text-[#5c5146]">{item.unit}</p>
      </td>
      <td className="px-3 py-3">
        <label className="block text-xs font-semibold text-[#5c5146]">
          Price
          <span className="mt-1 block text-sm font-normal text-[#2c241c]">{gbp(Number(price) || 0)}</span>
        </label>
        <input
          className="mt-1 w-24 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm tabular-nums"
          type="number"
          min="0"
          step="0.01"
          value={price}
          aria-label={`${item.name} price`}
          onChange={(event) => {
            setPrice(event.target.value);
            touch();
          }}
        />
      </td>
      <td className="px-3 py-3">
        <input
          className="w-full min-w-48 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm"
          value={link}
          aria-label={`${item.name} shopping link`}
          placeholder="https://"
          onChange={(event) => {
            setLink(event.target.value);
            touch();
          }}
        />
        <a className="mt-1 inline-block text-xs font-semibold text-[#7d3044] underline" href={preview.href} target="_blank" rel="noopener noreferrer">
          {preview.saved ? "Open supplier link" : "Search link"}
        </a>
        <label className="mt-2 flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={ticked}
            aria-label={`Confirmed by Sarah for ${item.name}`}
            onChange={(event) => {
              setTicked(event.target.checked);
              touch();
            }}
          />
          Confirmed by Sarah
        </label>
        <button type="button" className={`${primaryClass} mt-2 px-3 py-1.5`} onClick={save}>
          Save changes
        </button>
        {saved ? <p className="mt-1 text-xs font-semibold text-[#1f6b45]">{saved}</p> : null}
      </td>
    </tr>
  );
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
        if (!needle) return true;
        return `${item.name} ${item.supplier} ${item.packLabel} ${item.morrisonsUrl}`.toLowerCase().includes(needle);
      })
      .slice()
      .sort((a, b) => {
        const rank = (confirmed[a.id] ? 1 : 0) - (confirmed[b.id] ? 1 : 0);
        if (rank !== 0) return rank;
        return a.name.localeCompare(b.name, "en-GB") || a.packLabel.localeCompare(b.packLabel, "en-GB");
      });
  }, [catalogue, confirmed, query]);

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
      <h2 className="text-lg font-semibold">{`Ingredients (${catalogue.length})`}</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
        Edit the price, supplier, pack size, pack count, stock, and shopping link on each row. Apply packs turns a pack count into total stock, so 1.5 packs of 160 g becomes 240 g. Tick Confirmed by Sarah, then click Save changes. Unconfirmed rows stay at the top. Saves stay in this browser and are copied to the ingredient file when this server can write it.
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
      <div className="mt-4 overflow-x-auto rounded-lg border border-[#e4d5c3] bg-white">
        <table className="w-full min-w-[1200px] text-left text-sm">
          <thead className="border-b border-[#eadfce] text-xs tracking-wide text-[#5c5146] uppercase">
            <tr>
              <th className="px-3 py-2 font-semibold">Ingredient</th>
              <th className="px-3 py-2 font-semibold">Supplier</th>
              <th className="px-3 py-2 font-semibold">Pack</th>
              <th className="px-3 py-2 font-semibold">In stock</th>
              <th className="px-3 py-2 font-semibold">Price</th>
              <th className="px-3 py-2 font-semibold">Shopping link</th>
            </tr>
          </thead>
          <tbody>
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
            {rows.length === 0 ? (
              <tr>
                <td className="px-3 py-4 text-[#5c5146]" colSpan={6}>
                  No ingredients match that search.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
