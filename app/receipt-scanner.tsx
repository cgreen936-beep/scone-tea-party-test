"use client";

import { useRef, useState } from "react";
import { updateBusinessBooks } from "@/lib/business-books";
import { placeFromId, placeId, placeLabel, readReceipt, RECEIPT_PLACES, type ReceiptDraft } from "@/lib/receipt-read";
import { saveReceipt, updateReceipt, useReceipts, type StoredReceipt } from "@/lib/receipt-store";

const controlClass =
  "w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2 text-sm text-[#2c241c] shadow-sm outline-none focus:border-[#7d3044] focus:ring-2 focus:ring-[#7d3044]/30";

const secondaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md border border-[#c4a574] bg-white px-3 py-2 text-sm font-semibold text-[#2c241c] hover:bg-[#faf6ef] disabled:cursor-not-allowed disabled:opacity-60";

const primaryClass =
  "inline-flex items-center justify-center gap-2 rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white hover:bg-[#682736] disabled:cursor-not-allowed disabled:bg-[#c9b2b8]";

function compressPhoto(file: File): Promise<string> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 900 / Math.max(image.width, 1));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.55));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      resolve("");
    };
    image.src = url;
  });
}

function applyToBooks(receipt: StoredReceipt): { extraId?: string; overheadId?: string; previousMonthly?: number } {
  const chosen = placeFromId(receipt.place);
  let extraId: string | undefined;
  let overheadId: string | undefined;
  let previousMonthly: number | undefined;
  updateBusinessBooks((current) => {
    if (chosen.kind === "overhead") {
      overheadId = chosen.overheadId;
      previousMonthly = current.overheads.find((row) => row.id === chosen.overheadId)?.monthlyAmount ?? 0;
      return {
        ...current,
        overheads: current.overheads.map((row) =>
          row.id === chosen.overheadId ? { ...row, monthlyAmount: receipt.amount, enabled: true } : row,
        ),
      };
    }
    extraId = `extra-${current.nextExtraId}`;
    return {
      ...current,
      nextExtraId: current.nextExtraId + 1,
      extras: [
        {
          id: extraId,
          date: receipt.date,
          category: chosen.category,
          description: receipt.merchant,
          amount: receipt.amount,
          notes: "Added from a confirmed receipt.",
        },
        ...current.extras,
      ],
    };
  });
  return { extraId, overheadId, previousMonthly };
}

function undoBooks(receipt: StoredReceipt) {
  updateBusinessBooks((current) => {
    if (receipt.extraId) {
      return { ...current, extras: current.extras.filter((row) => row.id !== receipt.extraId) };
    }
    if (receipt.overheadId) {
      return {
        ...current,
        overheads: current.overheads.map((row) =>
          row.id === receipt.overheadId ? { ...row, monthlyAmount: receipt.previousMonthly ?? 0 } : row,
        ),
      };
    }
    return current;
  });
}

export async function captureReceipt(file: File): Promise<string> {
  const image = await compressPhoto(file);
  let merchant = "Receipt";
  let date = "";
  let amount = 0;
  let place = "extra:other";
  let reason = "Saved from the scan. Check the shop, date, amount, and cost place.";
  try {
    const response = await fetch("/api/receipt-scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: image.replace(/^data:image\/\w+;base64,/, ""), mediaType: "image/jpeg" }),
    });
    const payload = (await response.json()) as { draft?: ReceiptDraft | null };
    if (payload.draft) {
      merchant = payload.draft.merchant || merchant;
      date = payload.draft.date || "";
      amount = payload.draft.amount ?? 0;
      place = placeId(payload.draft.place);
      reason = payload.draft.reason || reason;
    }
  } catch {
    reason = "The photo is saved. The details could not be read, so check the shop, date, and amount.";
  }
  saveReceipt({ merchant, date, amount, place, reason, image });
  return "The receipt is saved under Receipts. Check it before the cost is added.";
}

