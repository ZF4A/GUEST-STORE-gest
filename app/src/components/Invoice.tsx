import { useLanguage } from "@/hooks/useLanguage";
import { formatFCFA, formatDateTime } from "@/lib/format";
import { invoiceNo, PAYMENT_LABEL } from "@/lib/catalog";
import { X, Printer, Receipt } from "lucide-react";

export type InvoiceData = {
  id: number;
  createdAt: string;
  storeName: string | null;
  employeeName: string | null;
  paymentMethod?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  totalAmount: number;
  lines: { productName: string | null; colorName: string | null; quantity: number; unitPrice: number }[];
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** Print a small receipt (58/80 mm thermal printers or A4). */
export function printInvoice(inv: InvoiceData, t: (k: string) => string) {
  const rows = inv.lines.map((l) => `
    <tr><td>${l.quantity} × ${esc(l.productName ?? "—")}${l.colorName ? `<br><small>${esc(l.colorName)}</small>` : ""}</td>
    <td class="r">${formatFCFA(l.unitPrice * l.quantity)}</td></tr>`).join("");
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${invoiceNo(inv.id)}</title>
<style>
  body{font-family:system-ui,Arial,sans-serif;width:72mm;margin:0 auto;padding:8px;color:#000;font-size:12px}
  h1{font-size:16px;text-align:center;margin:4px 0 0} .c{text-align:center} .r{text-align:right;white-space:nowrap}
  table{width:100%;border-collapse:collapse;margin:8px 0} td{padding:3px 0;vertical-align:top;border-bottom:1px dashed #bbb}
  .tot{font-size:15px;font-weight:700;border-top:2px solid #000;padding-top:6px;display:flex;justify-content:space-between}
  small{color:#555}
</style></head><body>
<h1>GUEST STORE</h1><div class="c">${esc(inv.storeName ?? "")}</div>
<div class="c" style="margin:6px 0"><b>${t("Invoice")} ${invoiceNo(inv.id)}</b><br>${formatDateTime(inv.createdAt)}</div>
<div>${t("Seller")}: ${esc(inv.employeeName ?? "—")}</div>
${inv.customerName ? `<div>${t("Customer")}: ${esc(inv.customerName)}${inv.customerPhone ? ` · ${esc(inv.customerPhone)}` : ""}</div>` : ""}
<table>${rows}</table>
<div class="tot"><span>${t("Total")}</span><span>${formatFCFA(inv.totalAmount)}</span></div>
<div>${t("Payment")}: ${t(PAYMENT_LABEL[inv.paymentMethod ?? "CASH"] ?? "Cash")}</div>
<p class="c" style="margin-top:14px">${t("Thank you for your purchase!")}</p>
<script>window.onload=function(){window.print();setTimeout(function(){window.close()},300)}</script>
</body></html>`;
  const w = window.open("", "_blank", "width=420,height=640");
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

/** The facture of one sale, on screen. */
export default function Invoice({ inv, onClose }: { inv: InvoiceData; onClose: () => void }) {
  const { t } = useLanguage();
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 p-3" onClick={onClose}>
      <div className="w-full max-w-sm bg-[#1A1A1A] border border-white/[0.10] rounded-2xl p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="flex items-center gap-2 text-[#C8956C]"><Receipt className="w-4 h-4" /><span className="font-mono-id text-sm">{invoiceNo(inv.id)}</span></div>
            <p className="text-xs text-white/50 mt-1">{formatDateTime(inv.createdAt)}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60"><X className="w-4 h-4" /></button>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs mb-4">
          <div className="bg-white/[0.04] rounded-lg p-2"><div className="text-white/40">{t("Store")}</div><div className="text-white">{inv.storeName}</div></div>
          <div className="bg-white/[0.04] rounded-lg p-2"><div className="text-white/40">{t("Seller")}</div><div className="text-white truncate">{inv.employeeName}</div></div>
          <div className="bg-white/[0.04] rounded-lg p-2"><div className="text-white/40">{t("Payment")}</div><div className="text-white">{t(PAYMENT_LABEL[inv.paymentMethod ?? "CASH"] ?? "Cash")}</div></div>
          {inv.customerName && <div className="bg-white/[0.04] rounded-lg p-2"><div className="text-white/40">{t("Customer")}</div><div className="text-white truncate">{inv.customerName}</div></div>}
        </div>
        <div className="space-y-2 max-h-[40vh] overflow-y-auto mb-4">
          {inv.lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-3 text-sm">
              <span className="text-white/80 min-w-0">{l.quantity}× {l.productName}{l.colorName && <span className="text-white/40"> ({l.colorName})</span>}
                <span className="block text-[11px] text-white/30">{formatFCFA(l.unitPrice)} / u</span></span>
              <span className="text-white tabular-nums whitespace-nowrap">{formatFCFA(l.unitPrice * l.quantity)}</span>
            </div>
          ))}
        </div>
        <div className="flex justify-between items-center border-t border-white/[0.08] pt-3 mb-4">
          <span className="text-sm text-white/60">{t("Total")}</span>
          <span className="text-xl font-semibold text-[#C8956C] tabular-nums">{formatFCFA(inv.totalAmount)}</span>
        </div>
        <button onClick={() => printInvoice(inv, t)} className="w-full h-11 border border-white/[0.12] text-white/80 rounded-lg text-sm flex items-center justify-center gap-2 hover:bg-white/[0.04]">
          <Printer className="w-4 h-4" />{t("Print")}
        </button>
      </div>
    </div>
  );
}
