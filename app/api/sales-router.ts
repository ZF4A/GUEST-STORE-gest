import { z } from "zod";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";
import { TRPCError } from "@trpc/server";

export const salesRouter = createRouter({
  create: authedQuery
    .input(z.object({
      items: z.array(z.object({
        productId: z.number(),
        quantity: z.number().min(1),
      })).min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const storeId = ctx.employee.storeId;
      if (!storeId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Employee not assigned to a store" });
      }

      const productDetails: any[] = [];
      for (const item of input.items) {
        const { data: product } = await sb.from("products").select("*").eq("id", item.productId).maybeSingle();
        if (!product) {
          throw new TRPCError({ code: "NOT_FOUND", message: `Product ${item.productId} not found` });
        }

        const { data: stock } = await sb.from("inventory").select("quantity")
          .eq("product_id", item.productId).eq("store_id", storeId).maybeSingle();
        const availableQty = stock?.quantity ?? 0;
        if (availableQty < item.quantity) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Insufficient stock for "${product.name}". Available: ${availableQty}, Requested: ${item.quantity}`,
          });
        }

        productDetails.push({ ...product, requestedQty: item.quantity, unitPrice: product.price });
      }

      const totalAmount = productDetails.reduce((sum, p) => sum + p.unitPrice * p.requestedQty, 0);

      const { data: saleData } = await sb.from("sales")
        .insert({ employee_id: ctx.employee.id, store_id: storeId, total_amount: totalAmount })
        .select("id").single();
      const saleId = saleData!.id;

      for (const item of input.items) {
        const product = productDetails.find((p) => p.id === item.productId)!;
        await sb.from("sale_items").insert({
          sale_id: saleId,
          product_id: item.productId,
          quantity: item.quantity,
          unit_price: product.unitPrice,
        });

        const { data: currentStock } = await sb.from("inventory").select("quantity")
          .eq("product_id", item.productId).eq("store_id", storeId).maybeSingle();
        if (currentStock) {
          await sb.from("inventory").update({ quantity: currentStock.quantity - item.quantity })
            .eq("product_id", item.productId).eq("store_id", storeId);
        }
      }

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "SALE",
        description: `${ctx.employee.name} (${ctx.employee.employeeId}) sold: ${productDetails.map((p) => `${p.requestedQty}x ${p.name}`).join(", ")}`,
        storeId,
      });

      return {
        saleId,
        totalAmount,
        items: productDetails.map((p) => ({
          productName: p.name,
          quantity: p.requestedQty,
          unitPrice: p.unitPrice,
          subtotal: p.unitPrice * p.requestedQty,
        })),
      };
    }),

  list: adminQuery
    .input(z.object({
      page: z.number().default(1),
      limit: z.number().default(20),
      storeId: z.number().optional(),
      employeeId: z.number().optional(),
      startDate: z.date().optional(),
      endDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const sb = getSB();
      const offset = (input.page - 1) * input.limit;

      let query = sb.from("sales").select("*", { count: "exact" }) as any;
      if (input.storeId) query = query.eq("store_id", input.storeId);
      if (input.employeeId) query = query.eq("employee_id", input.employeeId);
      if (input.startDate) query = query.gte("created_at", input.startDate.toISOString());
      if (input.endDate) query = query.lt("created_at", input.endDate.toISOString());

      const { data: salesData, count: total } = await query
        .order("created_at", { ascending: false })
        .range(offset, offset + input.limit - 1);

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

      const items = (salesData ?? []).map((s: any) => ({
        id: s.id,
        createdAt: s.created_at,
        totalAmount: s.total_amount,
        employeeId: s.employee_id,
        employeeName: empMap[s.employee_id]?.name ?? null,
        employeeCode: empMap[s.employee_id]?.employee_id ?? null,
        storeName: storeMap[s.store_id]?.name ?? null,
      }));

      return { items, total: total ?? 0, page: input.page, totalPages: Math.ceil((total ?? 0) / input.limit) };
    }),

  mySales: authedQuery
    .input(z.object({
      page: z.number().default(1),
      limit: z.number().default(20),
      startDate: z.date().optional(),
      endDate: z.date().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const sb = getSB();
      const offset = (input.page - 1) * input.limit;

      let query = (sb.from("sales").select("*", { count: "exact" }) as any).eq("employee_id", ctx.employee.id);
      if (input.startDate) query = query.gte("created_at", input.startDate.toISOString());
      if (input.endDate) query = query.lt("created_at", input.endDate.toISOString());

      const { data: salesData, count: total } = await query
        .order("created_at", { ascending: false })
        .range(offset, offset + input.limit - 1);

      const storeIds = [...new Set((salesData ?? []).map((s: any) => s.store_id))];
      const { data: stores } = storeIds.length > 0
        ? await sb.from("stores").select("id, name").in("id", storeIds)
        : { data: [] };
      const storeMap: Record<number, any> = {};
      for (const s of stores ?? []) storeMap[s.id] = s;

      const items = (salesData ?? []).map((s: any) => ({
        id: s.id,
        createdAt: s.created_at,
        totalAmount: s.total_amount,
        storeName: storeMap[s.store_id]?.name ?? null,
      }));

      return { items, total: total ?? 0, page: input.page, totalPages: Math.ceil((total ?? 0) / input.limit) };
    }),

  getById: authedQuery
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const sb = getSB();
      const { data: sale } = await sb.from("sales").select("*").eq("id", input.id).maybeSingle();
      if (!sale) return null;

      const { data: emp } = await sb.from("employees").select("name, employee_id").eq("id", sale.employee_id).maybeSingle();
      const { data: store } = await sb.from("stores").select("name").eq("id", sale.store_id).maybeSingle();
      const { data: saleItemsData } = await sb.from("sale_items").select("*").eq("sale_id", input.id);

      const productIds = [...new Set((saleItemsData ?? []).map((i: any) => i.product_id))];
      const { data: prods } = productIds.length > 0
        ? await sb.from("products").select("id, name").in("id", productIds)
        : { data: [] };
      const prodMap: Record<number, any> = {};
      for (const p of prods ?? []) prodMap[p.id] = p;

      return {
        id: sale.id,
        employeeId: sale.employee_id,
        storeId: sale.store_id,
        totalAmount: sale.total_amount,
        createdAt: sale.created_at,
        employeeName: emp?.name ?? null,
        employeeCode: emp?.employee_id ?? null,
        storeName: store?.name ?? null,
        items: (saleItemsData ?? []).map((i: any) => ({
          productName: prodMap[i.product_id]?.name ?? null,
          quantity: i.quantity,
          unitPrice: i.unit_price,
        })),
      };
    }),
});
