import type { CorporateInvoice } from "@/lib/corporate-accounts";
import { bookInvoiceToDocument, invoiceTotal, lineAmount, type InvoiceDocumentModel, type InvoiceTerms, DEFAULT_INVOICE_TERMS } from "@/lib/invoice-view";

function pdfEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function wrapLines(text: string, width = 90): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > width) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function invoiceLetter(invoice: CorporateInvoice, terms: InvoiceTerms = DEFAULT_INVOICE_TERMS): string[] {
  return documentLetter(bookInvoiceToDocument(invoice), terms);
}

function itemRows(line: InvoiceDocumentModel["lines"][number]): string[] {
  const name = wrapLines(line.description || "Catering", 78);
  if (line.quantity == null && line.price == null) return [...name, ""];
  const detail = [
    line.quantity == null ? "" : `Quantity ${line.quantity}`,
    line.price == null ? "" : `Price GBP ${line.price.toFixed(2)}`,
    line.quantity != null && line.price != null ? `Amount GBP ${lineAmount(line).toFixed(2)}` : "",
  ].filter(Boolean);
  return [...name, detail.join("    "), ""];
}

export function documentLetter(model: InvoiceDocumentModel, terms: InvoiceTerms = DEFAULT_INVOICE_TERMS): string[] {
  const total = invoiceTotal(model.lines, model.statedTotal);
  return [
    "INVOICE",
    "Scone Tea Party Ltd",
    "https://www.sconeteaparty.co.uk/",
    "Silverdale (ST5). Collections at Knutton.",
    "",
    "Bill to",
    ...model.billLines.flatMap((line) => wrapLines(line, 78)),
    "",
    `Invoice number: ${model.id}`,
    `Invoice date: ${model.issueDate}`,
    `Payment due: ${model.dueDate}`,
    "",
    "Items",
    ...model.lines.flatMap((line) => itemRows(line)),
    `Total: GBP ${total.toFixed(2)}`,
    `Amount due: GBP ${total.toFixed(2)}`,
    "",
    "Payment terms",
    ...wrapLines(terms.paymentTerms || DEFAULT_INVOICE_TERMS.paymentTerms, 78),
    "",
    "Bank details",
    ...wrapLines(terms.bankDetails || "Bank details have not been added for this client.", 78),
    "",
    "Notes",
    ...wrapLines(terms.footerNotes || DEFAULT_INVOICE_TERMS.footerNotes, 78),
  ];
}

function pageStream(lines: string[]): string {
  const commands = ["BT", "/F1 11 Tf", "50 800 Td", "14 TL"];
  for (const line of lines) {
    commands.push(`(${pdfEscape(line)}) Tj`, "T*");
  }
  commands.push("ET");
  return commands.join("\n");
}

export function invoicePdfBytes(lines: string[]): Uint8Array {
  const pageSize = 46;
  const chunks: string[][] = [];
  for (let index = 0; index < lines.length; index += pageSize) chunks.push(lines.slice(index, index + pageSize));
  if (chunks.length === 0) chunks.push([]);
  const fontId = 3 + chunks.length * 2;
  const pageIds = chunks.map((_, index) => 3 + index * 2);
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    `2 0 obj << /Type /Pages /Count ${chunks.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >> endobj\n`,
  ];
  chunks.forEach((chunk, index) => {
    const stream = pageStream(chunk);
    const pageId = pageIds[index];
    objects.push(
      `${pageId} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${pageId + 1} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >> endobj\n`,
    );
    objects.push(`${pageId + 1} 0 obj << /Length ${stream.length} >> stream\n${stream}\nendstream endobj\n`);
  });
  objects.push(`${fontId} 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n`);
  let body = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(body.length);
    body += object;
  }
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n`;
  body += "0000000000 65535 f \n";
  for (let index = 1; index < offsets.length; index += 1) {
    body += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(body);
}

export function downloadInvoicePdf(invoice: CorporateInvoice, terms?: InvoiceTerms) {
  const bytes = invoicePdfBytes(invoiceLetter(invoice, terms));
  savePdf(invoice.id, bytes);
}

export function downloadDocumentPdf(model: InvoiceDocumentModel, terms?: InvoiceTerms) {
  const bytes = invoicePdfBytes(documentLetter(model, terms));
  savePdf(model.id, bytes);
}

function savePdf(id: string, bytes: Uint8Array) {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${id}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
