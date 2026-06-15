import { z } from "zod";
import { createRouter, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";

export const dashboardRouter = createRouter({
  kpis: adminQuery.query(async () => {
    const sb = getSB();
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
    const yesterdayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toISOString();

    const { data: todaySalesData } = await sb.from("sales").select("total_amount").gte("created_at", todayStart);
    const todayRevenue = (todaySalesData ?? []).reduce((s: number, r: any) => s + r.total_amount, 0);
    const todaySalesCount = (todaySalesData ?? []).length;

    const { data: yesterdaySalesData } = await sb.from("sales").select("total_amount")
      .gte("created_at", yesterdayStart).lt("created_at", todayStart);
    const yesterdayRevenue = (yesterdaySalesData ?? []).reduce((s: number, r: any) => s + r.total_amount, 0);

    const { count: lowStockCount } = await sb.from("inventory")
      .select("*", { count: "exact", head: true }).lte("quantity", 5);

    const { count: activeEmployeeCount } = await sb.from("employees")
      .select("*", { count: "exact", head: true }).eq("is_active", 1);

    return { todayRevenue, yesterdayRevenue, todaySalesCount, lowStockCount: lowStockCount ?? 0, activeEmployeeCount: activeEmployeeCount ?? 0 };
  }),

  revenueChart: adminQuery
    .input(z.object({ period: z.enum(["week", "month"]).default("week") }))
    .query(async ({ input }) => {
      const sb = getSB();
      const now = new Date();
      const days = input.period === "week" ? 7 : 30;

      const periodStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1)).toISOString();
      const { data: allSales } = await sb.from("sales").select("created_at, total_amount, store_id").gte("created_at", periodStart);

      const results = [];
      for (let i = days - 1; i >= 0; i--) {
        const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const dateStr = date.toISOString().split("T")[0];
        const nextDateStr = new Date(date.getTime() + 86400000).toISOString().split("T")[0];

        const daySales = (allSales ?? []).filter((s: any) => {
          const d = s.created_at.split("T")[0];
          return d >= dateStr && d < nextDateStr;
        });

        results.push({
          date: dateStr,
          yaounde: daySales.filter((s: any) => s.store_id === 1).reduce((t: number, s: any) => t + s.total_amount, 0),
          kribi: daySales.filter((s: any) => s.store_id === 2).reduce((t: number, s: any) => t + s.total_amount, 0),
        });
      }

      return results;
    }),

  salesByStore: adminQuery
    .input(z.object({ period: z.enum(["today", "week", "month"]).default("today") }))
    .query(async ({ input }) => {
      const sb = getSB();
      const now = new Date();
      let startDate: Date;

      if (input.period === "today") {
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      } else if (input.period === "week") {
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7);
      } else {
        startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
      }

      const { data: allSales } = await sb.from("sales").select("total_amount, store_id").gte("created_at", startDate.toISOString());

      const yaounde = (allSales ?? []).filter((s: any) => s.store_id === 1).reduce((t: number, s: any) => t + s.total_amount, 0);
      const kribi = (allSales ?? []).filter((s: any) => s.store_id === 2).reduce((t: number, s: any) => t + s.total_amount, 0);

      return { yaounde, kribi };
    }),

  recentSales: adminQuery
    .input(z.object({ limit: z.number().default(10) }))
    .query(async ({ input }) => {
      const sb = getSB();
      const { data: salesData } = await sb.from("sales").select("*").order("created_at", { ascending: false }).limit(input.limit);

      const empIds = [...new Set((salesData ?? []).map((s: any) => s.employee_id))];
      const storeIds = [...new Set((salesData ?? []).map((s: any) => s.store_id))];

      const { data: emps } = empIds.length > 0
        ? await sb.from("employees").select("id, name, employee_id").in("id", empIds)
        : { data: [] };
      const { data: stores } = storeIds.length > 0
        ? await sb.from("stores").select("id, name").in("id", storeIds)
        : { data: [] };

      const empMap: Record<number, any> = {};
      for (const e of emps ?? []) empMap[e.id] = e;
      const storeMap: Record<number, any> = {};
      for (const s of stores ?? []) storeMap[s.id] = s;

      return (salesData ?? []).map((s: any) => ({
        id: s.id,
        createdAt: s.created_at,
        employeeName: empMap[s.employee_id]?.name ?? null,
        employeeId: empMap[s.employee_id]?.employee_id ?? null,
        storeName: storeMap[s.store_id]?.name ?? null,
        totalAmount: s.total_amount,
      }));
    }),

  lowStock: adminQuery
    .input(z.object({ threshold: z.number().default(5) }))
    .query(async ({ input }) => {
      const sb = getSB();
      const { data: lowInv } = await sb.from("inventory").select("*").lte("quantity", input.threshold).order("quantity");

      const productIds = [...new Set((lowInv ?? []).map((i: any) => i.product_id))];
      const storeIds = [...new Set((lowInv ?? []).map((i: any) => i.store_id))];

      const { data: prods } = productIds.length > 0
        ? await sb.from("products").select("id, name, category_id").in("id", productIds)
        : { data: [] };
      const { data: stores } = storeIds.length > 0
        ? await sb.from("stores").select("id, name").in("id", storeIds)
        : { data: [] };

      const catIds = [...new Set((prods ?? []).map((p: any) => p.category_id))];
      const { data: cats } = catIds.length > 0
        ? await sb.from("categories").select("id, name").in("id", catIds)
        : { data: [] };

      const prodMap: Record<number, any> = {};
      for (const p of prods ?? []) prodMap[p.id] = p;
      const storeMap: Record<number, any> = {};
      for (const s of stores ?? []) storeMap[s.id] = s;
      const catMap: Record<number, any> = {};
      for (const c of cats ?? []) catMap[c.id] = c;

      return (lowInv ?? []).map((i: any) => ({
        productId: i.product_id,
        productName: prodMap[i.product_id]?.name ?? null,
        categoryName: catMap[prodMap[i.product_id]?.category_id]?.name ?? null,
        storeName: storeMap[i.store_id]?.name ?? null,
        quantity: i.quantity,
      }));
    }),

  employeePerformance: adminQuery
    .input(z.object({
      period: z.enum(["week", "month"]).default("week"),
      limit: z.number().default(5),
    }))
    .query(async ({ input }) => {
      const sb = getSB();
      const now = new Date();
      const days = input.period === "week" ? 7 : 30;
      const startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days).toISOString();

      const { data: salesData } = await sb.from("sales").select("employee_id, total_amount").gte("created_at", startDate);

      const perfMap: Record<number, { salesCount: number; totalRevenue: number }> = {};
      for (const s of salesData ?? []) {
        if (!perfMap[s.employee_id]) perfMap[s.employee_id] = { salesCount: 0, totalRevenue: 0 };
        perfMap[s.employee_id].salesCount++;
        perfMap[s.employee_id].totalRevenue += s.total_amount;
      }

      const empIds = Object.keys(perfMap).map(Number);
      const { data: emps } = empIds.length > 0
        ? await sb.from("employees").select("id, name, employee_id").in("id", empIds)
        : { data: [] };
      const empMap: Record<number, any> = {};
      for (const e of emps ?? []) empMap[e.id] = e;

      return Object.entries(perfMap)
        .map(([id, perf]) => ({
          employeeId: empMap[Number(id)]?.employee_id ?? null,
          employeeName: empMap[Number(id)]?.name ?? null,
          salesCount: perf.salesCount,
          totalRevenue: perf.totalRevenue,
        }))
        .sort((a, b) => b.salesCount - a.salesCount)
        .slice(0, input.limit);
    }),
});