export default function ReceiptScanner() {
  const receipts = useReceipts();
  const cameraRef = useRef<HTMLInputElement>(null);
  const [pasted, setPasted] = useState("");
  const [merchant, setMerchant] = useState("");
  const [date, setDate] = useState("");
  const [amount, setAmount] = useState("");
  const [place, setPlace] = useState("extra:other");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState("");
  const [pending, setPending] = useState(false);
  const waiting = receipts.filter((receipt) => !receipt.confirmed);

  function showDraft(draft: ReceiptDraft, sourceNote: string) {
    setMerchant(draft.merchant);
    setDate(draft.date);
    setAmount(draft.amount === null ? "" : draft.amount.toFixed(2));
    setPlace(placeId(draft.place));
    setReason(draft.reason);
    setNote(sourceNote);
  }

  async function readPasted() {
    const text = pasted.trim();
    if (!text) {
      setNote("Paste the receipt text, or open the camera.");
      return;
    }
    showDraft(readReceipt(text), "The assistant read this on this machine and assigned a cost place. Save it, then tick the box when the details are right.");
  }

  async function readPhoto(file: File) {
    setPending(true);
    try {
      setNote(await captureReceipt(file));
      setPhoto("");
      setAmount("");
    } catch {
      setNote("The photo could not be saved. Try the camera again.");
    } finally {
      setPending(false);
    }
  }

  function keepReceipt() {
    const value = Math.round((Number(amount) || 0) * 100) / 100;
    if (value <= 0) {
      setNote("Enter an amount above £0.00 before saving the receipt.");
      return;
    }
    saveReceipt({
      merchant: merchant.trim() || "Receipt",
      date,
      amount: value,
      place,
      reason,
      image: photo,
    });
    setPasted("");
    setAmount("");
    setPhoto("");
    setNote("Saved for accounts. It stays unconfirmed until you tick it.");
  }

  function toggleConfirmed(receipt: StoredReceipt, confirmed: boolean) {
    if (confirmed) {
      if (receipt.amount <= 0) return;
      const applied = applyToBooks(receipt);
      updateReceipt(receipt.id, { confirmed: true, ...applied });
      return;
    }
    undoBooks(receipt);
    updateReceipt(receipt.id, { confirmed: false, extraId: undefined, overheadId: undefined, previousMonthly: undefined });
  }

  return (
    <section id="receipt-scanner" className="mt-6 rounded-lg border border-[#e4d5c3] bg-white p-4" aria-label="Receipt scanner">
      <h3 className="text-lg font-semibold">Receipt scanner</h3>
      <p className="mt-1 max-w-3xl text-sm leading-6 text-[#5c5146]">
        Open the camera, or use Scan a receipt at the top of the desk. The photo is read and saved here straight away, still unchecked. Tick a receipt only when the shop, date, amount, and cost place are right. The cost is added then.
      </p>
      <input
        ref={cameraRef}
        className="hidden"
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readPhoto(file);
        }}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={primaryClass} onClick={() => cameraRef.current?.click()} disabled={pending}>
          {pending ? "Reading photo" : "Open camera"}
        </button>
        <button type="button" className={secondaryClass} onClick={() => void readPasted()} disabled={pending}>
          Read pasted receipt
        </button>
      </div>
      <label className="mt-3 block text-sm">
        Or paste the receipt text
        <textarea className={`${controlClass} mt-1 min-h-24`} value={pasted} onChange={(event) => setPasted(event.target.value)} />
      </label>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt="Receipt photo waiting to be saved" className="mt-3 max-h-48 rounded-md border border-[#e4d5c3]" />
      ) : null}
      {note ? <p className="mt-3 text-sm leading-6 text-[#5c5146]">{note}</p> : null}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Shop or supplier
          <input className={`${controlClass} mt-1`} value={merchant} onChange={(event) => setMerchant(event.target.value)} />
        </label>
        <label className="block text-sm">
          Date
          <input className={`${controlClass} mt-1`} type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <label className="block text-sm">
          Amount (£)
          <input className={`${controlClass} mt-1`} type="number" min={0} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} />
        </label>
        <label className="block text-sm">
          Add this cost to
          <select className={`${controlClass} mt-1`} value={place} onChange={(event) => setPlace(event.target.value)}>
            {RECEIPT_PLACES.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.label}</option>
            ))}
          </select>
        </label>
      </div>
      {reason ? <p className="mt-3 text-sm leading-6 text-[#5c5146]">{reason}</p> : null}
      <button type="button" className={`${primaryClass} mt-3`} onClick={keepReceipt}>
        Save receipt
      </button>
      <div className="mt-6">
        <h4 className="text-base font-semibold">{`Receipts waiting for Sarah (${waiting.length})`}</h4>
        <p className="mt-1 text-sm leading-6 text-[#5c5146]">Tick a receipt when the shop, date, amount, and cost place are right. The cost is added then. Untick it to take that cost back off.</p>
        <ul className="mt-3 space-y-3">
          {waiting.map((receipt) => (
            <li key={receipt.id} className="rounded-md border border-[#eadfce] p-3">
              {receipt.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={receipt.image} alt={`Saved receipt from ${receipt.merchant}`} className="mb-2 max-h-40 rounded-md" />
              ) : null}
              <p className="text-sm font-semibold">{`${receipt.merchant}, £${receipt.amount.toFixed(2)}${receipt.date ? `, ${receipt.date}` : ""}`}</p>
              <p className="text-sm text-[#5c5146]">{placeLabel(placeFromId(receipt.place))}. {receipt.reason}</p>
              <label className="mt-2 flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={false} onChange={(event) => toggleConfirmed(receipt, event.target.checked)} />
                Sarah confirms this receipt
              </label>
            </li>
          ))}
          {waiting.length === 0 ? <li className="text-sm text-[#5c5146]">No receipts are waiting.</li> : null}
        </ul>
      </div>
      {receipts.some((receipt) => receipt.confirmed) ? (
        <div className="mt-4">
          <h4 className="text-base font-semibold">Confirmed receipts</h4>
          <ul className="mt-2 space-y-2">
            {receipts.filter((receipt) => receipt.confirmed).map((receipt) => (
              <li key={receipt.id} className="rounded-md border border-[#eadfce] p-3 text-sm">
                <p className="font-semibold">{`${receipt.merchant}, £${receipt.amount.toFixed(2)}, ${placeLabel(placeFromId(receipt.place))}`}</p>
                <label className="mt-2 flex items-center gap-2">
                  <input type="checkbox" checked onChange={(event) => toggleConfirmed(receipt, event.target.checked)} />
                  Sarah confirms this receipt
                </label>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
