import { useState } from "react";
import { useLanguage } from "@/hooks/useLanguage";
import { trpc } from "@/providers/trpc";
import { formatFCFA, formatTime, todayInputValue, LIVE_REFRESH_MS } from "@/lib/format";
import { PAYMENT_LABEL, invoiceNo } from "@/lib/catalog";
import Invoice, { type InvoiceData } from "@/components/Invoice";
import {
  ChevronLeft, ChevronRight, Printer, Store, Users, Package, Truck, Warehouse, Wallet, ChevronDown, ChevronUp,
} from "lucide-react";

const SHOP_COLORS = ["#C8956C", "#14B8A6", "#8B5CF6", "#F59E0B", "#EC4899"];

function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`bg-[#141414] border border-white/[0.06] rounded-xl p-4 sm:p-5 break-inside-avoid ${className}`}>{children}</div>;
}

/** End of day: every shop separately (never mixed), then goods outside the warehouse. */
export default function DailyReport() {
  const { t } = useLanguage();
  const today = todayInputValue();
  const [date, setDate] = useState(today);
  const [openSales, setOpenSales] = useState<Record<number, boolean>>({});
  const [invoice, setInvoice] = useState<InvoiceData | null>(null);

  const { data, isLoading } = trpc.report.daily.useQuery({ date }, {
    refetchInterval: date === today ? LIVE_REFRESH_MS : false,
    placeholderData: (p) => p,
  });

  const label = new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="space-y-5">
      {/* Date bar */}
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setDate(shiftDate(date, -1))} className="w-10 h-10 rounded-lg bg-[#141414] border border-white/[0.08] flex items-center justify-center text-white/60 print:hidden"><ChevronLeft className="w-4 h-4" /></button>
        <input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)}
          className="h-10 px-3 bg-[#141414] border border-white/[0.08] rounded-lg text-sm text-white [color-scheme:dark] print:hidden" />
        <button onClick={() => setDate(shiftDate(date, 1))} disabled={date >= today} className="w-10 h-10 rounded-lg bg-[#141414] border border-white/[0.08] flex items-center justify-center text-white/60 disabled:opacity-30 print:hidden"><ChevronRight className="w-4 h-4" /></button>
        <h2 className="text-base sm:text-lg text-white font-sans capitalize ml-1">{label}</h2>
        <button onClick={() => window.print()} className="ml-auto h-10 px-4 rounded-lg border border-white/[0.12] text-sm text-white/70 flex items-center gap-2 print:hidden">
          <Printer className="w-4 h-4" />{t("Print")}
        </button>
      </div>

      {isLoading && !data ? (
        <div className="grid md:grid-cols-2 gap-4">{[0, 1].map((i) => <div key={i} className="h-64 bg-[#141414] rounded-xl animate-pulse" />)}</div>
      ) : data && (
        <>
          {/* One block per shop */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {data.shops.map((s, i) => {
              const color = SHOP_COLORS[i % SHOP_COLORS.length];
              const expanded = !!openSales[s.storeId];
              return (
                <Card key={s.storeId} className="space-y-4">
                  <div className="flex items-center gap-3">
                    <span className="w-2 h-10 rounded-full" style={{ backgroundColor: color }} />
                    <div className="flex-1">
                      <div className="flex items-center gap-1.5 text-white"><Store className="w-4 h-4 text-white/40" /><span className="text-base font-semibold font-sans">{s.name}</span></div>
                      <div className="text-xs text-white/40">{s.count} {t("sales")} · {s.units} {t("units")}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-bold text-white tabular-nums">{formatFCFA(s.revenue)}</div>
                      <div className="text-[11px] text-white/40 uppercase tracking-wider">{t("Expected in cash box")}</div>
                    </div>
                  </div>

                  {/* Payment split */}
                  {Object.keys(s.byPayment).length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(s.byPayment).map(([pm, v]) => (
                        <div key={pm} className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-white/[0.04]">
                          <Wallet className="w-3.5 h-3.5 text-[#C8956C]" />
                          <span className="text-white/60">{t(PAYMENT_LABEL[pm] ?? pm)}</span>
                          <span className="text-white font-semibold tabular-nums">{formatFCFA(v)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Employees */}
                  <div>
                    <h4 className="text-xs uppercase tracking-wider text-white/40 mb-2 flex items-center gap-1.5"><Users className="w-3.5 h-3.5" />{t("Per employee")}</h4>
                    {s.employees.length === 0 ? <p className="text-sm text-white/30">{t("No sales")}</p> : (
                      <div className="space-y-1">
                        {s.employees.map((e) => (
                          <div key={e.employeeId} className="flex items-center justify-between text-sm">
                            <span className="text-white/80 truncate">{e.name} <span className="text-[10px] font-mono-id text-white/30">{e.code}</span></span>
                            <span className="text-white/50 text-xs whitespace-nowrap ml-2">{e.count} {t("sales")} · {e.units} u · <span className="text-white font-semibold">{formatFCFA(e.revenue)}</span></span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Articles sold */}
                  {s.articles.length > 0 && (
                    <div>
                      <h4 className="text-xs uppercase tracking-wider text-white/40 mb-2 flex items-center gap-1.5"><Package className="w-3.5 h-3.5" />{t("Articles sold")}</h4>
                      <div className="space-y-1 max-h-56 overflow-y-auto print:max-h-none">
                        {s.articles.map((a, j) => (
                          <div key={j} className="flex items-center justify-between text-sm">
                            <span className="text-white/80 truncate"><span className="text-white font-semibold">{a.quantity}×</span> {a.productName}{a.label && <span className="text-white/40"> ({a.label})</span>}</span>
                            <span className="text-white/50 text-xs tabular-nums ml-2 whitespace-nowrap">{formatFCFA(a.revenue)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Every sale in order */}
                  {s.sales.length > 0 && (
                    <div>
                      <button onClick={() => setOpenSales((o) => ({ ...o, [s.storeId]: !expanded }))} className="text-xs text-[#C8956C] flex items-center gap-1 print:hidden">
                        {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}{t("Every sale, in order")} ({s.sales.length})
                      </button>
                      <div className={`${expanded ? "" : "hidden print:block"} mt-2 border border-white/[0.06] rounded-lg divide-y divide-white/[0.05]`}>
                        {s.sales.map((x) => (
                          <button key={x.id} onClick={() => setInvoice({ ...x, storeName: s.name })} className="w-full text-left px-3 py-2 flex items-center gap-3 hover:bg-white/[0.03]">
                            <span className="text-xs font-mono-id text-white/40 w-11">{formatTime(x.createdAt)}</span>
                            <div className="flex-1 min-w-0">
                              <div className="text-xs text-white/80 truncate">{x.employeeName} · <span className="text-white/40">{invoiceNo(x.id)}</span></div>
                              <div className="text-[11px] text-white/40 truncate">{x.lines.map((l) => `${l.quantity}× ${l.productName}${l.colorName ? ` (${l.colorName})` : ""}`).join(", ")}</div>
                            </div>
                            <div className="text-right">
                              <div className="text-sm text-white tabular-nums">{formatFCFA(x.totalAmount)}</div>
                              <div className="text-[10px] text-white/35">{t(PAYMENT_LABEL[x.paymentMethod] ?? "Cash")}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>

          {/* Combined — the admin decides when to look at it */}
          <Card className="flex flex-wrap items-center gap-4">
            <div className="flex-1 min-w-[200px]">
              <div className="text-xs uppercase tracking-wider text-white/40">{t("All shops combined")}</div>
              <div className="text-sm text-white/60">{data.count} {t("sales")}</div>
            </div>
            <div className="text-2xl font-bold text-[#C8956C] tabular-nums">{formatFCFA(data.total)}</div>
          </Card>

          {/* Goods out of the warehouse */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card>
              <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2 font-sans"><Truck className="w-4 h-4 text-[#C8956C]" />{t("Goods sent this day")}</h3>
              {data.transfers.length === 0 ? <p className="text-sm text-white/30">{t("No transfers")}</p> : (
                <div className="space-y-1.5">
                  {data.transfers.map((tr) => (
                    <div key={tr.id} className="flex items-center justify-between text-sm gap-2">
                      <span className="text-white/80 min-w-0 truncate"><span className="font-mono-id text-[#C8956C] text-xs">{tr.code}</span> {tr.fromName} → {tr.toName}</span>
                      <span className="text-xs text-white/50 whitespace-nowrap">{tr.units} u · {formatFCFA(tr.value)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card>
              <h3 className="text-sm font-semibold text-white mb-1 flex items-center gap-2 font-sans"><Warehouse className="w-4 h-4 text-[#C8956C]" />{t("Goods value right now")}</h3>
              <p className="text-[11px] text-white/35 mb-3">{t("At selling price — what the goods should bring in.")}</p>
              <div className="space-y-1.5">
                {data.stockByLocation.map((l) => (
                  <div key={l.storeId} className="flex items-center justify-between text-sm">
                    <span className="text-white/80">{l.name}</span>
                    <span className="text-xs text-white/50 whitespace-nowrap">{l.units} u · <span className="text-white font-semibold">{formatFCFA(l.value)}</span></span>
                  </div>
                ))}
                <div className="flex items-center justify-between text-sm pt-1.5 border-t border-white/[0.06]">
                  <span className="text-amber-400">{t("In transit")}</span>
                  <span className="text-xs text-white/50">{data.inTransit.units} u · <span className="text-white font-semibold">{formatFCFA(data.inTransit.value)}</span></span>
                </div>
              </div>
            </Card>
          </div>
        </>
      )}

      {invoice && <Invoice inv={invoice} onClose={() => setInvoice(null)} />}
    </div>
  );
}
