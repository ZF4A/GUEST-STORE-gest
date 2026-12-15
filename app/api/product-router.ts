import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";
import {
  check, fetchAll, fetchIn, getStores, likePattern, LOW_STOCK_THRESHOLD, rpc,
} from "./lib/helpers";

export const SIZE_TYPES = ["NONE", "SHOE", "KIDS_SHOE", "CLOTHING", "HAT", "RING", "CUSTOM"] as const;

export type VariantOut = {
  id: number;
  productId: number;
  colorName: string | null;
  colorHex: string | null;
  size: string | null;
  label: string | null;          // "Rouge / 39" — null for a standard (single) variant
  sku: string;
  barcode: string | null;
  priceOverride: number | null;
  price: number;                 // effective selling price
  isActive: boolean;
  stock: Record<number, number>; // storeId → quantity
  total: number;
};

export const variantLabel = (v: { color_name?: string | null; size?: string | null }) =>
  [v.color_name, v.size].filter((x) => x && String(x).trim()).join(" / ") || null;

/** Variants + stock per location for many articles, in a few queries. */
export async function loadCatalog(sb: any, products: any[]) {
  const ids = products.map((p) => p.id);
  const priceOf: Record<number, number> = {};
  for (const p of products) priceOf[p.id] = p.price;

  const variants = await fetchIn<any>(sb, "product_variants", "*", "product_id", ids);
  const vInv = await fetchIn<any>(sb, "variant_inventory", "variant_id, store_id, quantity", "variant_id", variants.map((v) => v.id));

  const vStock: Record<number, Record<number, number>> = {};
  for (const r of vInv) (vStock[r.variant_id] ??= {})[r.store_id] = r.quantity;

  const byProduct: Record<number, VariantOut[]> = {};
  const productStock: Record<number, Record<number, number>> = {};
  variants
    .sort((a, b) => a.id - b.id)
    .forEach((v) => {
      const stock = vStock[v.id] ?? {};
      const total = Object.values(stock).reduce((s, q) => s + q, 0);
      (byProduct[v.product_id] ??= []).push({
        id: v.id,
        productId: v.product_id,
        colorName: v.color_name ?? null,
        colorHex: v.color_hex ?? null,
        size: v.size ?? null,
        label: variantLabel(v),
        sku: v.sku ?? String(v.id),
        barcode: v.barcode ?? null,
        priceOverride: v.price ?? null,
        price: v.price ?? priceOf[v.product_id] ?? 0,
        isActive: (v.is_active ?? 1) === 1,
        stock,
        total,
      });
      const ps = (productStock[v.product_id] ??= {});
      for (const [sid, q] of Object.entries(stock)) ps[Number(sid)] = (ps[Number(sid)] ?? 0) + q;
    });

  return { variantsByProduct: byProduct, productStock };
}

/** Shape one article for the client. Purchase price is only for the admin. */
export function shapeProduct(p: any, catMap: Record<number, string>, cat: Awaited<ReturnType<typeof loadCatalog>>, isAdmin: boolean) {
  const stock = cat.productStock[p.id] ?? {};
  return {
    id: p.id as number,
    reference: (p.reference ?? `GS-${p.id}`) as string,
    name: p.name as string,
    brand: (p.brand ?? null) as string | null,
    description: (p.description ?? null) as string | null,
    categoryId: p.category_id as number,
    categoryName: (catMap[p.category_id] ?? null) as string | null,
    price: p.price as number,
    costPrice: isAdmin ? ((p.cost_price ?? null) as number | null) : null,
    sizeType: (p.size_type ?? "NONE") as (typeof SIZE_TYPES)[number],
    imageUrl: (p.image_url ?? null) as string | null,
    isActive: (p.is_active ?? 1) === 1,
    createdAt: p.created_at as string,
    stock,
    total: Object.values(stock).reduce((s, q) => s + q, 0),
    variants: cat.variantsByProduct[p.id] ?? [],
  };
}

