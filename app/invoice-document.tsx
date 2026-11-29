"use client";

import { useState } from "react";
import { GENERIC_TERMS_KEY, saveInvoiceTerms, termsFor, useInvoiceTemplates } from "@/lib/invoice-template-store";
import { DEFAULT_INVOICE_TERMS, invoiceTotal, lineAmount, type InvoiceDocumentModel, type InvoiceTerms } from "@/lib/invoice-view";

function gbp(value: number): string {
  return `£${(Number.isFinite(value) ? value : 0).toFixed(2)}`;
}

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  if (!year || !month || !day) return iso;
  return `${day}/${month}/${year}`;
}

export function InvoiceDocument({
  model,
  logo,
  anchorId = "live-invoice",
  onDownload,
  onClose,
}: {
  model: InvoiceDocumentModel;
  logo?: string;
  anchorId?: string;
  onDownload: (terms: InvoiceTerms) => void;
  onClose?: () => void;
}) {
  const saved = useInvoiceTemplates();
  const terms = termsFor(model.companyName, saved);
  const total = invoiceTotal(model.lines, model.statedTotal);
  const amountDue = typeof model.amountDue === "number" && Number.isFinite(model.amountDue) ? model.amountDue : total;

  function printInvoice() {
    const sheet = document.querySelector(".invoice-sheet");
    if (!sheet) return;
    const holder = document.createElement("div");
    holder.id = "invoice-print-holder";
    holder.appendChild(sheet.cloneNode(true));
    document.body.appendChild(holder);
    document.body.dataset.print = "invoice";
    const clear = () => {
      holder.remove();
      delete document.body.dataset.print;
      window.removeEventListener("afterprint", clear);
    };
    window.addEventListener("afterprint", clear);
    window.print();
  }

  return (
    <div id={anchorId} className="invoice-print-root">
      <article className="invoice-sheet mx-auto max-w-3xl bg-white p-6 text-[#2c241c] shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="Scone Tea Party Ltd" className="h-20 w-auto max-w-[180px] object-contain" />
          ) : (
            <p className="text-lg font-semibold text-[#7d3044]">Scone Tea Party Ltd</p>
          )}
          <div className="text-right text-sm leading-6">
            <h2 className="text-3xl font-semibold tracking-wide">INVOICE</h2>
            <p className="mt-2 font-semibold">Scone Tea Party Ltd</p>
            <p>https://www.sconeteaparty.co.uk/</p>
            <p>Silverdale (ST5)</p>
            <p>Collections at Knutton</p>
          </div>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Bill to</p>
            {model.billLines.map((line, index) => (
              <p key={`bill-${index}`} className="text-sm leading-6">{line}</p>
            ))}
            <p className="mt-4 text-xs font-semibold tracking-wide text-[#5c5146] uppercase">Delivery or collection</p>
            {(model.deliveryLines && model.deliveryLines.length > 0 ? model.deliveryLines : ["No saved address on this record."]).map((line, index) => (
              <p key={`delivery-${index}`} className="text-sm leading-6">{line}</p>
            ))}
          </div>
          <dl className="text-sm leading-6 sm:text-right">
            <div>
              <dt className="inline font-semibold">Invoice number </dt>
              <dd className="inline">{model.id}</dd>
            </div>
            <div>
              <dt className="inline font-semibold">Invoice date </dt>
              <dd className="inline">{formatDate(model.issueDate)}</dd>
            </div>
            <div>
              <dt className="inline font-semibold">Payment due </dt>
              <dd className="inline">{formatDate(model.dueDate)}</dd>
            </div>
            {model.paymentStatus ? (
              <div>
                <dt className="inline font-semibold">Payment </dt>
                <dd className="inline">{model.paymentStatus}</dd>
              </div>
            ) : null}
          </dl>
        </div>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-[#7d3044] text-white">
                <th className="px-3 py-2 font-semibold">Services</th>
                <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Quantity</th>
                <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Price</th>
                <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">Amount</th>
              </tr>
            </thead>
            <tbody>
              {model.lines.map((line, index) => (
                <tr key={`${line.description}-${index}`} className="border-b border-[#eadfce]">
                  <td className="px-3 py-2">
                    <p>{line.description}</p>
                    {line.quantity != null || line.price != null ? (
                      <p className="mt-1 text-xs text-[#5c5146]">
                        {line.quantity == null ? "" : `Quantity ${line.quantity}`}
                        {line.quantity != null && line.price != null ? ", " : ""}
                        {line.price == null ? "" : `price ${gbp(line.price)}`}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{line.quantity == null ? "" : line.quantity}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{line.price == null ? "" : gbp(line.price)}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{line.price == null ? "" : gbp(lineAmount(line))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex justify-end">
          <dl className="w-full max-w-xs text-sm">
            <div className="flex justify-between border-t border-[#2c241c] py-2 font-semibold">
              <dt>Total</dt>
              <dd>{gbp(total)}</dd>
            </div>
            <div className="flex justify-between py-2 font-semibold">
              <dt>Amount due</dt>
              <dd>{gbp(amountDue)}</dd>
            </div>
          </dl>
        </div>
        <div className="mt-8 space-y-3 border-t border-[#eadfce] pt-4 text-sm leading-6">
          <p><span className="font-semibold">Payment terms. </span>{terms.paymentTerms}</p>
          <p><span className="font-semibold">Bank details. </span>{terms.bankDetails || "Bank details have not been added for this client."}</p>
          <p><span className="font-semibold">Notes. </span>{terms.footerNotes}</p>
        </div>
      </article>
      <div className="no-print mx-auto mt-3 flex max-w-3xl flex-wrap gap-2">
        <button type="button" className="rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white" onClick={printInvoice}>
          Print invoice
        </button>
        <button type="button" className="rounded-md border border-[#c4a574] bg-white px-4 py-2 text-sm font-semibold" onClick={() => onDownload(terms)}>
          Download PDF
        </button>
        {onClose ? (
          <button type="button" className="rounded-md border border-[#c4a574] bg-white px-4 py-2 text-sm font-semibold" onClick={onClose}>
            Close
          </button>
        ) : null}
      </div>
    </div>
  );
}

function TemplateFields({ target }: { target: string }) {
  const saved = useInvoiceTemplates();
  const current = target === GENERIC_TERMS_KEY ? (saved[GENERIC_TERMS_KEY] ?? DEFAULT_INVOICE_TERMS) : termsFor(target, saved);
  const [footerNotes, setFooterNotes] = useState(current.footerNotes);
  const [bankDetails, setBankDetails] = useState(current.bankDetails);
  const [paymentTerms, setPaymentTerms] = useState(current.paymentTerms);
  const [note, setNote] = useState("");

  function save() {
    saveInvoiceTerms(target, { footerNotes, bankDetails, paymentTerms });
    setNote(target === GENERIC_TERMS_KEY ? "Saved as the generic template. A client without their own terms uses this." : `Saved for ${target}. Invoices for this client use these terms.`);
  }

  return (
    <>
      <label className="mt-3 block text-sm">
        Payment terms
        <textarea className="mt-1 min-h-20 w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2" value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} />
      </label>
      <label className="mt-3 block text-sm">
        Bank details
        <textarea className="mt-1 min-h-20 w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2" value={bankDetails} placeholder="Account name, sort code, and account number" onChange={(event) => setBankDetails(event.target.value)} />
      </label>
      <label className="mt-3 block text-sm">
        Footer notes
        <textarea className="mt-1 min-h-20 w-full rounded-md border border-[#e4d5c3] bg-white px-3 py-2" value={footerNotes} onChange={(event) => setFooterNotes(event.target.value)} />
      </label>
      <button type="button" className="mt-3 rounded-md bg-[#7d3044] px-4 py-2 text-sm font-semibold text-white" onClick={save}>
        Save invoice template
      </button>
      {note ? <p className="mt-2 text-sm text-[#1f6b45]">{note}</p> : null}
    </>
  );
}

export function InvoiceTemplateButton({ companies }: { companies: string[] }) {
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(GENERIC_TERMS_KEY);
  return (
    <div>
      <button type="button" className="rounded-md border border-[#c4a574] bg-white px-4 py-2 text-sm font-semibold text-[#2c241c]" onClick={() => setOpen((current) => !current)} aria-expanded={open}>
        Invoice template
      </button>
      {open ? (
        <div className="mt-3 rounded-lg border border-[#e4d5c3] bg-[#fffaf3] p-4">
          <label className="block text-sm">
            Save these terms as
            <select className="mt-1 w-full max-w-md rounded-md border border-[#e4d5c3] bg-white px-3 py-2" value={target} onChange={(event) => setTarget(event.target.value)}>
              <option value={GENERIC_TERMS_KEY}>Generic template</option>
              {companies.map((company) => (
                <option key={company} value={company}>{company}</option>
              ))}
            </select>
          </label>
          <p className="mt-2 text-sm leading-6 text-[#5c5146]">
            {target === GENERIC_TERMS_KEY
              ? "Generic terms are used when a client does not have their own. Choose a client to keep a copy just for them."
              : `These fields show the terms stored for ${target}.`}
          </p>
          <TemplateFields key={target} target={target} />
        </div>
      ) : null}
    </div>
  );
}
