import { useState } from "react";
import { trpc } from "@/providers/trpc";
import { useLanguage } from "@/hooks/useLanguage";
import { formatFCFA } from "@/lib/format";
import { qtyAt, variantName, type Product, type Variant } from "@/lib/catalog";
import { Search, Plus, Trash2, Package } from "lucide-react";

export type PickLine = {
  variantId: number;
  productName: string;
  reference: string;
  sku: string;
  label: string | null;
  quantity: number;
  max: number | null;       // available at the source, when limited
  unitCost: number | null;  // stored ×100
};

/**
 * Search articles (name, reference, SKU, barcode — a USB barcode scanner works
 * like a keyboard) and build a list of variant + quantity lines.
 */
export default function ArticlePicker({
  lines, onChange, storeId, limitToStock = false, withCost = false,
}: {
  lines: PickLine[];
  onChange: (lines: PickLine[]) => void;
  storeId?: number;          // location whose stock is shown
  limitToStock?: boolean;    // a transfer cannot send more than is there
  withCost?: boolean;        // arrivals record the purchase cost
}) {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");
  const { data, isFetching } = trpc.product.list.useQuery(
    { page: 1, limit: 8, search, sort: "name", inStockAt: limitToStock ? storeId : undefined },
    { enabled: search.trim().length >= 1, placeholderData: (p) => p },
  );

  const add = (p: Product, v: Variant) => {
    const available = storeId ? qtyAt(v, storeId) : null;
    const max = limitToStock ? available : null;
    const existing = lines.find((l) => l.variantId === v.id);
    if (existing) {
      if (max !== null && existing.quantity >= max) return;
      onChange(lines.map((l) => (l.variantId === v.id ? { ...l, quantity: l.quantity + 1 } : l)));
    } else {
      if (max !== null && max <= 0) return;
      onChange([...lines, {
        variantId: v.id, productName: p.name, reference: p.reference, sku: v.sku, label: v.label,
        quantity: 1, max, unitCost: withCost ? (p.costPrice ?? null) : null,
      }]);
    }
  };

  // Barcode scanners send the code then Enter: add the exact match directly.
  const onEnter = () => {
    const code = search.trim().toUpperCase();
    for (const p of data?.items ?? []) {
      const v = p.variants.find((x) => x.sku.toUpperCase() === code || (x.barcode ?? "").toUpperCase() === code);
      if (v) { add(p, v); setSearch(""); return; }
    }
  };

  const setLine = (id: number, patch: Partial<PickLine>) =>
    onChange(lines.map((l) => (l.variantId === id ? { ...l, ...patch } : l)));

  const totalUnits = lines.reduce((s, l) => s + l.quantity, 0);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter(); } }}
          placeholder={t("Search name, reference, SKU or barcode")}
          className="w-full h-11 pl-10 pr-4 bg-[#0A0A0A] border border-white/[0.12] rounded-lg text-sm text-white placeholder:text-white/25 focus:outline-none focus:border-[#C8956C]/50"
        />
      </div>

      {search.trim() && (
        <div className="border border-white/[0.08] rounded-xl divide-y divide-white/[0.06] max-h-72 overflow-y-auto">
          {isFetching && !data && <div className="p-3 text-sm text-white/40">{t("Loading")}</div>}
          {data?.items.length === 0 && <div className="p-3 text-sm text-white/40">{t("No products found")}</div>}
          {data?.items.map((p) => (
            <div key={p.id} className="p-3">
              <div className="flex items-center gap-2 mb-2">
                {p.imageUrl ? <img src={p.imageUrl} alt="" className="w-8 h-8 rounded object-cover" /> : <Package className="w-8 h-8 p-1.5 text-white/20" />}
                <div className="min-w-0">
                  <div className="text-sm text-white truncate">{p.name}</div>
                  <div className="text-[11px] text-white/40 font-mono-id">{p.reference} · {formatFCFA(p.price)}</div>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {p.variants.filter((v) => v.isActive).map((v) => {
                  const avail = storeId ? qtyAt(v, storeId) : null;
                  const disabled = limitToStock && (avail ?? 0) <= 0;
                  return (
                    <button key={v.id} type="button" disabled={disabled} onClick={() => add(p, v)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border border-white/[0.10] bg-[#0D0D0D] text-white/80 hover:border-[#C8956C]/50 disabled:opacity-30">
                      {v.colorHex && <span className="w-3 h-3 rounded-full ring-1 ring-white/20" style={{ backgroundColor: v.colorHex }} />}
                      {variantName(v, t("Standard"))}
                      {avail !== null && <span className="text-white/40">({avail})</span>}
                      <Plus className="w-3 h-3 text-[#C8956C]" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {lines.length > 0 && (
        <div className="border border-white/[0.08] rounded-xl overflow-x-auto">
          <table className="w-full min-w-[480px] text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-white/35 border-b border-white/[0.06]">
                <th className="text-left px-3 py-2 font-medium">{t("Article")}</th>
                <th className="text-center px-3 py-2 font-medium">{t("Quantity")}</th>
                {withCost && <th className="text-center px-3 py-2 font-medium">{t("Unit cost")} (FCFA)</th>}
                <th />
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.variantId} className="border-b border-white/[0.04] last:border-0">
                  <td className="px-3 py-2">
                    <div className="text-white">{l.productName} {l.label && <span className="text-white/50">— {l.label}</span>}</div>
                    <div className="text-[11px] text-white/35 font-mono-id">{l.sku}{l.max !== null && ` · max ${l.max}`}</div>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <input type="number" inputMode="numeric" min={1} max={l.max ?? undefined} value={l.quantity}
                      onChange={(e) => {
                        let q = parseInt(e.target.value, 10) || 1;
                        if (l.max !== null) q = Math.min(q, l.max);
                        setLine(l.variantId, { quantity: Math.max(1, q) });
                      }}
                      className="w-20 h-9 text-center bg-[#0A0A0A] border border-white/[0.10] rounded-lg text-white" />
                  </td>
                  {withCost && (
                    <td className="px-3 py-2 text-center">
                      <input type="number" inputMode="numeric" min={0} value={l.unitCost !== null ? l.unitCost / 100 : ""}
                        onChange={(e) => setLine(l.variantId, { unitCost: e.target.value === "" ? null : Math.round(parseFloat(e.target.value) * 100) })}
                        className="w-28 h-9 text-center bg-[#0A0A0A] border border-white/[0.10] rounded-lg text-white" />
                    </td>
                  )}
                  <td className="px-2 py-2 text-right">
                    <button type="button" onClick={() => onChange(lines.filter((x) => x.variantId !== l.variantId))} className="p-1.5 text-white/30 hover:text-red-400">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-3 py-2 text-xs text-white/50 border-t border-white/[0.06]">
            {lines.length} {t("lines")} · {totalUnits} {t("units")}
          </div>
        </div>
      )}
    </div>
  );
}
