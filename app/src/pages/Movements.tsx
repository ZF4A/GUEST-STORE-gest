import { useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { useStores } from "@/hooks/useStores";
import { trpc } from "@/providers/trpc";
import { formatDateTime, dateInputToStart, dateInputToEnd } from "@/lib/format";
import Pager from "@/components/Pager";

const KINDS: Record<string, { label: string; cls: string }> = {
  RECEIPT: { label: "Arrival", cls: "bg-emerald-500/15 text-emerald-400" },
  TRANSFER_OUT: { label: "Transfer out", cls: "bg-amber-500/15 text-amber-400" },
  TRANSFER_IN: { label: "Transfer in", cls: "bg-sky-500/15 text-sky-400" },
  TRANSFER_CANCEL: { label: "Transfer cancelled", cls: "bg-white/[0.06] text-white/50" },
  ADJUSTMENT: { label: "Correction", cls: "bg-violet-500/15 text-violet-400" },
  SALE: { label: "Sale", cls: "bg-[#C8956C]/15 text-[#C8956C]" },
};

const selCls = "h-10 px-3 bg-[#141414] border border-white/[0.08] rounded-lg text-sm text-white [color-scheme:dark]";

/** Full stock ledger: every unit that entered, moved or left. */
export default function Movements() {
  const { t } = useLanguage();
  const stores = useStores();
  const [storeId, setStoreId] = useState<number | undefined>();
  const [kind, setKind] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [page, setPage] = useState(1);

  const { data, isLoading } = trpc.inventory.movements.useQuery({
    page, limit: 50, storeId, kind: kind || undefined,
    startDate: start ? dateInputToStart(start) : undefined,
    endDate: end ? dateInputToEnd(end) : undefined,
  }, { placeholderData: (p) => p });

  const reset = () => setPage(1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <select className={selCls} value={storeId ?? ""} onChange={(e) => { setStoreId(e.target.value ? Number(e.target.value) : undefined); reset(); }}>
          <option value="">{t("All locations")}</option>
          {stores.all.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select className={selCls} value={kind} onChange={(e) => { setKind(e.target.value); reset(); }}>
          <option value="">{t("All movements")}</option>
          {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{t(v.label)}</option>)}
        </select>
        <input type="date" className={selCls} value={start} onChange={(e) => { setStart(e.target.value); reset(); }} />
        <input type="date" className={selCls} value={end} onChange={(e) => { setEnd(e.target.value); reset(); }} />
      </div>

      {data && <p className="text-xs text-white/40">{data.total} {t("movements")}</p>}

      <div className="bg-[#141414] border border-white/[0.06] rounded-xl overflow-x-auto">
        <table className="w-full text-sm min-w-[720px]">
          <thead>
            <tr className="text-[11px] uppercase tracking-wider text-white/35 border-b border-white/[0.06]">
              <th className="text-left px-4 py-3 font-medium">{t("Date")}</th>
              <th className="text-left px-3 py-3 font-medium">{t("Type")}</th>
              <th className="text-left px-3 py-3 font-medium">{t("Article")}</th>
              <th className="text-left px-3 py-3 font-medium">{t("Location")}</th>
              <th className="text-right px-3 py-3 font-medium">{t("Change")}</th>
              <th className="text-right px-3 py-3 font-medium">{t("Balance")}</th>
              <th className="text-left px-3 py-3 font-medium">{t("By")}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => <tr key={i}><td colSpan={7} className="px-4 py-2"><div className="h-7 bg-white/[0.03] rounded animate-pulse" /></td></tr>)
            ) : data?.items.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-16 text-center text-white/30">{t("No movements")}</td></tr>
            ) : data?.items.map((m) => {
              const k = KINDS[m.kind] ?? { label: m.kind, cls: "bg-white/[0.06] text-white/60" };
              return (
                <tr key={m.id} className="border-b border-white/[0.04] last:border-0">
                  <td className="px-4 py-2 text-xs text-white/50 whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                  <td className="px-3 py-2"><span className={`text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap ${k.cls}`}>{t(k.label)}</span></td>
                  <td className="px-3 py-2">
                    <div className="text-white/90 truncate max-w-[240px]">{m.productName}{m.variantLabel ? ` — ${m.variantLabel}` : ""}</div>
                    <div className="text-[10px] font-mono-id text-white/30">{m.sku}{m.note ? ` · ${m.note}` : ""}</div>
                  </td>
                  <td className="px-3 py-2 text-white/70 whitespace-nowrap">{m.storeName}</td>
                  <td className={`px-3 py-2 text-right font-semibold tabular-nums ${m.delta > 0 ? "text-emerald-400" : "text-red-400"}`}>{m.delta > 0 ? "+" : ""}{m.delta}</td>
                  <td className="px-3 py-2 text-right text-white tabular-nums">{m.balanceAfter}</td>
                  <td className="px-3 py-2 text-xs text-white/50 whitespace-nowrap">{m.actorName ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}
    </div>
  );
}
