"use client";

import { type Dispatch, type SetStateAction } from "react";
import { supplyStockKey } from "./stock-amend";
import { cupsBoxEach, cupsLidEach, cupsPack, cupsPot, cupsPotEach, cupsPairEach, CUPS_DIRECT_SIZES } from "@/lib/cups-direct";
import { POT_SIZES, POT_UNIT_COSTS, boxCatalogueId, potCatalogueId, potStockKey, type CatalogueItem } from "@/lib/costing";

function gbp(value: number): string {
  return `£${value.toFixed(2)}`;
}

const controlClass =
  "w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c] shadow-sm outline-none focus:border-[#7d3044] focus:ring-2 focus:ring-[#7d3044]/30";

export default function CupsDirectBoxes({
  catalogue,
  stock,
  onChangeCatalogue,
  onChangeStock,
}: {
  catalogue: CatalogueItem[];
  stock: Record<string, number>;
  onChangeCatalogue: Dispatch<SetStateAction<CatalogueItem[]>>;
  onChangeStock: Dispatch<SetStateAction<Record<string, number>>>;
}) {
  function setCost(id: string, value: number) {
    onChangeCatalogue((current) => current.map((item) => (item.id === id ? { ...item, cost: Math.max(0, value) } : item)));
  }

  function setStock(key: string, value: number) {
    onChangeStock((current) => ({ ...current, [key]: Math.max(0, Math.round(value)) }));
  }

  return (
    <section className="rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="Cups Direct boxes and pots">
      <h2 className="text-lg font-semibold">Cups Direct boxes and lids</h2>
      <p className="mt-1 text-sm leading-6 text-[#5c5146]">
        Four platter sizes. Each price is the box plus the matching lid, using the each price on the Cups Direct page before VAT. Open the box link and the lid link to order that size.
      </p>
      <div className="mt-3 overflow-auto rounded-lg border border-[#eadfce]">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-[#fffaf3] text-xs tracking-wide text-[#5c5146] uppercase">
            <tr>
              <th className="px-3 py-2 font-semibold">Size</th>
              <th className="px-3 py-2 font-semibold">Box and lid (£)</th>
              <th className="px-3 py-2 font-semibold">Total stock</th>
            </tr>
          </thead>
          <tbody>
            {CUPS_DIRECT_SIZES.map((size) => {
              const id = boxCatalogueId(`cups-${size}`);
              const item = catalogue.find((entry) => entry.id === id);
              const pack = cupsPack(size);
              const key = item ? supplyStockKey(item) : `Cups Direct box size ${size}|Cups Direct box size ${size}`;
              return (
                <tr key={size} className="border-t border-[#eadfce] align-top">
                  <td className="px-3 py-2 font-medium">
                    <p>{`Size ${size}`}</p>
                    <p className="mt-1 text-xs font-normal text-[#5c5146]">{`Box ${gbp(cupsBoxEach(size))} plus lid ${gbp(cupsLidEach(size))}. Case prices ${gbp(pack?.boxCasePrice ?? 0)} for ${pack?.boxCase ?? 0} boxes and ${gbp(pack?.lidCasePrice ?? 0)} for ${pack?.lidCase ?? 0} lids.`}</p>
                    <p className="mt-1 flex flex-wrap gap-3 text-xs">
                      {pack ? <a className="font-semibold text-[#7d3044] underline" href={pack.boxUrl} target="_blank" rel="noreferrer">{`Order size ${size} box`}</a> : null}
                      {pack ? <a className="font-semibold text-[#7d3044] underline" href={pack.lidUrl} target="_blank" rel="noreferrer">{`Order size ${size} lid`}</a> : null}
                    </p>
                  </td>
                  <td className="px-3 py-2">
                    <input
                      className={controlClass}
                      type="number"
                      min="0"
                      step="0.01"
                      value={item?.cost ?? cupsPairEach(size)}
                      aria-label={`Cups Direct size ${size} box and lid cost`}
                      onChange={(event) => setCost(id, Number(event.target.value) || 0)}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      className={controlClass}
                      type="number"
                      min="0"
                      step="1"
                      value={stock[key] ?? 0}
                      aria-label={`Cups Direct size ${size} stock`}
                      onChange={(event) => setStock(key, Number(event.target.value) || 0)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <h3 className="mt-6 text-base font-semibold">Cups Direct pots</h3>
      <p className="mt-1 text-sm leading-6 text-[#5c5146]">
        Four pot sizes. The price is the pot only, from the Cups Direct case price before VAT. A case is 1000 pots. Open the link to order that size. Lids are not included.
      </p>
      <div className="mt-3 overflow-auto rounded-lg border border-[#eadfce]">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-[#fffaf3] text-xs tracking-wide text-[#5c5146] uppercase">
            <tr>
              <th className="px-3 py-2 font-semibold">Size</th>
              <th className="px-3 py-2 font-semibold">Pot (£)</th>
              <th className="px-3 py-2 font-semibold">Stock</th>
            </tr>
          </thead>
          <tbody>
            {POT_SIZES.map((size) => {
              const id = potCatalogueId(size);
              const item = catalogue.find((entry) => entry.id === id);
              const pot = cupsPot(size);
              const key = potStockKey(size);
              const legacy = size === "1" ? stock["Small pot|Small pot"] : undefined;
              return (
                <tr key={`pot-${size}`} className="border-t border-[#eadfce] align-top">
                  <td className="px-3 py-2 font-medium">
                    <p>{`Pot size ${size}`}</p>
                    <p className="mt-1 text-xs font-normal text-[#5c5146]">{`Case ${gbp(pot?.casePrice ?? 0)} for ${pot?.caseCount ?? 0} pots. Each ${gbp(cupsPotEach(size))}.`}</p>
                    {pot ? (
                      <p className="mt-1 text-xs">
                        <a className="font-semibold text-[#7d3044] underline" href={pot.url} target="_blank" rel="noreferrer">{`Order size ${size} pot`}</a>
                      </p>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <input
                      className={controlClass}
                      type="number"
                      min="0"
                      step="0.01"
                      value={item?.cost ?? POT_UNIT_COSTS[size]}
                      aria-label={`Pot size ${size} unit cost`}
                      onChange={(event) => setCost(id, Number(event.target.value) || 0)}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      className={controlClass}
                      type="number"
                      min="0"
                      step="1"
                      value={stock[key] ?? legacy ?? 0}
                      aria-label={`Pot size ${size} stock`}
                      onChange={(event) => setStock(key, Number(event.target.value) || 0)}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
