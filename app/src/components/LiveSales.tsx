import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { trpc } from "@/providers/trpc";
import { useLanguage } from "@/hooks/useLanguage";
import { formatFCFA, formatTime } from "@/lib/format";
import { PAYMENT_LABEL } from "@/lib/catalog";
import Invoice, { type InvoiceData } from "@/components/Invoice";
import { Bell, X, Volume2, VolumeX, CalendarCheck, ShoppingBag } from "lucide-react";

const POLL_MS = 5000;
const SEEN_KEY = "gs_seen_sale";
const SOUND_KEY = "gs_sale_sound";
const SHOP_COLORS = ["#C8956C", "#14B8A6", "#8B5CF6", "#F59E0B", "#EC4899"];

type LiveSale = {
  id: number; createdAt: string; storeId: number; storeName: string; employeeName: string;
  totalAmount: number; paymentMethod: string;
  lines: { productName: string | null; colorName: string | null; quantity: number; unitPrice: number }[];
};

/** Counts up smoothly from the previous value to the new one. */
function useCountUp(target: number, ms = 900) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    if (a === target) return;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(a + (target - a) * eased));
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = target; };
  }, [target, ms]);
  return shown;
}

function compact(stored: number) {
  const v = Math.round(stored / 100);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(v >= 10_000_000 ? 0 : 1)}M`;
  if (v >= 10_000) return `${Math.round(v / 1000)}k`;
  return v.toLocaleString("fr-FR");
}

function ShopCounter({ name, revenue, count, color, pulse }: { name: string; revenue: number; count: number; color: string; pulse: boolean }) {
  const shown = useCountUp(revenue);
  return (
    <div className={`flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg border transition-all duration-500 ${pulse ? "bg-emerald-500/15 border-emerald-400/50 scale-105" : "bg-white/[0.03] border-white/[0.08]"}`}
      title={`${name}: ${formatFCFA(revenue)} · ${count}`}>
      <span className="w-1.5 h-6 rounded-full" style={{ backgroundColor: color }} />
      <div className="leading-tight">
        <div className="text-[9px] uppercase tracking-wider text-white/45 truncate max-w-[70px]">{name}</div>
        <div className="text-sm font-semibold text-white tabular-nums">
          <span className="sm:hidden">{compact(shown)}</span>
          <span className="hidden sm:inline">{formatFCFA(shown)}</span>
        </div>
      </div>
    </div>
  );
}

function beep() {
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx();
    [880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.connect(g); g.connect(ctx.destination);
      const t0 = ctx.currentTime + i * 0.12;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
      o.start(t0); o.stop(t0 + 0.3);
    });
    setTimeout(() => ctx.close(), 800);
  } catch { /* no audio available */ }
}

/**
 * Admin header: today's takings per shop (kept separate), counting up live,
 * and a bell with every sale of the day (who, where, what, how much, when).
 */
export default function LiveSales() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { data } = trpc.report.live.useQuery({ limit: 50 }, {
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
  });

  const [open, setOpen] = useState(false);
  const [toasts, setToasts] = useState<LiveSale[]>([]);
  const [pulse, setPulse] = useState<Record<number, boolean>>({});
  const [invoice, setInvoice] = useState<InvoiceData | null>(null);
  const [sound, setSound] = useState(() => localStorage.getItem(SOUND_KEY) !== "off");
  const [seen, setSeen] = useState(() => Number(localStorage.getItem(SEEN_KEY) ?? 0));
  const lastId = useRef<number | null>(null);
  const day = useRef<string | null>(null);

  // Detect new sales between two polls.
  useEffect(() => {
    if (!data) return;
    if (lastId.current === null || day.current !== data.date) {
      lastId.current = data.lastId;
      day.current = data.date;
      return;
    }
    const fresh = data.sales.filter((s) => s.id > (lastId.current ?? 0)).reverse();
    lastId.current = Math.max(lastId.current, data.lastId);
    if (!fresh.length) return;

    setToasts((cur) => [...fresh, ...cur].slice(0, 4));
    const p: Record<number, boolean> = {};
    fresh.forEach((s) => { p[s.storeId] = true; });
    setPulse(p);
    setTimeout(() => setPulse({}), 1600);
    fresh.forEach((s) => setTimeout(() => setToasts((cur) => cur.filter((x) => x.id !== s.id)), 9000));
    if (sound) beep();
    if (document.hidden && "Notification" in window && Notification.permission === "granted") {
      for (const s of fresh) {
        // Android browsers refuse this call from a page: never let it break the screen.
        try {
          new Notification(`${s.storeName} · ${formatFCFA(s.totalAmount)}`, {
          body: `${s.employeeName} — ${s.lines.map((l) => `${l.quantity}× ${l.productName}`).join(", ")}`,
          icon: "/icon-192.png", tag: `sale-${s.id}`,
        });
        } catch { break; }
      }
    }
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const unread = data ? data.sales.filter((s) => s.id > seen).length : 0;

  const openPanel = () => {
    setOpen(true);
    if (data?.lastId) { setSeen(data.lastId); localStorage.setItem(SEEN_KEY, String(data.lastId)); }
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission();
  };
  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    localStorage.setItem(SOUND_KEY, next ? "on" : "off");
    if (next) beep();
  };
  const show = (s: LiveSale) => setInvoice({ ...s, storeName: s.storeName, employeeName: s.employeeName });

  const totalShown = useCountUp(data?.total ?? 0);

  return (
    <>
      <div className="flex items-center gap-1.5 min-w-0">
        {data?.shops.map((s, i) => (
          <ShopCounter key={s.storeId} name={s.name} revenue={s.revenue} count={s.count} color={SHOP_COLORS[i % SHOP_COLORS.length]} pulse={!!pulse[s.storeId]} />
        ))}
        <button onClick={openPanel} className="relative w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.10] flex items-center justify-center text-white/70 shrink-0" aria-label={t("Today's sales")}>
          <Bell className="w-4 h-4" />
          {unread > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center animate-pulse">{unread > 99 ? "99+" : unread}</span>
          )}
        </button>
      </div>

      {/* New-sale toasts */}
      <div className="fixed top-16 right-3 z-[55] w-[min(360px,calc(100vw-1.5rem))] space-y-2 pointer-events-none">
        {toasts.map((s) => (
          <button key={s.id} onClick={() => { show(s); setToasts((c) => c.filter((x) => x.id !== s.id)); }}
            className="pointer-events-auto w-full text-left bg-[#1A1A1A] border border-emerald-500/40 shadow-2xl shadow-black/60 rounded-xl p-3 animate-in slide-in-from-right fade-in duration-300">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-sm font-semibold text-white">{t("New sale")} · {s.storeName}</span>
              <span className="ml-auto text-sm font-bold text-emerald-400 tabular-nums">+{formatFCFA(s.totalAmount)}</span>
            </div>
            <div className="text-xs text-white/60 mt-1">{s.employeeName} · {formatTime(s.createdAt)} · {t(PAYMENT_LABEL[s.paymentMethod] ?? "Cash")}</div>
            <div className="text-xs text-white/45 truncate">{s.lines.map((l) => `${l.quantity}× ${l.productName}${l.colorName ? ` (${l.colorName})` : ""}`).join(", ")}</div>
          </button>
        ))}
      </div>

      {/* Today's sales panel */}
      {open && (
        <div className="fixed inset-0 z-50" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-black/50" />
          <div className="absolute right-0 top-0 bottom-0 w-full sm:w-[420px] bg-[#111] border-l border-white/[0.08] flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center gap-2">
              <h2 className="text-base font-semibold text-white font-sans flex-1">{t("Today's sales")}</h2>
              <button onClick={toggleSound} className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60" title={t("Sound")}>
                {sound ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button onClick={() => setOpen(false)} className="w-8 h-8 rounded-full bg-white/[0.06] flex items-center justify-center text-white/60"><X className="w-4 h-4" /></button>
            </div>

            <div className="p-4 space-y-2 border-b border-white/[0.08]">
              {data?.shops.map((s, i) => (
                <div key={s.storeId} className="flex items-center gap-3 bg-white/[0.03] rounded-xl px-3 py-2.5">
                  <span className="w-2 h-8 rounded-full" style={{ backgroundColor: SHOP_COLORS[i % SHOP_COLORS.length] }} />
                  <div className="flex-1">
                    <div className="text-sm text-white">{s.name}</div>
                    <div className="text-[11px] text-white/40">{s.count} {t("sales")}</div>
                  </div>
                  <div className="text-base font-semibold text-white tabular-nums">{formatFCFA(s.revenue)}</div>
                </div>
              ))}
              <div className="flex items-center justify-between px-3 pt-1 text-xs text-white/50">
                <span>{t("All shops")}</span>
                <span className="text-white/80 font-semibold tabular-nums">{formatFCFA(totalShown)}</span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {data?.sales.length === 0 && <p className="text-sm text-white/30 text-center py-12">{t("No sales yet today")}</p>}
              {data?.sales.map((s) => {
                const idx = data.shops.findIndex((x) => x.storeId === s.storeId);
                return (
                  <button key={s.id} onClick={() => show(s)} className="w-full text-left px-4 py-3 border-b border-white/[0.05] hover:bg-white/[0.03] flex gap-3">
                    <span className="w-1 rounded-full shrink-0" style={{ backgroundColor: SHOP_COLORS[Math.max(0, idx) % SHOP_COLORS.length] }} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono-id text-white/40">{formatTime(s.createdAt)}</span>
                        <span className="text-sm text-white truncate">{s.employeeName}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-white/60">{s.storeName}</span>
                      </div>
                      <div className="text-xs text-white/50 truncate mt-0.5">{s.lines.map((l) => `${l.quantity}× ${l.productName}${l.colorName ? ` (${l.colorName})` : ""}`).join(", ")}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-semibold text-[#C8956C] tabular-nums">{formatFCFA(s.totalAmount)}</div>
                      <div className="text-[10px] text-white/35">{t(PAYMENT_LABEL[s.paymentMethod] ?? "Cash")}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-3 border-t border-white/[0.08] grid grid-cols-2 gap-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button onClick={() => { setOpen(false); navigate("/sales"); }} className="h-10 rounded-lg border border-white/[0.12] text-sm text-white/70">{t("All sales")}</button>
              <button onClick={() => { setOpen(false); navigate("/daily-report"); }} className="h-10 rounded-lg bg-[#C8956C] text-white text-sm font-medium flex items-center justify-center gap-1.5">
                <CalendarCheck className="w-4 h-4" />{t("Daily report")}
              </button>
            </div>
          </div>
        </div>
      )}

      {invoice && <Invoice inv={invoice} onClose={() => setInvoice(null)} />}
    </>
  );
}
