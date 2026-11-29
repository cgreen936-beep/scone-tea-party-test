"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { CatalogueItem, SupplyUnit } from "@/lib/costing";
import { isHttpUrl, shoppingLinkFor } from "@/lib/shopping-link";
import { supplyStockKey } from "./stock-amend";

const UNITS: SupplyUnit[] = ["g", "ml", "loaves", "units"];

const controlClass =
  "w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c] shadow-sm outline-none focus:border-[#7d3044] focus:ring-2 focus:ring-[#7d3044]/30";

const secondaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold text-[#2c241c] hover:bg-[#faf6ef]";

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white hover:bg-[#682736]";

function IngredientEditor({
  item,
  onHand,
  onSave,
  onStock,
  onNote,
}: {
  item: CatalogueItem;
  onHand: number;
  onSave: (item: CatalogueItem, patch: Partial<CatalogueItem>, stockCount: number) => void;
  onStock: (item: CatalogueItem, stockCount: number, message: string) => void;
  onNote: (message: string) => void;
}) {
  const [supplier, setSupplier] = useState(item.supplier);
  const [packSize, setPackSize] = useState(String(item.packSize));
  const [count, setCount] = useState(String(onHand));
  const [link, setLink] = useState(item.morrisonsUrl);
  const [received, setReceived] = useState("");
  const [adjust, setAdjust] = useState("");
  const [saved, setSaved] = useState("");
  const savedKey = `${item.supplier}|${item.packSize}|${item.morrisonsUrl}|${onHand}`;
  const [baseline, setBaseline] = useState(savedKey);
  if (saved === "" && savedKey !== baseline) {
    setSupplier(item.supplier);
    setPackSize(String(item.packSize));
    setCount(String(onHand));
    setLink(item.morrisonsUrl);
    setBaseline(savedKey);
  }
  const preview = shoppingLinkFor({
    name: item.name,
    supplier: supplier.trim() || item.supplier,
    shoppingUrl: link.trim(),
    channel: /morrison/i.test(supplier) ? "morrisons" : "other",
  });

  function save() {
    const size = Number(packSize);
    if (!(size > 0)) {
      onNote(`Enter a pack quantity greater than 0 for ${item.name}.`);
      setSaved("");
      return;
    }
    const trimmed = link.trim();
    if (trimmed && !isHttpUrl(trimmed)) {
      onNote("A shopping link needs to start with http:// or https://. Leave it blank to use a search link.");
      setSaved("");
      return;
    }
    const nextSupplier = (/groceries\.morrisons\.com/i.test(trimmed) ? "Morrisons" : supplier.trim()) || item.supplier;
    const stockCount = Math.max(0, Math.round((Number(count) || 0) * 1000) / 1000);
    if (/groceries\.morrisons\.com/i.test(trimmed)) setSupplier(nextSupplier);
    onSave(item, {
      supplier: nextSupplier,
      channel: /morrison/i.test(nextSupplier) ? "morrisons" : "other",
      packSize: Math.round(size * 1000) / 1000,
      morrisonsUrl: trimmed,
    }, stockCount);
    setCount(String(stockCount));
    setBaseline(`${nextSupplier}|${Math.round(size * 1000) / 1000}|${trimmed}|${stockCount}`);
    setSaved("Saved");
    onNote(`Saved ${item.name}. Supplier, pack, stock, and shopping link are stored in this browser.`);
  }

  function addReceived() {
    const amount = Number(received);
    if (!Number.isFinite(amount) || amount === 0) {
      onNote(`Enter how much ${item.name} was received.`);
      return;
    }
    const next = Math.max(0, Math.round(((Number(count) || 0) + amount) * 1000) / 1000);
    setCount(String(next));
    setReceived("");
    setBaseline(`${supplier}|${packSize}|${link}|${next}`);
    setSaved("Saved");
    onStock(item, next, `Stocked in ${amount} ${item.unit} of ${item.name}. Saved in this browser. Shortages use this new count.`);
  }

  function applyAdjust() {
    const amount = Number(adjust);
    if (!Number.isFinite(amount) || amount === 0) {
      onNote(`Enter an adjustment for ${item.name}. Use a minus amount to take stock off.`);
      return;
    }
    const next = Math.max(0, Math.round(((Number(count) || 0) + amount) * 1000) / 1000);
    setCount(String(next));
    setAdjust("");
    setBaseline(`${supplier}|${packSize}|${link}|${next}`);
    setSaved("Saved");
    onStock(item, next, `Adjusted ${item.name} by ${amount} ${item.unit}. Saved in this browser. The shortage list uses this count.`);
  }

  return (
    <tr className="border-b border-[#f0e6d8] align-top">
      <td className="px-3 py-3 font-medium">{item.name}</td>
      <td className="px-3 py-3">
        <input
          className="w-36 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm"
          value={supplier}
          aria-label={`${item.name} supplier`}
          onChange={(event) => {
            setSupplier(event.target.value);
            setSaved("");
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
            aria-label={`${item.name} pack quantity`}
            onChange={(event) => {
              setPackSize(event.target.value);
              setSaved("");
            }}
          />
          <span className="text-xs text-[#5c5146]">{item.unit}</span>
        </div>
        <p className="mt-1 text-xs text-[#5c5146]">{item.packLabel}</p>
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
            setSaved("");
          }}
        />
        <p className="mt-1 text-xs text-[#5c5146]">{item.unit}</p>
      </td>
      <td className="px-3 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="w-20 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm tabular-nums"
            type="number"
            min="0"
            step="any"
            value={received}
            aria-label={`${item.name} stock received`}
            onChange={(event) => setReceived(event.target.value)}
          />
          <button type="button" className={secondaryClass} onClick={addReceived}>
            Add received
          </button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            className="w-20 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm tabular-nums"
            type="number"
            step="any"
            value={adjust}
            aria-label={`${item.name} stock adjustment`}
            onChange={(event) => setAdjust(event.target.value)}
          />
          <button type="button" className={secondaryClass} onClick={applyAdjust}>
            Log adjustment
          </button>
        </div>
      </td>
      <td className="px-3 py-3">
        <input
          className="w-full min-w-48 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm"
          value={link}
          aria-label={`${item.name} shopping link`}
          placeholder="https://"
          onChange={(event) => {
            setLink(event.target.value);
            setSaved("");
          }}
        />
        <a className="mt-1 inline-block text-xs font-semibold text-[#7d3044] underline" href={preview.href} target="_blank" rel="noopener noreferrer">
          {preview.saved ? "Open supplier link" : "Search link"}
        </a>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className={primaryClass} onClick={save}>
            Save changes
          </button>
          {saved ? <span className="text-xs font-semibold text-[#1f6b45]">{saved}</span> : null}
        </div>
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
  onChangeCatalogue,
  onChangeStock,
}: {
  catalogue: CatalogueItem[];
  stock: Record<string, number>;
  onChangeCatalogue: (next: CatalogueItem[]) => void;
  onChangeStock: (next: Record<string, number>) => void;
}) {
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState({
    name: "",
    supplier: "Morrisons",
    unit: "g" as SupplyUnit,
    packSize: "1",
    packLabel: "",
    url: "",
    stock: "",
  });

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return catalogue.filter((item) => {
      if (!needle) return true;
      return `${item.name} ${item.supplier} ${item.packLabel} ${item.morrisonsUrl}`.toLowerCase().includes(needle);
    });
  }, [catalogue, query]);

  function saveIngredient(item: CatalogueItem, patch: Partial<CatalogueItem>, stockCount: number) {
    onChangeCatalogue(catalogue.map((entry) => (entry.id === item.id ? { ...entry, ...patch } : entry)));
    onChangeStock({ ...stock, [supplyStockKey(item)]: Math.max(0, stockCount) });
  }

  function saveStock(item: CatalogueItem, stockCount: number, message: string) {
    onChangeStock({ ...stock, [supplyStockKey(item)]: Math.max(0, stockCount) });
    setNote(message);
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
      cost: 0,
      morrisonsUrl: url,
    };
    onChangeCatalogue([...catalogue, item]);
    const opening = Number(draft.stock);
    if (Number.isFinite(opening) && opening > 0) {
      onChangeStock({ ...stock, [supplyStockKey(item)]: opening });
    }
    setDraft({ name: "", supplier: "Morrisons", unit: "g", packSize: "1", packLabel: "", url: "", stock: "" });
    setNote(`${name} is saved in this browser. It is on the ingredient list and in the shortage calculations.`);
  }

  return (
    <div className="mt-4">
      <h2 className="text-lg font-semibold">{`Ingredients (${catalogue.length})`}</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
        Every ingredient from the recipes, costings, and saved catalogue is listed here, including boxes and pots. Add a new ingredient, then use Save changes on a row to store the supplier, pack, stock, and shopping link in this browser. Add received and Log adjustment save the new stock count straight away. The complete shopping list uses the saved link.
      </p>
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
      <details open className="mt-4 rounded-lg border border-[#e4d5c3] bg-[#faf6ef]">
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
            <span className="mb-1 block font-medium">Pack quantity</span>
            <input className={controlClass} type="number" min="0" step="any" value={draft.packSize} onChange={(event) => setDraft((current) => ({ ...current, packSize: event.target.value }))} />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">Pack label</span>
            <input className={controlClass} value={draft.packLabel} onChange={(event) => setDraft((current) => ({ ...current, packLabel: event.target.value }))} placeholder="Optional" />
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
          <p className="text-sm text-[#5c5146] sm:col-span-2">Add ingredient saves the new row in this browser.</p>
        </form>
      </details>
      <div className="mt-4 overflow-x-auto rounded-lg border border-[#e4d5c3] bg-white">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead className="border-b border-[#eadfce] text-xs tracking-wide text-[#5c5146] uppercase">
            <tr>
              <th className="px-3 py-2 font-semibold">Ingredient</th>
              <th className="px-3 py-2 font-semibold">Supplier</th>
              <th className="px-3 py-2 font-semibold">Pack</th>
              <th className="px-3 py-2 font-semibold">In stock</th>
              <th className="px-3 py-2 font-semibold">Stock in</th>
              <th className="px-3 py-2 font-semibold">Shopping link</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => (
              <IngredientEditor
                key={item.id}
                item={item}
                onHand={stock[supplyStockKey(item)] ?? 0}
                onSave={saveIngredient}
                onStock={saveStock}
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
