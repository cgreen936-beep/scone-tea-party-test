import { invoicePdfBytes } from "@/lib/invoice-pdf";

export interface ShoppingListPdfRow {
  name: string;
  packs: number;
  amount: number;
  unit: string;
  supplier: string;
}

function pdfAmount(value: number): string {
  const rounded = Math.round((Number.isFinite(value) ? value : 0) * 1000) / 1000;
  return String(rounded);
}

function savePdf(name: string, bytes: Uint8Array) {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function downloadShoppingListPdf(rows: ShoppingListPdfRow[]) {
  const lines = [
    "Shopping list",
    "Scone Tea Party Ltd",
    "",
    "Item",
    "Quantity",
    "Supplier",
    "",
    ...rows.flatMap((row) => [
      row.name || "Item",
      `${pdfAmount(row.packs)} packs (${pdfAmount(row.amount)} ${row.unit || "units"})`,
      row.supplier || "Supplier",
      "",
    ]),
  ];
  savePdf("shopping-list.pdf", invoicePdfBytes(lines));
}
