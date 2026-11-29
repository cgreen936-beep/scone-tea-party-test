"use client";

import { useState, type FormEvent } from "react";
import DeskSaveStatus from "@/app/desk-save-status";
import { addSupplierItem, removeSupplierItem, useSupplierItems } from "@/lib/supplier-store";

const controlClass =
  "w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c] shadow-sm outline-none focus:border-[#7d3044] focus:ring-2 focus:ring-[#7d3044]/30";

const primaryClass =
  "inline-flex items-center justify-center rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white hover:bg-[#682736]";

export function AddSupplierPanel({ onAdded }: { onAdded: (supplier: string) => void }) {
  const [supplier, setSupplier] = useState("");
  const [name, setName] = useState("");
  const [cost, setCost] = useState("");
  const [orderUrl, setOrderUrl] = useState("");
  const [note, setNote] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const supplierName = supplier.trim();
    const itemName = name.trim();
    if (!supplierName || !itemName) return;
    addSupplierItem({
      supplier: supplierName,
      name: itemName,
      packLabel: itemName,
      cost: Number(cost) || 0,
      orderUrl: orderUrl.trim(),
    });
    setName("");
    setCost("");
    setOrderUrl("");
    setNote(`${supplierName} is now in Ordering and shopping lists.`);
    onAdded(supplierName);
  }

  return (
    <section className="mt-6" aria-label="Add new supplier">
      <h2 className="text-xl font-semibold">Add new supplier</h2>
      <DeskSaveStatus />
      <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
        Enter the supplier and one item. A link for that supplier is added under Ordering and shopping lists. Paste the product page so the item can be ordered from there.
      </p>
      <form onSubmit={submit} className="mt-4 grid max-w-xl gap-3">
        <label className="text-sm">
          Supplier
          <input className={`${controlClass} mt-1`} value={supplier} onChange={(event) => setSupplier(event.target.value)} required />
        </label>
        <label className="text-sm">
          Item
          <input className={`${controlClass} mt-1`} value={name} onChange={(event) => setName(event.target.value)} required />
        </label>
        <label className="text-sm">
          Cost (£)
          <input className={`${controlClass} mt-1`} type="number" min="0" step="0.01" value={cost} onChange={(event) => setCost(event.target.value)} required />
        </label>
        <label className="text-sm">
          Product link
          <input className={`${controlClass} mt-1`} value={orderUrl} placeholder="https://" onChange={(event) => setOrderUrl(event.target.value)} />
        </label>
        <button type="submit" className={primaryClass}>Add supplier item</button>
      </form>
      {note ? <p className="mt-3 text-sm text-[#1f6b45]">{note}</p> : null}
    </section>
  );
}

export function SupplierOrderPage({ supplier }: { supplier: string }) {
  const items = useSupplierItems().filter((item) => item.supplier === supplier);
  return (
    <section className="mt-6" aria-label={supplier}>
      <h2 className="text-xl font-semibold">{supplier}</h2>
      <p className="mt-1 text-sm leading-6 text-[#5c5146]">Items saved for this supplier. Open a product link to order it.</p>
      <ul className="mt-4 space-y-3">
        {items.map((item) => (
          <li key={item.id} className="rounded-lg border border-[#e4d5c3] bg-white p-4">
            <p className="font-semibold">{item.name}</p>
            <p className="text-sm text-[#5c5146]">{`£${item.cost.toFixed(2)}`}</p>
            <div className="mt-2 flex flex-wrap gap-3">
              {item.orderUrl.startsWith("http") ? (
                <a className="text-sm font-semibold text-[#7d3044] underline" href={item.orderUrl} target="_blank" rel="noreferrer">
                  Order this item
                </a>
              ) : (
                <p className="text-sm text-[#5c5146]">No product link yet.</p>
              )}
              <button type="button" className="text-sm font-semibold text-[#7d3044] underline" onClick={() => removeSupplierItem(item.id)}>
                Remove
              </button>
            </div>
          </li>
        ))}
        {items.length === 0 ? <li className="text-sm text-[#5c5146]">No items are saved for this supplier.</li> : null}
      </ul>
    </section>
  );
}