const listInput = z.object({
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(100).default(24),
  search: z.string().optional(),
  categoryId: z.number().optional(),
  includeArchived: z.boolean().default(false),
  /** Only articles with stock at this location. */
  inStockAt: z.number().optional(),
  /** Only articles at or below the low-stock threshold (at `storeId`, or in total). */
  lowStock: z.boolean().default(false),
  storeId: z.number().optional(),
  sort: z.enum(["recent", "name"]).default("recent"),
});

/** Shared by the catalogue, the selling screen and the stock screen. */
export async function listProducts(sb: any, input: z.infer<typeof listInput>, isAdmin: boolean) {
  // 1. Candidate ids (cheap columns only).
  let searchIds: number[] | null = null;
  const q = input.search?.trim();
  if (q) {
    const p = likePattern(q);
    const byText = await fetchAll<any>(() =>
      sb.from("products").select("id").or(`name.ilike.${p},reference.ilike.${p},brand.ilike.${p}`).order("id"));
    const byCode = await fetchAll<any>(() =>
      sb.from("product_variants").select("product_id").or(`sku.ilike.${p},barcode.ilike.${p}`).order("id"));
    searchIds = [...new Set([...byText.map((r) => r.id), ...byCode.map((r) => r.product_id)])];
    if (searchIds.length === 0) return { items: [], total: 0, page: input.page, totalPages: 1 };
  }

  const base = await fetchAll<any>(() => {
    let query = sb.from("products").select("id, name, created_at, is_active, category_id") as any;
    if (input.categoryId) query = query.eq("category_id", input.categoryId);
    if (!input.includeArchived || !isAdmin) query = query.eq("is_active", 1);
    return query.order("id");
  });
  let rows = searchIds ? base.filter((r) => searchIds!.includes(r.id)) : base;

  // 2. Stock-based filters.
  if (input.inStockAt || input.lowStock) {
    const inv = await fetchIn<any>(sb, "inventory", "product_id, store_id, quantity", "product_id", rows.map((r) => r.id));
    const qty: Record<number, number> = {};
    for (const r of inv) {
      if (input.storeId || input.inStockAt) {
        if (r.store_id === (input.inStockAt ?? input.storeId)) qty[r.product_id] = r.quantity;
      } else {
        qty[r.product_id] = (qty[r.product_id] ?? 0) + r.quantity;
      }
    }
    if (input.inStockAt) rows = rows.filter((r) => (qty[r.id] ?? 0) > 0);
    if (input.lowStock) rows = rows.filter((r) => (qty[r.id] ?? 0) <= LOW_STOCK_THRESHOLD);
  }

  rows.sort(input.sort === "name"
    ? (a, b) => String(a.name).localeCompare(String(b.name), "fr")
    : (a, b) => String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id);

  // 3. Page.
  const total = rows.length;
  const pageIds = rows.slice((input.page - 1) * input.limit, input.page * input.limit).map((r) => r.id);
  const full = await fetchIn<any>(sb, "products", "*", "id", pageIds);
  const order: Record<number, number> = {};
  pageIds.forEach((id, i) => (order[id] = i));
  full.sort((a, b) => order[a.id] - order[b.id]);

  const cats = await fetchIn<any>(sb, "categories", "id, name", "id", full.map((p) => p.category_id));
  const catMap: Record<number, string> = {};
  for (const c of cats) catMap[c.id] = c.name;
  const catalog = await loadCatalog(sb, full);

  return {
    items: full.map((p) => shapeProduct(p, catMap, catalog, isAdmin)),
    total,
    page: input.page,
    totalPages: Math.max(1, Math.ceil(total / input.limit)),
  };
}

