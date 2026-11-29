"use client";

import { useMemo, useState, type FormEvent } from "react";
import type { CatalogueItem, SupplyUnit } from "@/lib/costing";
import { isHttpUrl, shoppingLinkFor } from "@/lib/shopping-link";
import { supplyStockKey } from "./stock-amend";

const UNITS: SupplyUnit[] = ["g", "ml", "loaves", "units"];

type IngredientMode = "book" | "packs";

const controlClass =
  "w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c] shadow-sm outline-none focus:border-[#7d3044] focus:ring-2 focus:ring-[#7d3044]/30";

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white hover:bg-[#682736]";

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
  mode,
  onSave,
  onUnconfirm,
  onNote,
}: {
  item: CatalogueItem;
  onHand: number;
  confirmed: boolean;
  mode: IngredientMode;
  onSave: (item: CatalogueItem, patch: Partial<CatalogueItem>, stockCount: number) => void;
  onUnconfirm: (id: string) => void;
  onNote: (message: string) => void;
}) {
  const [supplier, setSupplier] = useState(item.supplier);
  const [packSize, setPackSize] = useState(String(item.packSize));
  const [price, setPrice] = useState(amountText(item.cost));
  const [count, setCount] = useState(amountText(onHand));
  const [packs, setPacks] = useState(packsFromStock(onHand, item.packSize));
  const [link, setLink] = useState(item.morrisonsUrl);
  const [saved, setSaved] = useState("");
  const savedKey = `${item.supplier}|${item.packSize}|${item.cost}|${item.morrisonsUrl}|${onHand}`;
  const [baseline, setBaseline] = useState(savedKey);
  if (saved === "" && savedKey !== baseline) {
    setSupplier(item.supplier);
    setPackSize(String(item.packSize));
    setPrice(amountText(item.cost));
    setCount(amountText(onHand));
    setPacks(packsFromStock(onHand, item.packSize));
    setLink(item.morrisonsUrl);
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
  const packTotal = size > 0 && Number.isFinite(packCount) ? roundAmount(Math.max(0, packCount) * size) : 0;

  function touch() {
    setSaved("");
    if (confirmed) onUnconfirm(item.id);
  }

  function confirm() {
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
    const stockCount = mode === "packs"
      ? packTotal
      : roundAmount(Math.max(0, Number(count) || 0));
    const nextSize = roundAmount(size);
    if (/groceries\.morrisons\.com/i.test(trimmed)) setSupplier(nextSupplier);
    onSave(item, {
      supplier: nextSupplier,
      channel: /morrison/i.test(nextSupplier) ? "morrisons" : "other",
      packSize: nextSize,
      cost: nextPrice,
      morrisonsUrl: trimmed,
    }, stockCount);
    setPrice(amountText(nextPrice));
    setCount(amountText(stockCount));
    setPacks(packsFromStock(stockCount, nextSize));
    setBaseline(`${nextSupplier}|${nextSize}|${nextPrice}|${trimmed}|${stockCount}`);
    setSaved("Saved");
    onNote(
      mode === "packs"
        ? `Confirmed ${item.name}. ${amountText(Math.max(0, packCount))} packs x ${amountText(nextSize)} ${item.unit} is ${amountText(stockCount)} ${item.unit} in stock.`
        : `Confirmed ${item.name}. Price, supplier, pack, stock, and shopping link are stored in this browser.`,
    );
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
        <label className="block text-xs font-semibold text-[#5c5146]">
          Price
          <span className="mt-1 flex items-center gap-1 text-sm font-normal text-[#2c241c]">
            <span>{gbp(Number(price) || 0)}</span>
          </span>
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
      </td>
      <td className="px-3 py-3">
        {mode === "packs" ? (
          <>
            <input
              className="w-24 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm tabular-nums"
              type="number"
              min="0"
              step="any"
              value={packs}
              aria-label={`${item.name} current packs in stock`}
              onChange={(event) => {
                setPacks(event.target.value);
                touch();
              }}
            />
            <p className="mt-1 text-xs text-[#5c5146]">
              {size > 0
                ? `${amountText(Math.max(0, Number.isFinite(packCount) ? packCount : 0))} packs of ${amountText(size)} ${item.unit} is ${amountText(packTotal)} ${item.unit}.`
                : "Enter a pack size above 0."}
            </p>
          </>
        ) : (
          <>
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
          </>
        )}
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
            checked={confirmed}
            aria-label={`Confirmed by Sarah for ${item.name}`}
            onChange={(event) => {
              if (event.target.checked) confirm();
              else onUnconfirm(item.id);
            }}
          />
          Confirmed by Sarah
        </label>
        {saved && confirmed ? <p className="mt-1 text-xs font-semibold text-[#1f6b45]">{saved}</p> : null}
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
  const [mode, setMode] = useState<IngredientMode>("book");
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

  function saveIngredient(item: CatalogueItem, patch: Partial<CatalogueItem>, stockCount: number) {
    onChangeCatalogue(catalogue.map((entry) => (entry.id === item.id ? { ...entry, ...patch } : entry)));
    onChangeStock({ ...stock, [supplyStockKey(item)]: Math.max(0, stockCount) });
    onChangeConfirmed({ ...confirmed, [item.id]: true });
  }

  function unconfirm(id: string) {
    if (!confirmed[id]) return;
    const next = { ...confirmed };
    delete next[id];
    onChangeConfirmed(next);
    setNote(`${catalogue.find((item) => item.id === id)?.name ?? "That ingredient"} is unconfirmed and stays at the top until you tick it again.`);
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
    setNote(`${name} is saved in this browser as unconfirmed. Tick Confirmed by Sarah when the row is ready.`);
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Ingredient views">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "book"}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${mode === "book" ? "bg-[#7d3044] text-white" : "border border-[#e4d5c3] bg-white text-[#2c241c] hover:bg-[#faf6ef]"}`}
          onClick={() => setMode("book")}
        >
          Ingredients
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "packs"}
          className={`rounded-full px-3 py-1.5 text-sm font-semibold ${mode === "packs" ? "bg-[#7d3044] text-white" : "border border-[#e4d5c3] bg-white text-[#2c241c] hover:bg-[#faf6ef]"}`}
          onClick={() => setMode("packs")}
        >
          Current packs in stock
        </button>
      </div>
      <h2 className="mt-4 text-lg font-semibold">{`Ingredients (${catalogue.length})`}</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
        {mode === "packs"
          ? "Enter pack counts such as 1, 0.5, 1.5, or 1.8. The stock total is that count times the pack size, so 1.5 packs of 160 g is 240 g. Tick Confirmed by Sarah to store the price, supplier, pack, stock, and shopping link. Unconfirmed rows stay at the top."
          : "Every ingredient from the recipes, costings, and saved catalogue is listed here, including boxes and pots. Edit the price, supplier, pack size, current stock, and shopping link, then tick Confirmed by Sarah to store them in this browser. Unconfirmed rows stay at the top. The complete shopping list uses the saved link and the saved stock."}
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
          <p className="text-sm text-[#5c5146] sm:col-span-2">Add ingredient saves the new row in this browser. It stays unconfirmed until you tick it.</p>
        </form>
      </details>
      <div className="mt-4 overflow-x-auto rounded-lg border border-[#e4d5c3] bg-white">
        <table className="w-full min-w-[1200px] text-left text-sm">
          <thead className="border-b border-[#eadfce] text-xs tracking-wide text-[#5c5146] uppercase">
            <tr>
              <th className="px-3 py-2 font-semibold">Ingredient</th>
              <th className="px-3 py-2 font-semibold">Price</th>
              <th className="px-3 py-2 font-semibold">Supplier</th>
              <th className="px-3 py-2 font-semibold">Pack</th>
              <th className="px-3 py-2 font-semibold">{mode === "packs" ? "Current packs in stock" : "In stock"}</th>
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
                mode={mode}
                onSave={saveIngredient}
                onUnconfirm={unconfirm}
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
