import { z } from "zod";
import { createRouter, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import {
  businessDateKey, businessDayStart, fetchAll, fetchIn,
  getStores, LOW_STOCK_THRESHOLD,
} from "./lib/helpers";
import { loadSaleLines } from "./sales-router";

const periodDays = { today: 1, week: 7, month: 30 } as const;

export const dashboardRouter = createRouter({
  kpis: adminQuery.query(async () => {
    const sb = getSB();
    const todayStart = businessDayStart(0).toISOString();
    const yesterdayStart = businessDayStart(1).toISOString();

    const todaySales = await fetchAll<any>(() =>
      sb.from("sales").select("total_amount").gte("created_at", todayStart).order("id"));
    const yesterdaySales = await fetchAll<any>(() =>
      sb.from("sales").select("total_amount").gte("created_at", yesterdayStart).lt("created_at", todayStart).order("id"));

    const stores = await getStores(sb);
    const shopIds = new Set(stores.filter((s) => s.kind === "SHOP").map((s) => s.id));
    const inventory = await fetchAll<any>(() => sb.from("inventory").select("product_id, store_id, quantity").order("id"));
    const products = await fetchAll<any>(() => sb.from("products").select("id, price, cost_price, is_active").order("id"));
    const P: Record<number, any> = Object.fromEntries(products.map((p) => [p.id, p]));

    const unitsByStore: Record<number, number> = {};
    let stockUnits = 0, stockValue = 0, stockCost = 0, lowStockCount = 0;
    for (const r of inventory) {
      const p = P[r.product_id];
      if (!p || p.is_active === 0) continue;
      unitsByStore[r.store_id] = (unitsByStore[r.store_id] ?? 0) + r.quantity;
      stockUnits += r.quantity;
      stockValue += r.quantity * (p.price ?? 0);
      stockCost += r.quantity * (p.cost_price ?? 0);
      if (shopIds.has(r.store_id) && r.quantity <= LOW_STOCK_THRESHOLD) lowStockCount++;
    }

    const { count: activeEmployeeCount } = await sb.from("employees")
      .select("id", { count: "exact", head: true }).eq("is_active", 1).eq("role", "EMPLOYEE");
    const { count: inTransit } = await sb.from("stock_transfers")
      .select("id", { count: "exact", head: true }).eq("status", "IN_TRANSIT");

    return {
      todayRevenue: todaySales.reduce((s, r) => s + r.total_amount, 0),
      yesterdayRevenue: yesterdaySales.reduce((s, r) => s + r.total_amount, 0),
      todaySalesCount: todaySales.length,
      lowStockCount,
      activeEmployeeCount: activeEmployeeCount ?? 0,
      productCount: products.filter((p) => p.is_active !== 0).length,
      stockUnits,
      stockValue,
      stockCost,
      transfersInTransit: inTransit ?? 0,
      unitsByStore: stores.map((s) => ({ storeId: s.id, name: s.name, kind: s.kind, units: unitsByStore[s.id] ?? 0 })),
    };
  }),

  /** Daily revenue per shop: { shops: [{id,name}], rows: [{ date, s<id>: amount }] } */
  revenueChart: adminQuery
    .input(z.object({ period: z.enum(["week", "month"]).default("week") }))
    .query(async ({ input }) => {
      const sb = getSB();
      const days = input.period === "week" ? 7 : 30;
      const start = businessDayStart(days - 1);
      const shops = (await getStores(sb)).filter((s) => s.kind === "SHOP");

      const allSales = await fetchAll<any>(() =>
        sb.from("sales").select("created_at, total_amount, store_id").gte("created_at", start.toISOString()).order("id"));

      const buckets: Record<string, Record<string, number | string>> = {};
      const order: string[] = [];
      for (let i = days - 1; i >= 0; i--) {
        const key = businessDateKey(businessDayStart(i));
        buckets[key] = { date: key, ...Object.fromEntries(shops.map((s) => [`s${s.id}`, 0])) };
        order.push(key);
      }
      for (const s of allSales) {
        const b = buckets[businessDateKey(s.created_at)];
        if (!b) continue;
        b[`s${s.store_id}`] = ((b[`s${s.store_id}`] as number) ?? 0) + s.total_amount;
      }
      return { shops: shops.map((s) => ({ id: s.id, name: s.name })), rows: order.map((d) => buckets[d]) };
    }),

  salesByStore: adminQuery
    .input(z.object({ period: z.enum(["today", "week", "month"]).default("today") }))
    .query(async ({ input }) => {
      const sb = getSB();
      const start = businessDayStart(periodDays[input.period] - 1);
      const shops = (await getStores(sb)).filter((s) => s.kind === "SHOP");
      const allSales = await fetchAll<any>(() =>
        sb.from("sales").select("total_amount, store_id").gte("created_at", start.toISOString()).order("id"));
      return shops.map((s) => ({
        storeId: s.id,
        name: s.name,
        revenue: allSales.filter((x) => x.store_id === s.id).reduce((t, x) => t + x.total_amount, 0),
        count: allSales.filter((x) => x.store_id === s.id).length,
      }));
    }),

  recentSales: adminQuery
    .input(z.object({ limit: z.number().int().min(1).max(50).default(10) }))
    .query(async ({ input }) => {
      const sb = getSB();
      const { data: salesData } = await sb.from("sales").select("*")
        .order("created_at", { ascending: false }).limit(input.limit);
      const rows: any[] = salesData ?? [];

      const emps = await fetchIn<any>(sb, "employees", "id, name, employee_id", "id", rows.map((s) => s.employee_id));
      const stores = await fetchIn<any>(sb, "stores", "id, name", "id", rows.map((s) => s.store_id));
      const empMap: Record<number, any> = {};
      for (const e of emps) empMap[e.id] = e;
      const storeMap: Record<number, string> = {};
      for (const s of stores) storeMap[s.id] = s.name;
      const lines = await loadSaleLines(sb, rows.map((s) => s.id));

      return rows.map((s) => ({
        id: s.id as number,
        createdAt: s.created_at as string,
        employeeName: (empMap[s.employee_id]?.name ?? null) as string | null,
        employeeId: (empMap[s.employee_id]?.employee_id ?? null) as string | null,
        storeName: (storeMap[s.store_id] ?? null) as string | null,
        totalAmount: s.total_amount as number,
        lines: lines[s.id] ?? [],
      }));
    }),

  /** Low stock in SHOPS, with what the warehouse still holds (to know if a transfer can fix it). */
  lowStock: adminQuery
    .input(z.object({ threshold: z.number().int().min(0).default(LOW_STOCK_THRESHOLD) }))
    .query(async ({ input }) => {
      const sb = getSB();
      const stores = await getStores(sb);
      const shops = stores.filter((s) => s.kind === "SHOP");
      const warehouseIds = new Set(stores.filter((s) => s.kind === "WAREHOUSE").map((s) => s.id));

      const products = await fetchAll<any>(() => sb.from("products").select("id, name, reference, category_id").eq("is_active", 1).order("id"));
      const inv = await fetchAll<any>(() => sb.from("inventory").select("product_id, store_id, quantity").order("id"));
      const qty: Record<string, number> = {};
      const whQty: Record<number, number> = {};
      for (const r of inv) {
        qty[`${r.product_id}:${r.store_id}`] = r.quantity;
        if (warehouseIds.has(r.store_id)) whQty[r.product_id] = (whQty[r.product_id] ?? 0) + r.quantity;
      }

      const out: { productId: number; productName: string; reference: string | null; storeName: string; quantity: number; warehouseQty: number }[] = [];
      for (const p of products) {
        for (const s of shops) {
          const q = qty[`${p.id}:${s.id}`] ?? 0;
          if (q <= input.threshold) {
            out.push({ productId: p.id, productName: p.name, reference: p.reference ?? null, storeName: s.name, quantity: q, warehouseQty: whQty[p.id] ?? 0 });
          }
        }
      }
      return out.sort((a, b) => a.quantity - b.quantity || b.warehouseQty - a.warehouseQty).slice(0, 60);
    }),

  topProducts: adminQuery
    .input(z.object({ period: z.enum(["today", "week", "month"]).default("week"), limit: z.number().int().min(1).max(20).default(5) }))
    .query(async ({ input }) => {
      const sb = getSB();
      const start = businessDayStart(periodDays[input.period] - 1);
      const sales = await fetchAll<any>(() =>
        sb.from("sales").select("id").gte("created_at", start.toISOString()).order("id"));
      const items = await fetchIn<any>(sb, "sale_items", "product_id, quantity, unit_price", "sale_id", sales.map((s) => s.id));

      const agg: Record<number, { quantity: number; revenue: number }> = {};
      for (const it of items) {
        agg[it.product_id] ??= { quantity: 0, revenue: 0 };
        agg[it.product_id].quantity += it.quantity;
        agg[it.product_id].revenue += it.quantity * it.unit_price;
      }
      const top = Object.entries(agg)
        .sort((a, b) => b[1].quantity - a[1].quantity)
        .slice(0, input.limit);
      const prods = await fetchIn<any>(sb, "products", "id, name, image_url", "id", top.map(([id]) => Number(id)));
      const prodMap: Record<number, any> = {};
      for (const p of prods) prodMap[p.id] = p;

      return top.map(([id, v]) => ({
        productId: Number(id),
        productName: (prodMap[Number(id)]?.name ?? "—") as string,
        imageUrl: (prodMap[Number(id)]?.image_url ?? null) as string | null,
        quantity: v.quantity,
        revenue: v.revenue,
      }));
    }),

  employeePerformance: adminQuery
    .input(z.object({
      period: z.enum(["week", "month"]).default("week"),
      limit: z.number().int().min(1).max(50).default(5),
    }))
    .query(async ({ input }) => {
      const sb = getSB();
      const start = businessDayStart(periodDays[input.period] - 1);
      const salesData = await fetchAll<any>(() =>
        sb.from("sales").select("employee_id, total_amount").gte("created_at", start.toISOString()).order("id"));

      const perfMap: Record<number, { salesCount: number; totalRevenue: number }> = {};
      for (const s of salesData) {
        perfMap[s.employee_id] ??= { salesCount: 0, totalRevenue: 0 };
        perfMap[s.employee_id].salesCount++;
        perfMap[s.employee_id].totalRevenue += s.total_amount;
      }

      const emps = await fetchIn<any>(sb, "employees", "id, name, employee_id", "id", Object.keys(perfMap).map(Number));
      const empMap: Record<number, any> = {};
      for (const e of emps) empMap[e.id] = e;

      return Object.entries(perfMap)
        .map(([id, perf]) => ({
          employeeId: (empMap[Number(id)]?.employee_id ?? null) as string | null,
          employeeName: (empMap[Number(id)]?.name ?? null) as string | null,
          salesCount: perf.salesCount,
          totalRevenue: perf.totalRevenue,
        }))
        .sort((a, b) => b.totalRevenue - a.totalRevenue)
        .slice(0, input.limit);
    }),
});
