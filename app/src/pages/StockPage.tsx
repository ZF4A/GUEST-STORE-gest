import { useState, Fragment } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { useAuth } from "@/hooks/useAuth";
import { useStores } from "@/hooks/useStores";
import { trpc } from "@/providers/trpc";
import { formatFCFA, LIVE_REFRESH_MS } from "@/lib/format";
import { stockBadge, variantName, type Product, type Variant } from "@/lib/catalog";
import Pager from "@/components/Pager";
import { Search, Warehouse, AlertTriangle, ChevronDown, ChevronUp, SlidersHorizontal, X } from "lucide-react";

function AdjustModal({ product, variant, onClose }: { product: Product; variant: Variant; onClose: () => void }) {
  const { t } = useLanguage();
  const stores = useStores();
  const utils = trpc.useUtils();
  const [storeId, setStoreId] = useState<number>(stores.warehouse?.id ?? stores.all[0]?.id ?? 0);
  const current = variant.stock[storeId] ?? 0;
  const [qty, setQty] = useState(String(current));
  const [reason, setReason] = useState("");
  const adjust = trpc.inventory.adjust.useMutation({
    onSuccess: () => { utils.inventory.invalidate(); utils.product.invalidate(); utils.dashboard.invalidate(); onClose(); },
  });
  const n = parseInt(qty, 10);
  const valid = !isNaN(n) && n >= 0 && reason.trim().length >= 3 && !!storeId;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full sm:max-w-md bg-[#141414] border border-white/[0.08] rounded-t-2xl sm:rounded-2xl p-5 space-y-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white font-sans">{t("Stock correction")}</h2>
            <p className="text-xs text-white/50 mt-0.5">{product.reference} · {product.name} · {variantName(variant, t("Standard"))}</p>
            <p className="text-[11px] font-mono-id text-white/30">{variant.sku}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60"><X className="w-4 h-4" /></button>
        </div>
        <div>
          <label className="block text-xs text-white/60 mb-1.5">{t("Location")}</label>
          <select value={storeId} onChange={(e) => { const id = Number(e.target.value); setStoreId(id); setQty(String(variant.stock[id] ?? 0)); }}
            className="w-full h-10 px-3 bg-[#0D0D0D] border border-white/[0.10] rounded-lg text-sm text-white [color-scheme:dark]">
            {stores.all.map((s) => <option key={s.id} value={s.id}>{s.name} ({variant.stock[s.id] ?? 0})</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-white/60 mb-1.5">{t("Counted quantity")} ({t("Current")}: {current})</label>
          <input type="number" min={0} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)}
            className="w-full h-10 px-3 bg-[#0D0D0D] border border-white/[0.10] rounded-lg text-sm text-white" />
          {!isNaN(n) && n !== current && (
            <p className={`text-xs mt-1 ${n > current ? "text-emerald-400" : "text-red-400"}`}>{n > current ? "+" : ""}{n - current}</p>
          )}
        </div>
        <div>
          <label className="block text-xs text-white/60 mb-1.5">{t("Reason")} *</label>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("Reason placeholder")}
            className="w-full h-10 px-3 bg-[#0D0D0D] border border-white/[0.10] rounded-lg text-sm text-white placeholder:text-white/20" />
        </div>
        {adjust.error && <p className="text-sm text-red-400">{adjust.error.message}</p>}
        <button disabled={!valid || adjust.isPending} onClick={() => adjust.mutate({ variantId: variant.id, storeId, quantity: n, reason: reason.trim() })}
          className="w-full h-11 bg-[#C8956C] hover:bg-[#B8855C] text-white rounded-lg text-sm font-semibold disabled:opacity-40">
          {adjust.isPending ? t("Loading") : t("Save")}
        </button>
      </div>
    </div>
  );
}

