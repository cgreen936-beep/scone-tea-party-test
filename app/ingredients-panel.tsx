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
  const [received, setReceived] = useState<Record<string, string>>({});
  const [adjust, setAdjust] = useState<Record<string, string>>({});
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

  function updateItem(id: string, patch: Partial<CatalogueItem>) {
    onChangeCatalogue(catalogue.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function setStock(item: CatalogueItem, value: number) {
    const key = supplyStockKey(item);
    onChangeStock({ ...stock, [key]: Math.max(0, Math.round(value * 1000) / 1000) });
  }

  function addReceived(item: CatalogueItem) {
    const amount = Number(received[item.id]);
    if (!Number.isFinite(amount) || amount === 0) {
      setNote(`Enter how much ${item.name} was received.`);
      return;
    }
    const key = supplyStockKey(item);
    const next = Math.max(0, (stock[key] ?? 0) + amount);
    onChangeStock({ ...stock, [key]: Math.round(next * 1000) / 1000 });
    setReceived((current) => ({ ...current, [item.id]: "" }));
    setNote(`Stocked in ${amount} ${item.unit} of ${item.name}. Shortages use this new count.`);
  }

  function applyAdjust(item: CatalogueItem) {
    const amount = Number(adjust[item.id]);
    if (!Number.isFinite(amount) || amount === 0) {
      setNote(`Enter an adjustment for ${item.name}. Use a minus amount to take stock off.`);
      return;
    }
    const key = supplyStockKey(item);
    const next = Math.max(0, (stock[key] ?? 0) + amount);
    onChangeStock({ ...stock, [key]: Math.round(next * 1000) / 1000 });
    setAdjust((current) => ({ ...current, [item.id]: "" }));
    setNote(`Adjusted ${item.name} by ${amount} ${item.unit}. The shortage list uses this count.`);
  }

  function saveLink(item: CatalogueItem, value: string) {
    const trimmed = value.trim();
    if (trimmed && !isHttpUrl(trimmed)) {
      setNote("A shopping link needs to start with http:// or https://. Leave it blank to use a search link.");
      return;
    }
    const supplier = /groceries\.morrisons\.com/i.test(trimmed) ? "Morrisons" : item.supplier;
    updateItem(item.id, {
      morrisonsUrl: trimmed,
      supplier,
      channel: /morrison/i.test(supplier) ? "morrisons" : "other",
    });
    setNote(trimmed ? `Saved the shopping link for ${item.name}.` : `Cleared the shopping link for ${item.name}. The list will use a search link.`);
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
    setNote(`${name} is on the ingredient list and in the shortage calculations.`);
  }

  return (
    <div className="mt-4">
      <h2 className="text-lg font-semibold">{`Ingredients (${catalogue.length})`}</h2>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
        Every ingredient from the recipes, costings, and saved catalogue is listed here, including boxes and pots. Stock in, exact counts, and adjustments are saved in this browser and feed shortages. Set the supplier and the exact ordering link once. The complete shopping list uses that link.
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
      <details className="mt-4 rounded-lg border border-[#e4d5c3] bg-[#faf6ef]">
        <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">Add an ingredient</summary>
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
            <span className="mb-1 block font-medium">Opening stock</span>
            <input className={controlClass} type="number" min="0" step="any" value={draft.stock} onChange={(event) => setDraft((current) => ({ ...current, stock: event.target.value }))} />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="mb-1 block font-medium">Shopping link</span>
            <input className={controlClass} value={draft.url} onChange={(event) => setDraft((current) => ({ ...current, url: event.target.value }))} placeholder="https://" />
          </label>
          <button type="submit" className={primaryClass}>Add ingredient</button>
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
            {rows.map((item) => {
              const key = supplyStockKey(item);
              const onHand = stock[key] ?? 0;
                    const link = shoppingLinkFor({
                      name: item.name,
                      supplier: item.supplier,
                      shoppingUrl: item.morrisonsUrl,
                      channel: item.channel,
                    });
              return (
                <tr key={item.id} className="border-b border-[#f0e6d8] align-top">
                  <td className="px-3 py-3 font-medium">{item.name}</td>
                  <td className="px-3 py-3">
                    <input
                      className="w-36 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm"
                      value={item.supplier}
                      aria-label={`${item.name} supplier`}
                      onChange={(event) => {
                        const supplier = event.target.value;
                        updateItem(item.id, {
                          supplier,
                          channel: /morrison/i.test(supplier) ? "morrisons" : "other",
                        });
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
                        value={item.packSize}
                        aria-label={`${item.name} pack size`}
                        onChange={(event) => updateItem(item.id, { packSize: Math.max(0, Number(event.target.value) || 0) || item.packSize })}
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
                      value={onHand}
                      aria-label={`${item.name} stock count`}
                      onChange={(event) => setStock(item, Number(event.target.value) || 0)}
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
                        value={received[item.id] ?? ""}
                        aria-label={`${item.name} stock received`}
                        onChange={(event) => setReceived((current) => ({ ...current, [item.id]: event.target.value }))}
                      />
                      <button type="button" className={secondaryClass} onClick={() => addReceived(item)}>
                        Add received
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input
                        className="w-20 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm tabular-nums"
                        type="number"
                        step="any"
                        value={adjust[item.id] ?? ""}
                        aria-label={`${item.name} stock adjustment`}
                        onChange={(event) => setAdjust((current) => ({ ...current, [item.id]: event.target.value }))}
                      />
                      <button type="button" className={secondaryClass} onClick={() => applyAdjust(item)}>
                        Log adjustment
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <input
                      className="w-full min-w-48 rounded-md border border-[#e4d5c3] bg-white px-2 py-1 text-sm"
                      defaultValue={item.morrisonsUrl}
                      key={`${item.id}:${item.morrisonsUrl}`}
                      aria-label={`${item.name} shopping link`}
                      placeholder="https://"
                      onBlur={(event) => {
                        if (event.target.value.trim() !== item.morrisonsUrl) saveLink(item, event.target.value);
                      }}
                    />
                    <a className="mt-1 inline-block text-xs font-semibold text-[#7d3044] underline" href={link.href} target="_blank" rel="noopener noreferrer">
                      {link.saved ? "Open supplier link" : "Search link"}
                    </a>
                  </td>
                </tr>
              );
            })}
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
