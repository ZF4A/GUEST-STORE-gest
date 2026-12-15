import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createRouter, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";
import { check } from "./lib/helpers";

const fields = {
  colorName: z.string().trim().max(60).optional().nullable(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().nullable(),
  size: z.string().trim().max(20).optional().nullable(),
  sku: z.string().trim().max(60).optional().nullable(),
  barcode: z.string().trim().max(60).optional().nullable(),
  price: z.number().int().min(0).optional().nullable(),
};

const norm = (s?: string | null) => (s ?? "").trim().toLowerCase();

async function assertUnique(sb: any, productId: number, colorName?: string | null, size?: string | null, exceptId?: number) {
  const { data } = await sb.from("product_variants").select("id, color_name, size").eq("product_id", productId);
  const clash = (data ?? []).find((v: any) =>
    v.id !== exceptId && norm(v.color_name) === norm(colorName) && norm(v.size) === norm(size));
  if (clash) throw new TRPCError({ code: "CONFLICT", message: "This colour/size already exists for this article" });
}

function codeError(err: { code?: string; message: string }) {
  return new TRPCError({
    code: err.code === "23505" ? "CONFLICT" : "INTERNAL_SERVER_ERROR",
    message: err.code === "23505" ? "This SKU or barcode is already used" : err.message,
  });
}

const label = (c?: string | null, s?: string | null) => [c, s].filter(Boolean).join(" / ") || "standard";

export const variantRouter = createRouter({
  add: adminQuery
    .input(z.object({ productId: z.number(), ...fields }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      await assertUnique(sb, input.productId, input.colorName, input.size);
      const { data, error } = await sb.from("product_variants").insert({
        product_id: input.productId,
        color_name: input.colorName || null,
        color_hex: input.colorName ? (input.colorHex || "#888888") : null,
        size: input.size || null,
        sku: input.sku || null,
        barcode: input.barcode || null,
        price: input.price ?? null,
      }).select("id, sku").single();
      if (error) throw codeError(error);

      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "VARIANT_CREATED",
        description: `Variant ${data.sku} (${label(input.colorName, input.size)}) added to article #${input.productId}`,
      });
      return { id: data.id as number };
    }),

  update: adminQuery
    .input(z.object({ id: z.number(), ...fields }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: v } = await sb.from("product_variants").select("*").eq("id", input.id).maybeSingle();
      if (!v) throw new TRPCError({ code: "NOT_FOUND", message: "Variant not found" });

      const colorName = input.colorName !== undefined ? input.colorName : v.color_name;
      const size = input.size !== undefined ? input.size : v.size;
      await assertUnique(sb, v.product_id, colorName, size, v.id);

      const upd: Record<string, unknown> = {};
      if (input.colorName !== undefined) upd.color_name = input.colorName || null;
      if (input.colorHex !== undefined || input.colorName !== undefined) {
        upd.color_hex = colorName ? (input.colorHex ?? v.color_hex ?? "#888888") : null;
      }
      if (input.size !== undefined) upd.size = input.size || null;
      if (input.sku !== undefined && input.sku) upd.sku = input.sku;
      if (input.barcode !== undefined) upd.barcode = input.barcode || null;
      if (input.price !== undefined) upd.price = input.price;

      const { error } = await sb.from("product_variants").update(upd).eq("id", input.id);
      if (error) throw codeError(error);

      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "VARIANT_UPDATED",
        description: `Variant ${v.sku} (${label(colorName, size)}) updated` +
          (input.price !== undefined && input.price !== v.price ? ` — price ${input.price == null ? "= article price" : `${input.price / 100} FCFA`}` : ""),
      });
      return { success: true };
    }),

  setActive: adminQuery
    .input(z.object({ id: z.number(), isActive: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: v } = await sb.from("product_variants").select("sku").eq("id", input.id).maybeSingle();
      if (!v) throw new TRPCError({ code: "NOT_FOUND", message: "Variant not found" });
      check(await sb.from("product_variants").update({ is_active: input.isActive ? 1 : 0 }).eq("id", input.id), "Variant");
      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "VARIANT_UPDATED", description: `Variant ${v.sku} ${input.isActive ? "restored" : "archived"}`,
      });
      return { success: true };
    }),

  /** Only when never moved or sold; otherwise archive. */
  delete: adminQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: v } = await sb.from("product_variants").select("*").eq("id", input.id).maybeSingle();
      if (!v) throw new TRPCError({ code: "NOT_FOUND", message: "Variant not found" });

      const { count: siblings } = await sb.from("product_variants").select("id", { count: "exact", head: true }).eq("product_id", v.product_id);
      if ((siblings ?? 0) <= 1) throw new TRPCError({ code: "BAD_REQUEST", message: "An article needs at least one variant" });

      const { count: moved } = await sb.from("stock_movements").select("id", { count: "exact", head: true }).eq("variant_id", input.id);
      const { count: sold } = await sb.from("sale_items").select("id", { count: "exact", head: true }).eq("variant_id", input.id);
      if ((moved ?? 0) > 0 || (sold ?? 0) > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This variant has stock history. Archive it instead." });
      }

      check(await sb.from("variant_inventory").delete().eq("variant_id", input.id), "Stock");
      check(await sb.from("product_variants").delete().eq("id", input.id), "Variant");

      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "VARIANT_DELETED", description: `Variant ${v.sku} (${label(v.color_name, v.size)}) deleted`,
      });
      return { success: true };
    }),
});