const variantInput = z.object({
  colorName: z.string().trim().max(60).optional().nullable(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().nullable(),
  size: z.string().trim().max(20).optional().nullable(),
  sku: z.string().trim().max(60).optional().nullable(),
  barcode: z.string().trim().max(60).optional().nullable(),
  price: z.number().int().min(0).optional().nullable(),
  quantity: z.number().int().min(0).max(100000).default(0),
});

const variantKey = (v: { colorName?: string | null; size?: string | null }) =>
  `${(v.colorName ?? "").trim().toLowerCase()}|${(v.size ?? "").trim().toLowerCase()}`;

const productFields = {
  name: z.string().trim().min(1).max(255),
  reference: z.string().trim().max(40).optional().nullable(),
  categoryId: z.number(),
  brand: z.string().trim().max(80).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  price: z.number().int().min(0),
  costPrice: z.number().int().min(0).optional().nullable(),
  imageUrl: z.string().optional().nullable(),
  sizeType: z.enum(SIZE_TYPES).default("NONE"),
};

export const productRouter = createRouter({
  list: authedQuery.input(listInput).query(async ({ ctx, input }) =>
    listProducts(getSB(), input, ctx.employee.role === "ADMIN")),

  getById: authedQuery
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: p } = await sb.from("products").select("*").eq("id", input.id).maybeSingle();
      if (!p) return null;
      const { data: cat } = await sb.from("categories").select("id, name").eq("id", p.category_id).maybeSingle();
      const catalog = await loadCatalog(sb, [p]);
      return shapeProduct(p, cat ? { [cat.id]: cat.name } : {}, catalog, ctx.employee.role === "ADMIN");
    }),

  /** Register a new article with all its variants, optionally receiving initial stock. */
  create: adminQuery
    .input(z.object({
      ...productFields,
      variants: z.array(variantInput).max(300).default([]),
      receiveAtStoreId: z.number().optional(),
      supplier: z.string().trim().max(120).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();

      const variants = input.variants.length > 0 ? input.variants : [{ quantity: 0 } as z.infer<typeof variantInput>];
      const keys = variants.map(variantKey);
      if (new Set(keys).size !== keys.length) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Two variants have the same colour and size" });
      }

      const { data: product } = check(
        await sb.from("products").insert({
          name: input.name,
          reference: input.reference || null,
          category_id: input.categoryId,
          brand: input.brand || null,
          description: input.description || null,
          price: input.price,
          cost_price: input.costPrice ?? null,
          image_url: input.imageUrl || null,
          size_type: input.sizeType,
        }).select("*").single(),
        "Article (reference)",
      );

      const vRes = await sb.from("product_variants").insert(
        variants.map((v) => ({
          product_id: product.id,
          color_name: v.colorName || null,
          color_hex: v.colorName ? (v.colorHex || "#888888") : null,
          size: v.size || null,
          sku: v.sku || null,
          barcode: v.barcode || null,
          price: v.price ?? null,
        })),
      ).select("id, color_name, size");
      if (vRes.error) {
        await sb.from("products").delete().eq("id", product.id); // roll back
        throw new TRPCError({
          code: vRes.error.code === "23505" ? "CONFLICT" : "INTERNAL_SERVER_ERROR",
          message: vRes.error.code === "23505" ? "A SKU or barcode is already used by another article" : vRes.error.message,
        });
      }

      // Initial stock = an arrival at the warehouse (or the chosen location).
      let receiptCode: string | null = null;
      const created: any[] = vRes.data ?? [];
      const items = variants
        .map((v) => {
          const match = created.find((c) => variantKey({ colorName: c.color_name, size: c.size }) === variantKey(v));
          return match && v.quantity > 0 ? { variantId: match.id, quantity: v.quantity, unitCost: input.costPrice ?? null } : null;
        })
        .filter(Boolean);
      if (items.length > 0) {
        const stores = await getStores(sb);
        const target = input.receiveAtStoreId
          ? stores.find((s) => s.id === input.receiveAtStoreId)
          : stores.find((s) => s.kind === "WAREHOUSE");
        if (!target) throw new TRPCError({ code: "BAD_REQUEST", message: "No warehouse found: run migration 0002" });
        const r = await rpc<{ code: string }>(sb, "create_receipt", {
          p_actor: ctx.employee.id, p_store: target.id, p_supplier: input.supplier ?? null,
          p_note: `Initial stock — ${product.reference}`, p_items: items,
        });
        receiptCode = r.code;
      }

      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "PRODUCT_CREATED",
        description: `Article ${product.reference} "${input.name}" registered with ${variants.length} variant(s)` +
          (receiptCode ? ` — arrival ${receiptCode}` : ""),
      });

      return { id: product.id as number, reference: product.reference as string, receiptCode };
    }),

  update: adminQuery
    .input(z.object({
      id: z.number(),
      name: productFields.name.optional(),
      reference: z.string().trim().min(1).max(40).optional(),
      categoryId: z.number().optional(),
      brand: productFields.brand,
      description: productFields.description,
      price: z.number().int().min(0).optional(),
      costPrice: productFields.costPrice,
      imageUrl: productFields.imageUrl,
      sizeType: z.enum(SIZE_TYPES).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: before } = await sb.from("products").select("*").eq("id", input.id).maybeSingle();
      if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Article not found" });

      const upd: Record<string, unknown> = {};
      if (input.name !== undefined) upd.name = input.name;
      if (input.reference !== undefined) upd.reference = input.reference;
      if (input.categoryId !== undefined) upd.category_id = input.categoryId;
      if (input.brand !== undefined) upd.brand = input.brand || null;
      if (input.description !== undefined) upd.description = input.description || null;
      if (input.price !== undefined) upd.price = input.price;
      if (input.costPrice !== undefined) upd.cost_price = input.costPrice;
      if (input.imageUrl !== undefined) upd.image_url = input.imageUrl || null;
      if (input.sizeType !== undefined) upd.size_type = input.sizeType;

      check(await sb.from("products").update(upd).eq("id", input.id), "Article (reference)");

      const changes: string[] = [];
      if (input.price !== undefined && input.price !== before.price) changes.push(`price ${before.price / 100} → ${input.price / 100} FCFA`);
      if (input.costPrice !== undefined && input.costPrice !== before.cost_price) changes.push("purchase price changed");
      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "PRODUCT_UPDATED",
        description: `Article ${before.reference ?? before.id} "${input.name ?? before.name}" updated${changes.length ? ` (${changes.join(", ")})` : ""}`,
      });
      return { success: true };
    }),

  /** Archive = hidden from selling screens, history kept. */
  setActive: adminQuery
    .input(z.object({ id: z.number(), isActive: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: p } = await sb.from("products").select("name, reference").eq("id", input.id).maybeSingle();
      if (!p) throw new TRPCError({ code: "NOT_FOUND", message: "Article not found" });
      check(await sb.from("products").update({ is_active: input.isActive ? 1 : 0 }).eq("id", input.id), "Article");
      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "PRODUCT_UPDATED",
        description: `Article ${p.reference} "${p.name}" ${input.isActive ? "restored" : "archived"}`,
      });
      return { success: true };
    }),

  /** Only for articles never moved or sold (e.g. a typing mistake). Otherwise archive. */
  delete: adminQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { count: sold } = await sb.from("sale_items").select("id", { count: "exact", head: true }).eq("product_id", input.id);
      const { count: moved } = await sb.from("stock_movements").select("id", { count: "exact", head: true }).eq("product_id", input.id);
      if ((sold ?? 0) > 0 || (moved ?? 0) > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This article has stock history. Archive it instead of deleting." });
      }

      const { data: p } = await sb.from("products").select("name, reference").eq("id", input.id).maybeSingle();
      const { data: variants } = await sb.from("product_variants").select("id").eq("product_id", input.id);
      const vIds = (variants ?? []).map((v: any) => v.id);
      if (vIds.length) check(await sb.from("variant_inventory").delete().in("variant_id", vIds), "Stock");
      check(await sb.from("product_variants").delete().eq("product_id", input.id), "Variants");
      check(await sb.from("inventory").delete().eq("product_id", input.id), "Stock");
      check(await sb.from("products").delete().eq("id", input.id), "Article");

      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "PRODUCT_DELETED", description: `Article ${p?.reference} "${p?.name}" deleted`,
      });
      return { success: true };
    }),
});