export default function StockPage() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const stores = useStores();
  const isAdmin = user?.role === "ADMIN";
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<number | undefined>();
  const [lowStock, setLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [adjusting, setAdjusting] = useState<{ p: Product; v: Variant } | null>(null);

  const { data: categories } = trpc.category.list.useQuery();
  const { data, isLoading } = trpc.inventory.list.useQuery(
    { page, limit: 30, search: search || undefined, categoryId, lowStock },
    { refetchInterval: LIVE_REFRESH_MS, placeholderData: (p) => p },
  );

  const toggle = (id: number) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // Employees see their shop first, then the warehouse.
  const cols = isAdmin ? stores.all : [
    ...stores.all.filter((s) => s.id === user?.storeId),
    ...stores.all.filter((s) => s.id !== user?.storeId),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
          <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder={t("Search name, reference, SKU or barcode")}
            className="w-full h-10 pl-10 pr-4 bg-[#141414] border border-white/[0.08] rounded-lg text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-[#C8956C]/30" />
        </div>
        <select value={categoryId ?? ""} onChange={(e) => { setCategoryId(e.target.value ? Number(e.target.value) : undefined); setPage(1); }}
          className="h-10 px-3 bg-[#141414] border border-white/[0.08] rounded-lg text-sm text-white [color-scheme:dark]">
          <option value="">{t("All categories")}</option>
          {categories?.map((c) => <option key={c.id} value={c.id}>{t(c.name)}</option>)}
        </select>
        <button onClick={() => { setLowStock(!lowStock); setPage(1); }}
          className={`h-10 px-4 rounded-lg text-sm flex items-center justify-center gap-2 border ${lowStock ? "bg-amber-500/15 border-amber-500/30 text-amber-400" : "bg-[#141414] border-white/[0.08] text-white/60"}`}>
          <AlertTriangle className="w-4 h-4" />{t("Low Stock")}
        </button>
      </div>

      {data && <p className="text-xs text-white/40">{data.total} {t("articles")}</p>}

      <div className="bg-[#141414] border border-white/[0.06] rounded-xl overflow-x-auto">
        <table className="w-full text-sm min-w-[560px]">
          <thead>
            <tr className="text-[11px] uppercase tracking-wider text-white/35 border-b border-white/[0.06]">
              <th className="text-left px-4 py-3 font-medium">{t("Article")}</th>
              <th className="text-right px-3 py-3 font-medium">{t("Price")}</th>
              {cols.map((s) => (
                <th key={s.id} className="text-center px-2 py-3 font-medium whitespace-nowrap">
                  {s.kind === "WAREHOUSE" && <Warehouse className="w-3 h-3 inline mr-1 -mt-0.5" />}{s.name}
                </th>
              ))}
              <th className="text-center px-3 py-3 font-medium">{t("Total")}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i}><td colSpan={cols.length + 3} className="px-4 py-3"><div className="h-8 bg-white/[0.03] rounded animate-pulse" /></td></tr>
              ))
            ) : data?.items.length === 0 ? (
              <tr><td colSpan={cols.length + 3} className="px-4 py-16 text-center text-white/30">{t("No products found")}</td></tr>
            ) : data?.items.map((p) => {
              const multi = p.variants.length > 1;
              const expanded = open.has(p.id);
              return (
                <Fragment key={p.id}>
                  <tr onClick={() => (multi ? toggle(p.id) : isAdmin && setAdjusting({ p, v: p.variants[0] }))}
                    className={`border-b border-white/[0.04] ${multi || isAdmin ? "cursor-pointer hover:bg-white/[0.02]" : ""}`}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-[#0D0D0D] overflow-hidden shrink-0">
                          {p.imageUrl && <img src={p.imageUrl} alt="" loading="lazy" className="w-full h-full object-cover" />}
                        </div>
                        <div className="min-w-0">
                          <div className="text-white truncate max-w-[220px]">{p.name}</div>
                          <div className="text-[11px] text-white/40">
                            <span className="font-mono-id text-[#C8956C]">{p.reference}</span>
                            {multi ? ` · ${p.variants.length} ${t("variants")}` : p.variants[0]?.label ? ` · ${p.variants[0].label}` : ""}
                          </div>
                        </div>
                        {multi && (expanded ? <ChevronUp className="w-4 h-4 text-white/40 shrink-0" /> : <ChevronDown className="w-4 h-4 text-white/40 shrink-0" />)}
                        {!multi && isAdmin && <SlidersHorizontal className="w-3.5 h-3.5 text-white/25 shrink-0" />}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right text-white/80 whitespace-nowrap">{formatFCFA(p.price)}</td>
                    {cols.map((s) => (
                      <td key={s.id} className="px-2 py-2.5 text-center">
                        <span className={`inline-block min-w-[36px] text-xs px-2 py-1 rounded border ${stockBadge(p.stock[s.id] ?? 0)}`}>{p.stock[s.id] ?? 0}</span>
                      </td>
                    ))}
                    <td className="px-3 py-2.5 text-center text-white font-semibold">{p.total}</td>
                  </tr>
                  {multi && expanded && p.variants.map((v) => (
                    <tr key={v.id} onClick={() => isAdmin && setAdjusting({ p, v })}
                      className={`border-b border-white/[0.03] bg-white/[0.015] ${isAdmin ? "cursor-pointer hover:bg-white/[0.03]" : ""}`}>
                      <td className="pl-16 pr-4 py-2">
                        <div className="flex items-center gap-2 text-white/80">
                          {v.colorHex && <span className="w-3 h-3 rounded-full ring-1 ring-white/20" style={{ backgroundColor: v.colorHex }} />}
                          {variantName(v, t("Standard"))}
                          {isAdmin && <SlidersHorizontal className="w-3 h-3 text-white/25" />}
                        </div>
                        <div className="text-[10px] font-mono-id text-white/30">{v.sku}</div>
                      </td>
                      <td className="px-3 py-2 text-right text-white/60 text-xs whitespace-nowrap">{formatFCFA(v.price)}</td>
                      {cols.map((s) => (
                        <td key={s.id} className="px-2 py-2 text-center">
                          <span className={`inline-block min-w-[32px] text-[11px] px-1.5 py-0.5 rounded border ${stockBadge(v.stock[s.id] ?? 0)}`}>{v.stock[s.id] ?? 0}</span>
                        </td>
                      ))}
                      <td className="px-3 py-2 text-center text-white/70">{v.total}</td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {isAdmin && <p className="text-[11px] text-white/30">{t("Click a line to correct its stock after a physical count.")}</p>}
      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}

      {adjusting && <AdjustModal product={adjusting.p} variant={adjusting.v} onClose={() => setAdjusting(null)} />}
    </div>
  );
}
