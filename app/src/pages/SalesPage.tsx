import { useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { trpc } from "@/providers/trpc";
import { useStores } from "@/hooks/useStores";
import { formatDateTime, formatFCFA, dateInputToEnd, dateInputToStart, todayInputValue, LIVE_REFRESH_MS } from "@/lib/format";
import { Receipt, Wallet } from "lucide-react";
import SaleLines from "@/components/SaleLines";
import Pager from "@/components/Pager";
import Invoice, { type InvoiceData } from "@/components/Invoice";
import { invoiceNo, PAYMENT_LABEL } from "@/lib/catalog";

const selectCls = "h-10 px-3 bg-[#141414] border border-white/[0.08] rounded-lg text-sm text-white focus:outline-none [color-scheme:dark]";

export default function SalesPage() {
  const { t } = useLanguage();
  const stores = useStores();
  const [page, setPage] = useState(1);
  const [invoice, setInvoice] = useState<InvoiceData | null>(null);
  const [storeId, setStoreId] = useState<number | undefined>();
  const [employeeId, setEmployeeId] = useState<number | undefined>();
  const [from, setFrom] = useState(todayInputValue());
  const [to, setTo] = useState(todayInputValue());

  const { data: employees } = trpc.employee.list.useQuery({ includeInactive: true });
  const { data, isLoading } = trpc.sales.list.useQuery(
    { page, limit: 25, storeId, employeeId, startDate: dateInputToStart(from), endDate: dateInputToEnd(to) },
    { refetchInterval: LIVE_REFRESH_MS },
  );

  const reset = (fn: () => void) => { fn(); setPage(1); };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap gap-2 items-end">
        <div>
          <label className="block text-[11px] text-white/40 mb-1">{t("From")}</label>
          <input type="date" value={from} onChange={(e) => reset(() => setFrom(e.target.value))} className={selectCls} />
        </div>
        <div>
          <label className="block text-[11px] text-white/40 mb-1">{t("To")}</label>
          <input type="date" value={to} onChange={(e) => reset(() => setTo(e.target.value))} className={selectCls} />
        </div>
        <div>
          <label className="block text-[11px] text-white/40 mb-1">{t("Store")}</label>
          <select value={storeId ?? ""} onChange={(e) => reset(() => setStoreId(e.target.value ? Number(e.target.value) : undefined))} className={selectCls}>
            <option value="">{t("All Stores")}</option>
            {stores.shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-white/40 mb-1">{t("Employee")}</label>
          <select value={employeeId ?? ""} onChange={(e) => reset(() => setEmployeeId(e.target.value ? Number(e.target.value) : undefined))} className={selectCls}>
            <option value="">{t("All")}</option>
            {employees?.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </div>
        <button onClick={() => reset(() => { setFrom(""); setTo(""); setStoreId(undefined); setEmployeeId(undefined); })}
          className="h-10 px-3 text-sm text-white/50 hover:text-white">
          {t("All time")}
        </button>
      </div>

      {/* Period summary */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl p-4 border bg-[#C8956C]/8 border-[#C8956C]/15">
          <Wallet className="w-5 h-5 text-[#C8956C] mb-2" strokeWidth={1.5} />
          <div className="text-lg sm:text-2xl font-semibold text-white tabular-nums">{data ? formatFCFA(data.periodRevenue) : "—"}</div>
          <div className="text-[11px] uppercase tracking-[0.06em] text-white/40">{t("Revenue for period")}</div>
        </div>
        <div className="rounded-xl p-4 border bg-[#141414] border-white/[0.06]">
          <Receipt className="w-5 h-5 text-[#C8956C] mb-2" strokeWidth={1.5} />
          <div className="text-lg sm:text-2xl font-semibold text-white tabular-nums">{data ? data.total : "—"}</div>
          <div className="text-[11px] uppercase tracking-[0.06em] text-white/40">{t("Sales")}</div>
        </div>
      </div>

      {/* List */}
      <div className="space-y-2">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 bg-[#141414] rounded-xl animate-pulse" />)
        ) : data?.items.length === 0 ? (
          <div className="flex flex-col items-center py-16 text-white/30">
            <Receipt className="w-12 h-12 mb-3" strokeWidth={1} />
            <p>{t("No sales recorded")}</p>
          </div>
        ) : (
          data?.items.map((sale) => (
            <button key={sale.id} onClick={() => setInvoice(sale)} className="w-full text-left bg-[#141414] border border-white/[0.06] hover:border-[#C8956C]/30 rounded-xl p-4">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 mb-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-sm text-white">{sale.employeeName}</span>
                  <span className="text-[10px] text-white/30 font-mono-id bg-white/[0.06] px-1.5 py-0.5 rounded">{sale.employeeCode}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-white/[0.06] text-white/60">{sale.storeName}</span>
                  <span className="text-xs text-white/40">{invoiceNo(sale.id)} · {formatDateTime(sale.createdAt)} · {t(PAYMENT_LABEL[sale.paymentMethod] ?? "Cash")}</span>
                </div>
                <div className="text-base font-semibold text-[#C8956C] tabular-nums whitespace-nowrap">{formatFCFA(sale.totalAmount)}</div>
              </div>
              <SaleLines lines={sale.lines} />
            </button>
          ))
        )}
      </div>

      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}
      {invoice && <Invoice inv={invoice} onClose={() => setInvoice(null)} />}
    </div>
  );
}
