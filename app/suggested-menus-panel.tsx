"use client";

import { useEffect, useState } from "react";
import {
  coverageLabel,
  type MenuAudience,
  type MenuStyle,
  type PortionCoverage,
  type SuggestedMenuItem,
  type SuggestedMenuTemplate,
} from "@/lib/suggested-menus";
import { pushSuggestedMenus, syncSuggestedMenus, useSuggestedMenus } from "@/lib/suggested-menus-store";

const STYLES: MenuStyle[] = ["Core", "Classic", "Premier", "Luxury"];
const COVERAGES: PortionCoverage[] = ["light-grazing", "standard-spread", "hearty-spread"];
const AUDIENCES: MenuAudience[] = ["normal", "corporate", "both"];

function blankItem(): SuggestedMenuItem {
  return { name: "", quantityPerGuest: 1, unitPrice: 0 };
}

function blankMenu(): SuggestedMenuTemplate {
  return {
    id: `suggested-${Date.now()}`,
    name: "New suggested menu",
    audience: "both",
    style: "Classic",
    coverage: "standard-spread",
    guests: 20,
    covers: 10,
    items: [blankItem()],
  };
}

function pounds(value: number): string {
  return `£${(Number.isFinite(value) ? value : 0).toFixed(2)}`;
}

export default function SuggestedMenusPanel() {
  const menus = useSuggestedMenus();
  const [draft, setDraft] = useState<SuggestedMenuTemplate | null>(null);
  const [status, setStatus] = useState("");
  const [tone, setTone] = useState<"database" | "local">("local");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void syncSuggestedMenus().then((result) => {
      if (!live) return;
      setStatus(result.message);
      setTone(result.tone);
    });
    return () => {
      live = false;
    };
  }, []);

  async function persist(next: SuggestedMenuTemplate[]) {
    setBusy(true);
    const result = await pushSuggestedMenus(next);
    setStatus(result.message);
    setTone(result.tone);
    setBusy(false);
  }

  function saveDraft() {
    if (!draft) return;
    const items = draft.items.filter((item) => item.name.trim());
    if (!draft.name.trim() || items.length === 0) {
      setTone("local");
      setStatus("Add a menu name and at least one item before saving.");
      return;
    }
    const menu = { ...draft, name: draft.name.trim(), items };
    const next = menus.some((entry) => entry.id === menu.id)
      ? menus.map((entry) => (entry.id === menu.id ? menu : entry))
      : [menu, ...menus];
    setDraft(null);
    void persist(next);
  }

  return (
    <section className="mt-4 rounded-lg border border-[#e4d5c3] bg-[#fffaf3] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Suggested menus</h2>
          <p className="mt-1 text-sm leading-6 text-[#5c5146]">
            Save mock menus with a guest count, covers, portion coverage, style, and audience. Item quantities are per guest and prices are in GBP. Nothing is sent to Wix.
          </p>
        </div>
        <button type="button" className="inline-flex items-center justify-center rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white" onClick={() => setDraft(blankMenu())}>
          New menu
        </button>
      </div>
      {status ? (
        <p className="mt-3 text-sm font-semibold" style={{ color: tone === "database" ? "#1d6b3a" : "#6b3208" }} role="status">
          {status}
        </p>
      ) : null}
      {menus.length === 0 ? <p className="mt-4 text-sm text-[#5c5146]">No suggested menus are saved in this browser yet.</p> : null}
      <ul className="mt-4 grid gap-3">
        {menus.map((menu) => (
          <li key={menu.id} className="rounded-lg border border-[#e4d5c3] bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{menu.name}</p>
                <p className="mt-1 text-sm text-[#5c5146]">
                  {menu.style}, {coverageLabel(menu.coverage)}, {menu.audience}, {menu.guests} guests, {menu.covers} covers
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" className="rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold" onClick={() => setDraft(menu)}>Edit</button>
                <button type="button" className="rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold" disabled={busy} onClick={() => void persist(menus.filter((entry) => entry.id !== menu.id))}>Delete</button>
              </div>
            </div>
            <ul className="mt-3 text-sm leading-6">
              {menu.items.map((item) => (
                <li key={`${menu.id}-${item.name}-${item.quantityPerGuest}`}>{item.name}, {item.quantityPerGuest} per guest, {pounds(item.unitPrice)} each</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      {draft ? (
        <form
          className="mt-4 rounded-lg border border-[#e4d5c3] bg-white p-4"
          onSubmit={(event) => {
            event.preventDefault();
            saveDraft();
          }}
        >
          <h3 className="text-lg font-semibold">{menus.some((entry) => entry.id === draft.id) ? "Edit menu" : "New menu"}</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Menu name
              <input className="mt-1 w-full rounded-md border border-[#c4a574] px-3 py-2 font-normal" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <label className="block text-sm font-semibold">
              Audience
              <select className="mt-1 w-full rounded-md border border-[#c4a574] px-3 py-2 font-normal" value={draft.audience} onChange={(event) => setDraft({ ...draft, audience: event.target.value as MenuAudience })}>
                {AUDIENCES.map((audience) => <option key={audience} value={audience}>{audience}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Style
              <select className="mt-1 w-full rounded-md border border-[#c4a574] px-3 py-2 font-normal" value={draft.style} onChange={(event) => setDraft({ ...draft, style: event.target.value as MenuStyle })}>
                {STYLES.map((style) => <option key={style} value={style}>{style}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Portion coverage
              <select className="mt-1 w-full rounded-md border border-[#c4a574] px-3 py-2 font-normal" value={draft.coverage} onChange={(event) => setDraft({ ...draft, coverage: event.target.value as PortionCoverage })}>
                {COVERAGES.map((coverage) => <option key={coverage} value={coverage}>{coverageLabel(coverage)}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              Guests
              <input className="mt-1 w-full rounded-md border border-[#c4a574] px-3 py-2 font-normal" type="number" min={1} max={500} value={draft.guests} onChange={(event) => setDraft({ ...draft, guests: Number(event.target.value) || 1 })} />
            </label>
            <label className="block text-sm font-semibold">
              Covers
              <input className="mt-1 w-full rounded-md border border-[#c4a574] px-3 py-2 font-normal" type="number" min={1} max={500} value={draft.covers} onChange={(event) => setDraft({ ...draft, covers: Number(event.target.value) || 1 })} />
            </label>
          </div>
          <div className="mt-4 grid gap-2">
            {draft.items.map((item, index) => (
              <div key={`${draft.id}-${index}`} className="grid gap-2 sm:grid-cols-[1fr_8rem_8rem_auto]">
                <input className="rounded-md border border-[#c4a574] px-3 py-2 text-sm" aria-label="Item name" placeholder="Item name" value={item.name} onChange={(event) => setDraft({ ...draft, items: draft.items.map((entry, itemIndex) => itemIndex === index ? { ...entry, name: event.target.value } : entry) })} />
                <input className="rounded-md border border-[#c4a574] px-3 py-2 text-sm" aria-label="Quantity per guest" type="number" min={0.01} step={0.01} value={item.quantityPerGuest} onChange={(event) => setDraft({ ...draft, items: draft.items.map((entry, itemIndex) => itemIndex === index ? { ...entry, quantityPerGuest: Number(event.target.value) || 0 } : entry) })} />
                <input className="rounded-md border border-[#c4a574] px-3 py-2 text-sm" aria-label="Price in GBP" type="number" min={0} step={0.01} value={item.unitPrice} onChange={(event) => setDraft({ ...draft, items: draft.items.map((entry, itemIndex) => itemIndex === index ? { ...entry, unitPrice: Number(event.target.value) || 0 } : entry) })} />
                <button type="button" className="rounded-md border border-[#c4a574] px-3 py-2 text-sm font-semibold" onClick={() => setDraft({ ...draft, items: draft.items.filter((_, itemIndex) => itemIndex !== index) })}>Remove</button>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold" onClick={() => setDraft({ ...draft, items: [...draft.items, blankItem()] })}>Add item</button>
            <button type="submit" className="rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white" disabled={busy}>{busy ? "Saving" : "Save menu"}</button>
            <button type="button" className="rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
