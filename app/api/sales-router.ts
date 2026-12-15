import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";
import { businessDayStart, check, fetchAll, fetchIn, requireStore, stockError } from "./lib/helpers";

export type SaleLine = {
  productId: number;
  productName: string | null;
  colorName: string | null;
  quantity: number;
  unitPrice: number;
};

/** Load the lines (what was sold) for many sales at once. */
export async function loadSaleLines(sb: any, saleIds: number[]): Promise<Record<number, SaleLine[]>> {
  const rows = await fetchIn<any>(sb, "sale_items", "sale_id, product_id, color_name, quantity, unit_price", "sale_id", saleIds);
  const prods = await fetchIn<any>(sb, "products", "id, name", "id", rows.map((r) => r.product_id));
  const names: Record<number, string> = {};
  for (const p of prods) names[p.id] = p.name;

  const out: Record<number, SaleLine[]> = {};
  for (const r of rows) {
    (out[r.sale_id] ??= []).push({
      productId: r.product_id,
      productName: names[r.product_id] ?? null,
      colorName: r.color_name ?? null,
      quantity: r.quantity,
      unitPrice: r.unit_price,
    });
  }
  return out;
}

async function lookupNames(sb: any, salesData: any[]) {
  const emps = await fetchIn<any>(sb, "employees", "id, name, employee_id", "id", salesData.map((s) => s.employee_id));
  const stores = await fetchIn<any>(sb, "stores", "id, name", "id", salesData.map((s) => s.store_id));
  const empMap: Record<number, any> = {};
  for (const e of emps) empMap[e.id] = e;
  const storeMap: Record<number, string> = {};
  for (const s of stores) storeMap[s.id] = s.name;
  return { empMap, storeMap };
}

export const PAYMENT_METHODS = ["CASH", "MOBILE_MONEY", "CARD", "MIXED"] as const;

const dateRange = {
  startDate: z.date().optional(),
  endDate: z.date().optional(),
};

