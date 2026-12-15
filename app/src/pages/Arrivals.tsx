import { useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { useStores } from "@/hooks/useStores";
import { trpc } from "@/providers/trpc";
import { formatDateTime, formatFCFA } from "@/lib/format";
import ArticlePicker, { type PickLine } from "@/components/ArticlePicker";
import Pager from "@/components/Pager";
import { PackagePlus, ChevronDown, ChevronUp, CheckCircle2 } from "lucide-react";

const inputCls = "w-full h-10 px-3 bg-[#0D0D0D] border border-white/[0.10] rounded-lg text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-[#C8956C]/50 [color-scheme:dark]";

/** Supplier deliveries: every unit enters the system here (normally at the warehouse). */
export default function Arrivals() {
  const { t } = useLanguage();
  const stores = useStores();
  const utils = trpc.useUtils();
  const [storeId, setStoreId] = useState<number | "">("");
  const [supplier, setSupplier] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<PickLine[]>([]);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const target = storeId === "" ? stores.warehouse?.id ?? stores.all[0]?.id : storeId;
  const { data } = trpc.logistics.receipts.useQuery({ page, limit: 20 }, { placeholderData: (p) => p });
  const create = trpc.logistics.createReceipt.useMutation({
    onSuccess: (r) => {
      setDone(`${r.code} · ${r.units} ${t("units")}`);
      setLines([]); setSupplier(""); setNote("");
      utils.logistics.invalidate(); utils.inventory.invalidate(); utils.product.invalidate(); utils.dashboard.invalidate();
    },
  });

  const units = lines.reduce((s, l) => s + l.quantity, 0);
  const value = lines.reduce((s, l) => s + l.quantity * (l.unitCost ?? 0), 0);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-5">
      <section className="bg-[#141414] border border-white/[0.06] rounded-xl p-4 sm:p-5 space-y-4 h-fit">
        <h2 className="flex items-center gap-2 text-base font-semibold text-white font-sans"><PackagePlus className="w-5 h-5 text-[#C8956C]" />{t("New arrival")}</h2>
        <p className="text-xs text-white/40">{t("Arrival help")}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-white/60 mb-1.5">{t("Receive at")}</label>
            <select className={inputCls} value={target ?? ""} onChange={(e) => { setStoreId(Number(e.target.value)); setLines([]); }}>
              {stores.all.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-white/60 mb-1.5">{t("Supplier")}</label>
            <input className={inputCls} value={supplier} onChange={(e) => setSupplier(e.target.value)} />
          </div>
        </div>

        <ArticlePicker lines={lines} onChange={(l) => { setLines(l); setDone(null); }} storeId={target} withCost />

        <div>
          <label className="block text-xs text-white/60 mb-1.5">{t("Note")}</label>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Invoice number, remarks…")} />
        </div>

        {create.error && <div className="text-sm text-red-400 bg-red-400/10 border border-red-400/20 px-3 py-2 rounded-lg">{create.error.message}</div>}
        {done && <div className="text-sm text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 px-3 py-2 rounded-lg flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{t("Arrival recorded")}: {done}</div>}

        <button disabled={!lines.length || !target || create.isPending}
          onClick={() => target && create.mutate({
            storeId: target, supplier: supplier.trim() || undefined, note: note.trim() || undefined,
            items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, unitCost: l.unitCost })),
          })}
          className="w-full h-11 bg-[#C8956C] hover:bg-[#B8855C] text-white rounded-lg text-sm font-semibold disabled:opacity-40">
          {create.isPending ? t("Loading") : `${t("Record arrival")} · ${units} ${t("units")}${value ? ` · ${formatFCFA(value)}` : ""}`}
        </button>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-white font-sans">{t("Arrival history")}</h2>
        {data?.items.length === 0 && <p className="text-sm text-white/30 py-8 text-center">{t("No arrivals yet")}</p>}
        {data?.items.map((r) => {
          const u = r.lines.reduce((s, l) => s + l.quantity, 0);
          const isOpen = open === r.id;
          return (
            <div key={r.id} className="bg-[#141414] border border-white/[0.06] rounded-xl">
              <button onClick={() => setOpen(isOpen ? null : r.id)} className="w-full text-left px-4 py-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-id text-sm text-[#C8956C]">{r.code}</span>
                    <span className="text-xs text-white/50">→ {r.storeName}</span>
                  </div>
                  <div className="text-[11px] text-white/40 truncate">{formatDateTime(r.createdAt)}{r.supplier ? ` · ${r.supplier}` : ""}{r.createdBy ? ` · ${r.createdBy}` : ""}</div>
                </div>
                <span className="text-sm text-white font-semibold whitespace-nowrap">{u} {t("units")}</span>
                {isOpen ? <ChevronUp className="w-4 h-4 text-white/40" /> : <ChevronDown className="w-4 h-4 text-white/40" />}
              </button>
              {isOpen && (
                <div className="border-t border-white/[0.06] px-4 py-2 space-y-1">
                  {r.note && <p className="text-xs text-white/50 py-1">{r.note}</p>}
                  {r.lines.map((l, i) => (
                    <div key={i} className="flex items-center justify-between text-xs py-1">
                      <span className="text-white/80 min-w-0 truncate">{l.productName}{l.label ? ` — ${l.label}` : ""} <span className="font-mono-id text-white/30">{l.sku}</span></span>
                      <span className="text-white/60 whitespace-nowrap ml-3">×{l.quantity}{l.unitCost != null ? ` · ${formatFCFA(l.unitCost)}` : ""}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {data && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}
      </section>
    </div>
  );
}
