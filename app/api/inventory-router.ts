import { z } from "zod";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";

export const inventoryRouter = createRouter({
  list: authedQuery
    .input(z.object({
      search: z.string().optional(),
      categoryId: z.number().optional(),
      storeId: z.number().optional(),
      lowStock: z.boolean().default(false),
    }))
    .query(async ({ ctx, input }) => {
      const sb = getSB();

      const effectiveStoreId =
        ctx.employee.role === "EMPLOYEE"
          ? ctx.employee.storeId ?? undefined
          : input.storeId;

      let query = sb.from("products").select("id, name, category_id, price") as any;
      if (input.search) query = query.ilike("name", `%${input.search}%`);
      if (input.categoryId) query = query.eq("category_id", input.categoryId);
      const { data: items } = await query.order("name");

      const { data: cats } = await sb.from("categories").select("id, name");
      const catMap: Record<number, string> = {};
      for (const c of cats ?? []) catMap[c.id] = c.name;

      const result = [];
      for (const item of items ?? []) {
        const { data: stock } = await sb.from("inventory").select("*").eq("product_id", item.id);
        const yaoundeQty = (stock ?? []).find((s: any) => s.store_id === 1)?.quantity ?? 0;
        const kribiQty = (stock ?? []).find((s: any) => s.store_id === 2)?.quantity ?? 0;
        const totalQty = yaoundeQty + kribiQty;

        let status: "In Stock" | "Low" | "Out of Stock" = "In Stock";
        if (totalQty === 0) status = "Out of Stock";
        else if (totalQty <= 5) status = "Low";

        if (input.lowStock && totalQty > 5) continue;

        if (effectiveStoreId) {
          const storeQty = effectiveStoreId === 1 ? yaoundeQty : kribiQty;
          if (storeQty === 0 && !input.lowStock) continue;
        }

        result.push({
          productId: item.id,
          productName: item.name,
          categoryName: catMap[item.category_id] ?? null,
          price: item.price,
          yaoundeQty,
          kribiQty,
          totalQty,
          status,
        });
      }

      return result;
    }),

  update: adminQuery
    .input(z.object({
      productId: z.number(),
      storeId: z.number(),
      quantity: z.number().min(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();

      const { data: existing } = await sb.from("inventory").select("*")
        .eq("product_id", input.productId).eq("store_id", input.storeId).maybeSingle();
      const oldQty = existing?.quantity ?? 0;

      if (existing) {
        await sb.from("inventory").update({ quantity: input.quantity })
          .eq("product_id", input.productId).eq("store_id", input.storeId);
      } else {
        await sb.from("inventory").insert({ product_id: input.productId, store_id: input.storeId, quantity: input.quantity });
      }

      const { data: store } = await sb.from("stores").select("name").eq("id", input.storeId).maybeSingle();
      const { data: product } = await sb.from("products").select("name").eq("id", input.productId).maybeSingle();

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "STOCK_UPDATE",
        description: `Stock updated for "${product?.name}" at ${store?.name}: ${oldQty} → ${input.quantity}`,
        storeId: input.storeId,
      });

      return { success: true, newQuantity: input.quantity };
    }),

  addStock: adminQuery
    .input(z.object({
      productId: z.number(),
      storeId: z.number(),
      amount: z.number(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();

      const { data: existing } = await sb.from("inventory").select("*")
        .eq("product_id", input.productId).eq("store_id", input.storeId).maybeSingle();
      const oldQty = existing?.quantity ?? 0;
      const newQty = Math.max(0, oldQty + input.amount);

      if (existing) {
        await sb.from("inventory").update({ quantity: newQty })
          .eq("product_id", input.productId).eq("store_id", input.storeId);
      } else {
        await sb.from("inventory").insert({ product_id: input.productId, store_id: input.storeId, quantity: newQty });
      }

      const { data: store } = await sb.from("stores").select("name").eq("id", input.storeId).maybeSingle();
      const { data: product } = await sb.from("products").select("name").eq("id", input.productId).maybeSingle();

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "STOCK_UPDATE",
        description: `Stock ${input.amount >= 0 ? "added" : "removed"} for "${product?.name}" at ${store?.name}: ${oldQty} → ${newQty}`,
        storeId: input.storeId,
      });

      return { success: true, newQuantity: newQty };
    }),
});
