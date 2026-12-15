import { useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { trpc } from "@/providers/trpc";
import { Warehouse, Store as StoreIcon, Plus, Pencil, Check, X } from "lucide-react";

const inputCls = "h-10 px-3 bg-[#0D0D0D] border border-white/[0.10] rounded-lg text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-[#C8956C]/50 [color-scheme:dark]";

/** Warehouse and shops. New shops appear everywhere (stock columns, transfers, sales). */
export default function Locations() {
  const { t } = useLanguage();
  const utils = trpc.useUtils();
  const { data: stores } = trpc.store.list.useQuery();
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [kind, setKind] = useState<"SHOP" | "WAREHOUSE">("SHOP");
  const [edit, setEdit] = useState<{ id: number; name: string; city: string } | null>(null);

  const done = () => utils.store.invalidate();
  const create = trpc.store.create.useMutation({ onSuccess: () => { done(); setName(""); setCity(""); } });
  const update = trpc.store.update.useMutation({ onSuccess: () => { done(); setEdit(null); } });
  const err = create.error || update.error;

  return (
    <div className="max-w-3xl space-y-5">
      <div className="bg-[#141414] border border-white/[0.06] rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-semibold text-white font-sans">{t("New location")}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] gap-2">
          <input className={inputCls} placeholder={t("Name")} value={name} onChange={(e) => setName(e.target.value)} />
          <input className={inputCls} placeholder={t("City")} value={city} onChange={(e) => setCity(e.target.value)} />
          <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value as "SHOP" | "WAREHOUSE")}>
            <option value="SHOP">{t("Shop")}</option>
            <option value="WAREHOUSE">{t("Warehouse")}</option>
          </select>
          <button disabled={!name.trim() || !city.trim() || create.isPending}
            onClick={() => create.mutate({ name: name.trim(), city: city.trim(), kind })}
            className="h-10 px-4 bg-[#C8956C] hover:bg-[#B8855C] text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40">
            <Plus className="w-4 h-4" />{t("Add")}
          </button>
        </div>
        {err && <p className="text-sm text-red-400">{err.message}</p>}
      </div>

      <div className="space-y-2">
        {stores?.map((s) => (
          <div key={s.id} className={`bg-[#141414] border border-white/[0.06] rounded-xl px-4 py-3 flex items-center gap-3 ${s.isActive ? "" : "opacity-50"}`}>
            <div className="w-10 h-10 rounded-lg bg-[#C8956C]/10 text-[#C8956C] flex items-center justify-center shrink-0">
              {s.kind === "WAREHOUSE" ? <Warehouse className="w-5 h-5" /> : <StoreIcon className="w-5 h-5" />}
            </div>
            {edit?.id === s.id ? (
              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input className={inputCls} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
                <input className={inputCls} value={edit.city} onChange={(e) => setEdit({ ...edit, city: e.target.value })} />
              </div>
            ) : (
              <div className="flex-1 min-w-0">
                <div className="text-white">{s.name}</div>
                <div className="text-xs text-white/40">{s.city} · {s.kind === "WAREHOUSE" ? t("Warehouse") : t("Shop")}{s.isActive ? "" : ` · ${t("Inactive")}`}</div>
              </div>
            )}
            {edit?.id === s.id ? (
              <>
                <button onClick={() => update.mutate({ id: s.id, name: edit.name.trim(), city: edit.city.trim() })} disabled={!edit.name.trim() || !edit.city.trim()}
                  className="p-2 text-emerald-400 disabled:opacity-30"><Check className="w-4 h-4" /></button>
                <button onClick={() => setEdit(null)} className="p-2 text-white/40"><X className="w-4 h-4" /></button>
              </>
            ) : (
              <>
                <button onClick={() => setEdit({ id: s.id, name: s.name, city: s.city })} className="p-2 text-white/40 hover:text-[#C8956C]" title={t("Edit")}><Pencil className="w-4 h-4" /></button>
                <button onClick={() => update.mutate({ id: s.id, isActive: !s.isActive })} className="text-xs px-2.5 py-1.5 rounded-lg border border-white/[0.10] text-white/60">
                  {s.isActive ? t("Deactivate") : t("Activate")}
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
