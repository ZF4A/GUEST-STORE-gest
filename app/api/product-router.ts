import { z } from "zod";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";

export const productRouter = createRouter({
  list: authedQuery
    .input(z.object({
      page: z.number().default(1),
      limit: z.number().default(20),
      search: z.string().optional(),
      categoryId: z.number().optional(),
    }))
    .query(async ({ input }) => {
      const sb = getSB();
      const offset = (input.page - 1) * input.limit;

      let query = sb.from("products").select("*", { count: "exact" }) as any;
      if (input.search) query = query.ilike("name", `%${input.search}%`);
      if (input.categoryId) query = query.eq("category_id", input.categoryId);
      const { data: items, count: total } = await query
        .order("created_at", { ascending: false })
        .range(offset, offset + input.limit - 1);

      const { data: cats } = await sb.from("categories").select("id, name");
      const catMap: Record<number, string> = {};
      for (const c of cats ?? []) catMap[c.id] = c.name;

      const itemsWithStock = [];
      for (const item of items ?? []) {
        const { data: stock } = await sb.from("inventory").select("*").eq("product_id", item.id);
        const { data: variants } = await sb.from("product_variants").select("*").eq("product_id", item.id).order("created_at");

        const variantData = [];
        for (const v of variants ?? []) {
          const { data: vStock } = await sb.from("variant_inventory").select("*").eq("variant_id", v.id);
          variantData.push({
            id: v.id,
            colorName: v.color_name,
            colorHex: v.color_hex,
            yaoundeQty: (vStock ?? []).find((s: any) => s.store_id === 1)?.quantity ?? 0,
            kribiQty: (vStock ?? []).find((s: any) => s.store_id === 2)?.quantity ?? 0,
            totalQty: (vStock ?? []).reduce((s: number, r: any) => s + r.quantity, 0),
          });
        }

        const yaoundeQty = (stock ?? []).find((s: any) => s.store_id === 1)?.quantity ?? 0;
        const kribiQty = (stock ?? []).find((s: any) => s.store_id === 2)?.quantity ?? 0;

        itemsWithStock.push({
          id: item.id,
          name: item.name,
          categoryId: item.category_id,
          categoryName: catMap[item.category_id] ?? null,
          price: item.price,
          imageUrl: item.image_url,
          createdAt: item.created_at,
          yaoundeQty,
          kribiQty,
          totalQty: yaoundeQty + kribiQty,
          variants: variantData,
        });
      }

      return {
        items: itemsWithStock,
        total: total ?? 0,
        page: input.page,
        totalPages: Math.ceil((total ?? 0) / input.limit),
      };
    }),

  getById: authedQuery
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const sb = getSB();
      const { data: product } = await sb.from("products").select("*").eq("id", input.id).maybeSingle();
      if (!product) return null;

      const { data: cat } = await sb.from("categories").select("name").eq("id", product.category_id).maybeSingle();
      const { data: stock } = await sb.from("inventory").select("*").eq("product_id", input.id);

      return {
        id: product.id,
        name: product.name,
        categoryId: product.category_id,
        categoryName: cat?.name ?? null,
        price: product.price,
        imageUrl: product.image_url,
        createdAt: product.created_at,
        updatedAt: product.updated_at,
        yaoundeQty: (stock ?? []).find((s: any) => s.store_id === 1)?.quantity ?? 0,
        kribiQty: (stock ?? []).find((s: any) => s.store_id === 2)?.quantity ?? 0,
      };
    }),

  create: adminQuery
    .input(z.object({
      name: z.string().min(1).max(255),
      categoryId: z.number(),
      price: z.number().min(0),
      imageUrl: z.string().optional(),
      yaoundeStock: z.number().default(0),
      kribiStock: z.number().default(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: product } = await sb
        .from("products")
        .insert({ name: input.name, category_id: input.categoryId, price: input.price, image_url: input.imageUrl ?? null })
        .select("*")
        .single();

      if (!product) throw new Error("Failed to create product");

      await sb.from("inventory").insert([
        { product_id: product.id, store_id: 1, quantity: input.yaoundeStock },
        { product_id: product.id, store_id: 2, quantity: input.kribiStock },
      ]);

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "PRODUCT_CREATED",
        description: `Product "${input.name}" created`,
      });

      return {
        id: product.id,
        name: product.name,
        categoryId: product.category_id,
        price: product.price,
        imageUrl: product.image_url,
        createdAt: product.created_at,
        updatedAt: product.updated_at,
      };
    }),

  update: adminQuery
    .input(z.object({
      id: z.number(),
      name: z.string().min(1).optional(),
      categoryId: z.number().optional(),
      price: z.number().min(0).optional(),
      imageUrl: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { id, name, categoryId, price, imageUrl } = input;
      const updateData: Record<string, unknown> = {};
      if (name !== undefined) updateData.name = name;
      if (categoryId !== undefined) updateData.category_id = categoryId;
      if (price !== undefined) updateData.price = price;
      if (imageUrl !== undefined) updateData.image_url = imageUrl;

      const { data: updated } = await sb.from("products").update(updateData).eq("id", id).select("*").maybeSingle();

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "PRODUCT_UPDATED",
        description: `Product "${updated?.name}" updated`,
      });

      return updated ? {
        id: updated.id,
        name: updated.name,
        categoryId: updated.category_id,
        price: updated.price,
        imageUrl: updated.image_url,
        createdAt: updated.created_at,
        updatedAt: updated.updated_at,
      } : null;
    }),

  delete: adminQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { count: hasSales } = await sb
        .from("sale_items")
        .select("*", { count: "exact", head: true })
        .eq("product_id", input.id);

      if ((hasSales ?? 0) > 0) {
        throw new Error("Cannot delete product with existing sales");
      }

      const { data: product } = await sb.from("products").select("name").eq("id", input.id).maybeSingle();
      const { data: variants } = await sb.from("product_variants").select("id").eq("product_id", input.id);

      if (variants && variants.length > 0) {
        const variantIds = variants.map((v: any) => v.id);
        await sb.from("variant_inventory").delete().in("variant_id", variantIds);
        await sb.from("product_variants").delete().eq("product_id", input.id);
      }

      await sb.from("inventory").delete().eq("product_id", input.id);
      await sb.from("products").delete().eq("id", input.id);

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "PRODUCT_DELETED",
        description: `Product "${product?.name}" deleted`,
      });

      return { success: true };
    }),
});
