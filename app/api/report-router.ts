import { z } from "zod";
import { createRouter, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { businessDateKey, businessDayStart, fetchAll, fetchIn, getStores } from "./lib/helpers";
import { loadSaleLines } from "./sales-router";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Local midnight (Cameroon, UTC+1) of "YYYY-MM-DD", as a UTC Date. */
function dayStart(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00Z`) - 60 * 60_000);
}

async function employeeMap(sb: any, ids: number[]) {
  const emps = await fetchIn<any>(sb, "employees", "id, name, employee_id", "id", ids);
  return Object.fromEntries(emps.map((e) => [e.id, e])) as Record<number, { id: number; name: string; employee_id: string }>;
}

/** Selling price of each variant (variant price, else article price). */
async function variantPrices(sb: any, variantIds: number[]) {
  const vars = await fetchIn<any>(sb, "product_variants", "id, product_id, price", "id", variantIds);
  const prods = await fetchIn<any>(sb, "products", "id, price, cost_price", "id", vars.map((v) => v.product_id));
  const P = Object.fromEntries(prods.map((p) => [p.id, p]));
  const out: Record<number, { price: number; cost: number }> = {};
  for (const v of vars) out[v.id] = { price: v.price ?? P[v.product_id]?.price ?? 0, cost: P[v.product_id]?.cost_price ?? 0 };
  return out;
}

export const reportRouter = createRouter({
  /**
   * Live view for the admin header: today's money per shop (never mixed) and
   * the latest sales as notifications. Polled every few seconds by every admin device.
   */
  live: adminQuery
    .input(z.object({ limit: z.number().int().min(1).max(100).default(40) }))
    .query(async ({ input }) => {
      const sb = getSB();
      const start = businessDayStart(0).toISOString();
      const shops = (await getStores(sb)).filter((s) => s.kind === "SHOP");

      const today = await fetchAll<any>(() =>
        sb.from("sales").select("id, store_id, total_amount").gte("created_at", start).order("id"));
      const { data: latestRows } = await sb.from("sales").select("*")
        .gte("created_at", start).order("id", { ascending: false }).limit(input.limit);
      const latest: any[] = latestRows ?? [];

      const emps = await employeeMap(sb, latest.map((s) => s.employee_id));
      const lines = await loadSaleLines(sb, latest.map((s) => s.id));
      const storeName = (id: number) => shops.find((s) => s.id === id)?.name ?? "—";

      return {
        date: businessDateKey(new Date()),
        total: today.reduce((s, r) => s + r.total_amount, 0),
        count: today.length,
        lastId: today.length ? Math.max(...today.map((r) => r.id)) : 0,
        shops: shops.map((s) => {
          const mine = today.filter((r) => r.store_id === s.id);
          return { storeId: s.id, name: s.name, revenue: mine.reduce((t, r) => t + r.total_amount, 0), count: mine.length };
        }),
        sales: latest.map((s) => ({
          id: s.id as number,
          createdAt: s.created_at as string,
          storeId: s.store_id as number,
          storeName: storeName(s.store_id),
          employeeName: emps[s.employee_id]?.name ?? "—",
          employeeCode: emps[s.employee_id]?.employee_id ?? null,
          totalAmount: s.total_amount as number,
          paymentMethod: (s.payment_method ?? "CASH") as string,
          lines: lines[s.id] ?? [],
        })),
      };
    }),

  /** End-of-day report: each shop separately, then the goods that left the warehouse. */
  daily: adminQuery
    .input(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }))
    .query(async ({ input }) => {
      const sb = getSB();
      const from = dayStart(input.date);
      const to = new Date(from.getTime() + DAY_MS);
      const stores = await getStores(sb);
      const shops = stores.filter((s) => s.kind === "SHOP");
      const nameOf = (id: number) => stores.find((s) => s.id === id)?.name ?? "—";

      // ── Sales of the day ──────────────────────────────────────────────────
      const sales = await fetchAll<any>(() => sb.from("sales").select("*")
        .gte("created_at", from.toISOString()).lt("created_at", to.toISOString()).order("id"));
      const lines = await loadSaleLines(sb, sales.map((s) => s.id));
      const emps = await employeeMap(sb, sales.map((s) => s.employee_id));

      const shopReports = shops.map((shop) => {
        const mine = sales.filter((s) => s.store_id === shop.id);
        const byPayment: Record<string, number> = {};
        const byEmployee: Record<number, { employeeId: number; name: string; code: string | null; count: number; units: number; revenue: number }> = {};
        const byArticle: Record<string, { productName: string; label: string | null; quantity: number; revenue: number }> = {};
        let units = 0;

        for (const s of mine) {
          const pm = s.payment_method ?? "CASH";
          byPayment[pm] = (byPayment[pm] ?? 0) + s.total_amount;
          const e = (byEmployee[s.employee_id] ??= {
            employeeId: s.employee_id, name: emps[s.employee_id]?.name ?? "—",
            code: emps[s.employee_id]?.employee_id ?? null, count: 0, units: 0, revenue: 0,
          });
          e.count += 1;
          e.revenue += s.total_amount;
          for (const l of lines[s.id] ?? []) {
            units += l.quantity;
            e.units += l.quantity;
            const key = `${l.productId}|${l.colorName ?? ""}`;
            const a = (byArticle[key] ??= { productName: l.productName ?? "—", label: l.colorName, quantity: 0, revenue: 0 });
            a.quantity += l.quantity;
            a.revenue += l.quantity * l.unitPrice;
          }
        }

        return {
          storeId: shop.id,
          name: shop.name,
          revenue: mine.reduce((t, s) => t + s.total_amount, 0),
          count: mine.length,
          units,
          byPayment,
          employees: Object.values(byEmployee).sort((a, b) => b.revenue - a.revenue),
          articles: Object.values(byArticle).sort((a, b) => b.quantity - a.quantity),
          sales: mine.map((s) => ({
            id: s.id as number,
            createdAt: s.created_at as string,
            employeeName: emps[s.employee_id]?.name ?? "—",
            totalAmount: s.total_amount as number,
            paymentMethod: (s.payment_method ?? "CASH") as string,
            lines: lines[s.id] ?? [],
          })),
        };
      });

      // ── Goods that left a location that day (transfers) ──────────────────
      const transfers = await fetchAll<any>(() => sb.from("stock_transfers").select("*")
        .gte("created_at", from.toISOString()).lt("created_at", to.toISOString()).order("id"));
      const tItems = await fetchIn<any>(sb, "stock_transfer_items", "transfer_id, variant_id, quantity", "transfer_id", transfers.map((t) => t.id));

      // ── Goods outside right now (current snapshot) ───────────────────────
      const vInv = await fetchAll<any>(() => sb.from("variant_inventory").select("variant_id, store_id, quantity").gt("quantity", 0).order("variant_id"));
      const inTransit = await fetchAll<any>(() => sb.from("stock_transfers").select("id").eq("status", "IN_TRANSIT").order("id"));
      const transitItems = await fetchIn<any>(sb, "stock_transfer_items", "transfer_id, variant_id, quantity", "transfer_id", inTransit.map((t) => t.id));

      const prices = await variantPrices(sb, [...vInv, ...tItems, ...transitItems].map((r) => r.variant_id));
      const value = (variantId: number, qty: number) => qty * (prices[variantId]?.price ?? 0);

      const stockByLocation = stores.map((s) => {
        const rows = vInv.filter((r) => r.store_id === s.id);
        return {
          storeId: s.id, name: s.name, kind: s.kind,
          units: rows.reduce((t, r) => t + r.quantity, 0),
          value: rows.reduce((t, r) => t + value(r.variant_id, r.quantity), 0),
          cost: rows.reduce((t, r) => t + r.quantity * (prices[r.variant_id]?.cost ?? 0), 0),
        };
      });

      return {
        date: input.date,
        total: sales.reduce((t, s) => t + s.total_amount, 0),
        count: sales.length,
        shops: shopReports,
        transfers: transfers.map((t) => {
          const its = tItems.filter((i) => i.transfer_id === t.id);
          return {
            id: t.id as number, code: t.code as string, status: t.status as string, createdAt: t.created_at as string,
            fromName: nameOf(t.from_store_id), toName: nameOf(t.to_store_id),
            units: its.reduce((s, i) => s + i.quantity, 0),
            value: its.reduce((s, i) => s + value(i.variant_id, i.quantity), 0),
          };
        }),
        stockByLocation,
        inTransit: {
          units: transitItems.reduce((s, i) => s + i.quantity, 0),
          value: transitItems.reduce((s, i) => s + value(i.variant_id, i.quantity), 0),
        },
      };
    }),
});
