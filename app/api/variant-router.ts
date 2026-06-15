import { z } from "zod";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";
import type { SupabaseClient } from "@supabase/supabase-js";

export const variantRouter = createRouter({
  list: authedQuery
    .input(z.object({ productId: z.number() }))
    .query(async ({ input }) => {
      const sb = getSB();
      const { data: variants } = await sb
        .from("product_variants")
        .select("*")
        .eq("product_id", input.productId)
        .order("created_at");

      const result = [];
      for (const v of variants ?? []) {
        const { data: stock } = await sb.from("variant_inventory").select("*").eq("variant_id", v.id);
        const yaoundeQty = (stock ?? []).find((s: any) => s.store_id === 1)?.quantity ?? 0;
        const kribiQty = (stock ?? []).find((s: any) => s.store_id === 2)?.quantity ?? 0;
        result.push({
          id: v.id,
          productId: v.product_id,
          colorName: v.color_name,
          colorHex: v.color_hex,
          createdAt: v.created_at,
          yaoundeQty,
          kribiQty,
          totalQty: yaoundeQty + kribiQty,
        });
      }
      return result;
    }),

  upsert: adminQuery
    .input(z.object({
      id: z.number().optional(),
      productId: z.number(),
      colorName: z.string().min(1).max(60),
      colorHex: z.string().default("#888888"),
      yaoundeQty: z.number().min(0).default(0),
      kribiQty: z.number().min(0).default(0),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      let variantId: number;

      if (input.id) {
        await sb.from("product_variants")
          .update({ color_name: input.colorName, color_hex: input.colorHex })
          .eq("id", input.id);
        variantId = input.id;
      } else {
        const { data } = await sb.from("product_variants")
          .insert({ product_id: input.productId, color_name: input.colorName, color_hex: input.colorHex })
          .select("id")
          .single();
        variantId = data!.id;
      }

      // Upsert variant inventory for store 1 (Yaoundé)
      const { data: e1 } = await sb.from("variant_inventory").select("id")
        .eq("variant_id", variantId).eq("store_id", 1).maybeSingle();
      if (e1) {
        await sb.from("variant_inventory").update({ quantity: input.yaoundeQty })
          .eq("variant_id", variantId).eq("store_id", 1);
      } else {
        await sb.from("variant_inventory").insert({ variant_id: variantId, store_id: 1, quantity: input.yaoundeQty });
      }

      // Upsert variant inventory for store 2 (Kribi)
      const { data: e2 } = await sb.from("variant_inventory").select("id")
        .eq("variant_id", variantId).eq("store_id", 2).maybeSingle();
      if (e2) {
        await sb.from("variant_inventory").update({ quantity: input.kribiQty })
          .eq("variant_id", variantId).eq("store_id", 2);
      } else {
        await sb.from("variant_inventory").insert({ variant_id: variantId, store_id: 2, quantity: input.kribiQty });
      }

      await syncBaseInventory(sb, input.productId);

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: input.id ? "VARIANT_UPDATED" : "VARIANT_CREATED",
        description: `Color "${input.colorName}" ${input.id ? "updated" : "added"} for product #${input.productId}`,
      });

      return { success: true, variantId };
    }),

  delete: adminQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: variant } = await sb.from("product_variants").select("*").eq("id", input.id).maybeSingle();

      await sb.from("variant_inventory").delete().eq("variant_id", input.id);
      await sb.from("product_variants").delete().eq("id", input.id);

      if (variant) {
        await syncBaseInventory(sb, variant.product_id);
      }

      await logAction({
        actorId: ctx.employee.id,
        actorName: ctx.employee.name,
        actorRole: ctx.employee.role,
        action: "VARIANT_DELETED",
        description: `Color "${variant?.color_name}" deleted`,
      });

      return { success: true };
    }),
});

async function syncBaseInventory(sb: SupabaseClient, productId: number) {
  const { data: variants } = await sb.from("product_variants").select("id").eq("product_id", productId);
  if (!variants || variants.length === 0) return;
  const variantIds = variants.map((v: any) => v.id);

  for (const storeId of [1, 2]) {
    const { data: allStock } = await sb.from("variant_inventory").select("quantity")
      .in("variant_id", variantIds).eq("store_id", storeId);
    const total = (allStock ?? []).reduce((s: number, r: any) => s + r.quantity, 0);

    const { data: existing } = await sb.from("inventory").select("id")
      .eq("product_id", productId).eq("store_id", storeId).maybeSingle();

    if (existing) {
      await sb.from("inventory").update({ quantity: total }).eq("product_id", productId).eq("store_id", storeId);
    } else {
      await sb.from("inventory").insert({ product_id: productId, store_id: storeId, quantity: total });
    }
  }
}
