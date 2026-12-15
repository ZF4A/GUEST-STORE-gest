import { useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { useAuth } from "@/hooks/useAuth";
import { useStores } from "@/hooks/useStores";
import { trpc } from "@/providers/trpc";
import { formatDateTime, LIVE_REFRESH_MS } from "@/lib/format";
import ArticlePicker, { type PickLine } from "@/components/ArticlePicker";
import Pager from "@/components/Pager";
import { Truck, ArrowRight, CheckCircle2, XCircle, ChevronDown, ChevronUp } from "lucide-react";

const inputCls = "w-full h-10 px-3 bg-[#0D0D0D] border border-white/[0.10] rounded-lg text-sm text-white placeholder:text-white/20 focus:outline-none focus:border-[#C8956C]/50 [color-scheme:dark]";

const STATUS_STYLE: Record<string, string> = {
  IN_TRANSIT: "bg-amber-500/15 text-amber-400 border-amber-500/20",
  RECEIVED: "bg-emerald-500/15 text-emerald-400 border-emerald-500/20",
  CANCELLED: "bg-white/[0.06] text-white/40 border-white/[0.08]",
};
const STATUS_LABEL: Record<string, string> = { IN_TRANSIT: "In transit", RECEIVED: "Received", CANCELLED: "Cancelled" };

function NewTransfer() {
  const { t } = useLanguage();
  const stores = useStores();
  const utils = trpc.useUtils();
  const [from, setFrom] = useState<number | "">("");
  const [to, setTo] = useState<number | "">("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<PickLine[]>([]);
  const [done, setDone] = useState<string | null>(null);

  const fromId = from === "" ? stores.warehouse?.id ?? stores.all[0]?.id : from;
  const toId = to === "" ? stores.all.find((s) => s.id !== fromId && s.kind === "SHOP")?.id : to;

  const create = trpc.logistics.createTransfer.useMutation({
    onSuccess: (r) => {
      setDone(`${r.code} · ${r.units} ${t("units")}`);
      setLines([]); setNote("");
      utils.logistics.invalidate(); utils.inventory.invalidate(); utils.product.invalidate(); utils.dashboard.invalidate();
    },
  });
  const units = lines.reduce((s, l) => s + l.quantity, 0);
  const valid = !!fromId && !!toId && fromId !== toId && lines.length > 0 && lines.every((l) => l.max == null || l.quantity <= l.max);

  return (
    <section className="bg-[#141414] border border-white/[0.06] rounded-xl p-4 sm:p-5 space-y-4 h-fit">
      <h2 className="flex items-center gap-2 text-base font-semibold text-white font-sans"><Truck className="w-5 h-5 text-[#C8956C]" />{t("New transfer")}</h2>
      <p className="text-xs text-white/40">{t("Transfer help")}</p>
      <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
        <div>
          <label className="block text-xs text-white/60 mb-1.5">{t("From")}</label>
          <select className={inputCls} value={fromId ?? ""} onChange={(e) => { setFrom(Number(e.target.value)); setLines([]); }}>
            {stores.all.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <ArrowRight className="w-4 h-4 text-white/40 mb-3" />
        <div>
          <label className="block text-xs text-white/60 mb-1.5">{t("To")}</label>
          <select className={inputCls} value={toId ?? ""} onChange={(e) => setTo(Number(e.target.value))}>
            {stores.all.filter((s) => s.id !== fromId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
      </div>

      <ArticlePicker lines={lines} onChange={(l) => { setLines(l); setDone(null); }} storeId={fromId} limitToStock />

      <div>
        <label className="block text-xs text-white/60 mb-1.5">{t("Note")}</label>
        <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Driver, vehicle, remarks…")} />
      </div>

      {create.error && <div className="text-sm text-red-400 bg-red-400/10 border border-red-400/20 px-3 py-2 rounded-lg">{create.error.message}</div>}
      {done && <div className="text-sm text-emerald-400 bg-emerald-400/10 border border-emerald-400/20 px-3 py-2 rounded-lg flex items-center gap-2"><CheckCircle2 className="w-4 h-4" />{t("Transfer sent")}: {done}</div>}

      <button disabled={!valid || create.isPending}
        onClick={() => fromId && toId && create.mutate({
          fromStoreId: fromId, toStoreId: toId, note: note.trim() || undefined,
          items: lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
        })}
        className="w-full h-11 bg-[#C8956C] hover:bg-[#B8855C] text-white rounded-lg text-sm font-semibold disabled:opacity-40">
        {create.isPending ? t("Loading") : `${t("Send transfer")} · ${units} ${t("units")}`}
      </button>
    </section>
  );
}

export default function Transfers() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const utils = trpc.useUtils();
  const [status, setStatus] = useState<"" | "IN_TRANSIT" | "RECEIVED" | "CANCELLED">(isAdmin ? "" : "IN_TRANSIT");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);

  const { data } = trpc.logistics.transfers.useQuery(
    { page, limit: 20, status: status || undefined },
    { refetchInterval: LIVE_REFRESH_MS, placeholderData: (p) => p },
  );
  const after = () => { utils.logistics.invalidate(); utils.inventory.invalidate(); utils.product.invalidate(); utils.dashboard.invalidate(); };
  const receive = trpc.logistics.receiveTransfer.useMutation({ onSuccess: after });
  const cancel = trpc.logistics.cancelTransfer.useMutation({ onSuccess: after });
  const err = receive.error || cancel.error;

  const list = (
    <section className="space-y-3">
      <div className="flex gap-1.5 overflow-x-auto">
        {(["", "IN_TRANSIT", "RECEIVED", "CANCELLED"] as const).map((s) => (
          <button key={s} onClick={() => { setStatus(s); setPage(1); }}
            className={`h-8 px-3 rounded-full text-xs whitespace-nowrap border ${status === s ? "bg-[#C8956C] border-[#C8956C] text-white" : "border-white/[0.10] text-white/60"}`}>
            {s ? t(STATUS_LABEL[s]) : t("All")}
          </button>
        ))}
      </div>
      {err && <div className="text-sm text-red-400 bg-red-400/10 border border-red-400/20 px-3 py-2 rounded-lg">{err.message}</div>}
      {data?.items.length === 0 && <p className="text-sm text-white/30 py-10 text-center">{t("No transfers")}</p>}
      {data?.items.map((tr) => {
        const units = tr.lines.reduce((s, l) => s + l.quantity, 0);
        const isOpen = open === tr.id || (!isAdmin && tr.canReceive);
        const incoming = !isAdmin && tr.toStoreId === user?.storeId;
        return (
          <div key={tr.id} className={`bg-[#141414] border rounded-xl ${tr.canReceive ? "border-amber-500/30" : "border-white/[0.06]"}`}>
            <button onClick={() => setOpen(open === tr.id ? null : tr.id)} className="w-full text-left px-4 py-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono-id text-sm text-[#C8956C]">{tr.code}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border ${STATUS_STYLE[tr.status]}`}>{t(STATUS_LABEL[tr.status])}</span>
                  {!isAdmin && <span className="text-[10px] text-white/40">{incoming ? t("Incoming") : t("Outgoing")}</span>}
                </div>
                <div className="text-xs text-white/70 mt-0.5">{tr.fromName} → {tr.toName}</div>
                <div className="text-[11px] text-white/40">
                  {formatDateTime(tr.createdAt)}{tr.createdBy ? ` · ${tr.createdBy}` : ""}
                  {tr.receivedAt ? ` · ${t("Received")} ${formatDateTime(tr.receivedAt)}${tr.receivedBy ? ` (${tr.receivedBy})` : ""}` : ""}
                </div>
              </div>
              <span className="text-sm text-white font-semibold whitespace-nowrap">{units} {t("units")}</span>
              {isOpen ? <ChevronUp className="w-4 h-4 text-white/40" /> : <ChevronDown className="w-4 h-4 text-white/40" />}
            </button>
            {isOpen && (
              <div className="border-t border-white/[0.06] px-4 py-3 space-y-2">
                {tr.note && <p className="text-xs text-white/50">{tr.note}</p>}
                <div className="space-y-1">
                  {tr.lines.map((l, i) => (
                    <div key={i} className="flex items-center justify-between text-xs">
                      <span className="text-white/80 min-w-0 truncate">{l.productName}{l.label ? ` — ${l.label}` : ""} <span className="font-mono-id text-white/30">{l.sku}</span></span>
                      <span className="text-white font-semibold ml-3">×{l.quantity}</span>
                    </div>
                  ))}
                </div>
                {(tr.canReceive || tr.canCancel) && (
                  <div className="flex gap-2 pt-1">
                    {tr.canReceive && (
                      <button disabled={receive.isPending}
                        onClick={() => { if (confirm(t("Confirm reception", { code: tr.code }))) receive.mutate({ id: tr.id }); }}
                        className="flex-1 h-10 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40">
                        <CheckCircle2 className="w-4 h-4" />{t("Confirm received")}
                      </button>
                    )}
                    {tr.canCancel && (
                      <button disabled={cancel.isPending}
                        onClick={() => { if (confirm(t("Cancel transfer confirm", { code: tr.code }))) cancel.mutate({ id: tr.id }); }}
                        className="h-10 px-3 border border-red-500/30 text-red-400 rounded-lg text-sm flex items-center gap-1.5 disabled:opacity-40">
                        <XCircle className="w-4 h-4" />{t("Cancel")}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      {data && <Pager page={data.page} totalPages={data.totalPages} onChange={setPage} />}
    </section>
  );

  if (!isAdmin) return <div className="max-w-2xl mx-auto">{list}</div>;
  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-5">
      <NewTransfer />
      {list}
    </div>
  );
}