export const salesRouter = createRouter({
  create: authedQuery
    .input(z.object({
      items: z.array(z.object({
        productId: z.number().int(),
        variantId: z.number().int().nullable().optional(),
        quantity: z.number().int().min(1).max(1000),
      })).min(1).max(100),
      paymentMethod: z.enum(PAYMENT_METHODS).default("CASH"),
      customerName: z.string().trim().max(120).optional(),
      customerPhone: z.string().trim().max(40).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const storeId = ctx.employee.storeId;
      if (!storeId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: ctx.employee.role === "ADMIN"
            ? "Sales are recorded by employees assigned to a shop"
            : "You are not assigned to a shop. Ask the administrator.",
        });
      }
      // Sales happen in shops only, never directly from the warehouse.
      await requireStore(sb, storeId, "SHOP");

      const { data, error } = await sb.rpc("create_sale", {
        p_employee_id: ctx.employee.id,
        p_store_id: storeId,
        p_items: input.items.map((i) => ({
          productId: i.productId,
          variantId: i.variantId ?? null,
          quantity: i.quantity,
        })),
      });
      if (error) throw stockError(error.message);

      const result = data as {
        saleId: number;
        totalAmount: number;
        items: { productName: string; colorName: string | null; quantity: number; unitPrice: number; subtotal: number }[];
      };

      // Payment + customer for the facture (needs migration 0003; never blocks the sale).
      await sb.from("sales").update({
        payment_method: input.paymentMethod,
        customer_name: input.customerName || null,
        customer_phone: input.customerPhone || null,
      }).eq("id", result.saleId);

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "SALE",
        description: `${ctx.employee.name} (${ctx.employee.employeeId}) sold: ${result.items
          .map((l) => `${l.quantity}x ${l.productName}${l.colorName ? ` (${l.colorName})` : ""}`)
          .join(", ")} — ${result.totalAmount / 100} FCFA`,
        storeId,
      });

      return {
        ...result,
        storeName: ctx.employee.storeName,
        employeeName: ctx.employee.name,
        paymentMethod: input.paymentMethod,
        customerName: input.customerName || null,
        createdAt: new Date().toISOString(),
      };
    }),

  list: adminQuery
    .input(z.object({
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(100).default(20),
      storeId: z.number().optional(),
      employeeId: z.number().optional(),
      ...dateRange,
    }))
    .query(async ({ input }) => {
      const sb = getSB();
      const offset = (input.page - 1) * input.limit;

      const filtered = (q: any) => {
        if (input.storeId) q = q.eq("store_id", input.storeId);
        if (input.employeeId) q = q.eq("employee_id", input.employeeId);
        if (input.startDate) q = q.gte("created_at", input.startDate.toISOString());
        if (input.endDate) q = q.lt("created_at", input.endDate.toISOString());
        return q;
      };

      const res = check(
        await filtered(sb.from("sales").select("*", { count: "exact" }))
          .order("created_at", { ascending: false })
          .range(offset, offset + input.limit - 1),
        "Sales",
      );
      const salesData: any[] = res.data ?? [];
      const total: number = res.count ?? 0;

      // Revenue for the whole filtered period (not only this page).
      const amounts = await fetchAll<any>(() => filtered(sb.from("sales").select("total_amount")).order("id"));
      const periodRevenue = amounts.reduce((s, r) => s + r.total_amount, 0);

      const { empMap, storeMap } = await lookupNames(sb, salesData);
      const lines = await loadSaleLines(sb, salesData.map((s) => s.id));

      const items = salesData.map((s) => ({
        id: s.id as number,
        createdAt: s.created_at as string,
        totalAmount: s.total_amount as number,
        employeeId: s.employee_id as number,
        employeeName: (empMap[s.employee_id]?.name ?? null) as string | null,
        employeeCode: (empMap[s.employee_id]?.employee_id ?? null) as string | null,
        storeName: (storeMap[s.store_id] ?? null) as string | null,
        paymentMethod: (s.payment_method ?? "CASH") as string,
        lines: lines[s.id] ?? [],
      }));

      return {
        items,
        total,
        periodRevenue,
        page: input.page,
        totalPages: Math.max(1, Math.ceil(total / input.limit)),
      };
    }),

  mySales: authedQuery
    .input(z.object({
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(100).default(20),
      ...dateRange,
    }))
    .query(async ({ ctx, input }) => {
      const sb = getSB();
      const offset = (input.page - 1) * input.limit;

      let query = (sb.from("sales").select("*", { count: "exact" }) as any).eq("employee_id", ctx.employee.id);
      if (input.startDate) query = query.gte("created_at", input.startDate.toISOString());
      if (input.endDate) query = query.lt("created_at", input.endDate.toISOString());

      const res = check(
        await query.order("created_at", { ascending: false }).range(offset, offset + input.limit - 1),
        "Sales",
      );
      const salesData: any[] = res.data ?? [];
      const total: number = res.count ?? 0;

      const today = await fetchAll<any>(() =>
        sb.from("sales").select("total_amount")
          .eq("employee_id", ctx.employee.id)
          .gte("created_at", businessDayStart(0).toISOString())
          .order("id"),
      );

      const { storeMap } = await lookupNames(sb, salesData);
      const lines = await loadSaleLines(sb, salesData.map((s) => s.id));

      return {
        items: salesData.map((s) => ({
          id: s.id as number,
          createdAt: s.created_at as string,
          totalAmount: s.total_amount as number,
          storeName: (storeMap[s.store_id] ?? null) as string | null,
          lines: lines[s.id] ?? [],
        })),
        todayCount: today.length,
        todayRevenue: today.reduce((s, r) => s + r.total_amount, 0),
        total,
        page: input.page,
        totalPages: Math.max(1, Math.ceil(total / input.limit)),
      };
    }),

  getById: authedQuery
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: sale } = await sb.from("sales").select("*").eq("id", input.id).maybeSingle();
      if (!sale) return null;
      // Employees may only open their own receipts.
      if (ctx.employee.role !== "ADMIN" && sale.employee_id !== ctx.employee.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Not your sale" });
      }

      const { empMap, storeMap } = await lookupNames(sb, [sale]);
      const lines = await loadSaleLines(sb, [sale.id]);

      return {
        id: sale.id,
        employeeId: sale.employee_id,
        storeId: sale.store_id,
        totalAmount: sale.total_amount,
        createdAt: sale.created_at,
        employeeName: empMap[sale.employee_id]?.name ?? null,
        employeeCode: empMap[sale.employee_id]?.employee_id ?? null,
        storeName: storeMap[sale.store_id] ?? null,
        paymentMethod: (sale.payment_method ?? "CASH") as string,
        customerName: (sale.customer_name ?? null) as string | null,
        customerPhone: (sale.customer_phone ?? null) as string | null,
        items: lines[sale.id] ?? [],
      };
    }),
});
