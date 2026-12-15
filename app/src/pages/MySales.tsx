import { useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { trpc } from "@/providers/trpc";
import { formatDateTime, formatFCFA, dateInputToEnd, dateInputToStart, LIVE_REFRESH_MS } from "@/lib/format";
import { ClipboardList, ShoppingCart, Wallet, X } from "lucide-react";
import SaleLines from "@/components/SaleLines";
import Pager from "@/components/Pager";

export default function MySales() {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const [day, setDay] = useState("");
  const { data, isLoading } = trpc.sales.mySales.useQuery(
    { page, limit: 20, startDate: dateInputToStart(day), endDate: dateInputToEnd(day) },
    { refetchInterval: LIVE_REFRESH_MS },
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl p-4 border bg-[#C8956C]/8 border-[#C8956C]/15">
          <Wallet className="w-5 h-5 text-[#C8956C] mb-2" strokeWidth={1.5} />
          <div className="text-lg sm:text-2xl font-semibold text-white tabular-nums">{data ? formatFCFA(data.todayRevenue) : "—"}</div>
          <div className="text-[11px] uppercase tracking-[0.06em] text-white/40">{t("My revenue today")}</div>
        </div>
        <div className="rounded-xl p-4 border bg-[#141414] border-white/[0.06]">
          <ShoppingCart className="w-5 h-5 text-[#C8956C] mb-2" strokeWidth={1.5} />
          <div className="text-lg sm:text-2xl font-semibold text-white tabular-nums">{data ? data.todayCount : "—"}</div>
          <div className="text-[11px] uppercase tracking-[0.06em] text-white/40">{t("My sales today")}</div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <label className="text-sm text-white/50">{t("Date")}</label>
        <input type="date" value={day} onChange={(e) => { setDay(e.target.value); setPage(1); }}
          className="h-10 px-3 bg-[#141414] border border-white/[0.08] rounded-lg text-sm text-white [color-scheme:dark]" />
        {day && (
          <button onClick={() => setDay("")} className="h-10 px-3 text-white/50 hover:text-white flex items-center gap-1 text-sm">
            <X className="w-4 h-4" /> {t("All")}
          </button>
        )}
      </div>

      <div className="space-y-2">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 bg-[#141414] rounded-xl animate-pulse" />)
        ) : data?.items.length === 0 ? (
          <div className="flex flex-col items-center py-16 text-white/30">
            <ClipboardList className="w-12 h-12 mb-3" strokeWidth={1} />
            <p>{t("No sales recorded")}</p>
          </div>
        ) : (
          data?.items.map((sale) => (
            <div key={sale.id} className="bg-[#141414] border border-white/[0.06] rounded-xl p-4">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="text-xs text-white/40">#{sale.id} · {formatDateTime(sale.createdAt)} · {sale.storeName}</div>
                <div className="text-base font-semibold text-[#C8956C] tabular-nums whitespace-nowrap">{formatFCFA(sale.totalAmount)}</div>
              </div>
              <SaleLines lines={sale.lines} />
            </div>
          ))
        )}
      </div>

      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}
    </div>
  );
}
