import { z } from "zod";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";
import { check, fetchIn, requireStore, rpc } from "./lib/helpers";
import { listProducts, variantLabel } from "./product-router";

export const inventoryRouter = createRouter({
  /** Stock of every article/variant per location. */
  list: authedQuery
    .input(z.object({
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(100).default(30),
      search: z.string().optional(),
      categoryId: z.number().optional(),
      storeId: z.number().optional(),
      lowStock: z.boolean().default(false),
      inStockAt: z.number().optional(),
    }))
    .query(async ({ ctx, input }) =>
      listProducts(getSB(), { ...input, includeArchived: false, sort: "name" }, ctx.employee.role === "ADMIN")),

  /** Physical count correction: set the real quantity of one variant at one location. */
  adjust: adminQuery
    .input(z.object({
      variantId: z.number(),
      storeId: z.number(),
      quantity: z.number().int().min(0).max(1000000),
      reason: z.string().trim().min(3, "Give a reason").max(200),
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const store = await requireStore(sb, input.storeId);
      const r = await rpc<{ previous: number; quantity: number; delta: number }>(sb, "adjust_stock", {
        p_actor: ctx.employee.id, p_variant: input.variantId, p_store: input.storeId,
        p_quantity: input.quantity, p_note: input.reason,
      });

      const { data: v } = await sb.from("product_variants").select("sku").eq("id", input.variantId).maybeSingle();
      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "STOCK_UPDATE",
        description: `Stock correction ${v?.sku} at ${store.name}: ${r.previous} → ${r.quantity} (${input.reason})`,
        storeId: input.storeId,
      });
      return r;
    }),

  /** Stock history ledger. */
  movements: adminQuery
    .input(z.object({
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(100).default(50),
      productId: z.number().optional(),
      variantId: z.number().optional(),
      storeId: z.number().optional(),
      kind: z.string().optional(),
      startDate: z.date().optional(),
      endDate: z.date().optional(),
    }))
    .query(async ({ input }) => {
      const sb = getSB();
      const offset = (input.page - 1) * input.limit;
      let q = sb.from("stock_movements").select("*", { count: "exact" }) as any;
      if (input.productId) q = q.eq("product_id", input.productId);
      if (input.variantId) q = q.eq("variant_id", input.variantId);
      if (input.storeId) q = q.eq("store_id", input.storeId);
      if (input.kind) q = q.eq("kind", input.kind);
      if (input.startDate) q = q.gte("created_at", input.startDate.toISOString());
      if (input.endDate) q = q.lt("created_at", input.endDate.toISOString());
      const res = check(await q.order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(offset, offset + input.limit - 1), "Stock history");
      const rows: any[] = res.data ?? [];

      const prods = await fetchIn<any>(sb, "products", "id, name, reference", "id", rows.map((r) => r.product_id));
      const vars = await fetchIn<any>(sb, "product_variants", "id, sku, color_name, size", "id", rows.map((r) => r.variant_id));
      const stores = await fetchIn<any>(sb, "stores", "id, name", "id", rows.map((r) => r.store_id));
      const actors = await fetchIn<any>(sb, "employees", "id, name", "id", rows.map((r) => r.actor_id).filter(Boolean));
      const m = <T,>(list: T[]) => Object.fromEntries(list.map((x: any) => [x.id, x])) as Record<number, any>;
      const P = m(prods), V = m(vars), S = m(stores), A = m(actors);

      return {
        items: rows.map((r) => ({
          id: r.id as number,
          createdAt: r.created_at as string,
          kind: r.kind as string,
          delta: r.delta as number,
          balanceAfter: r.balance_after as number,
          note: (r.note ?? null) as string | null,
          productId: r.product_id as number,
          productName: (P[r.product_id]?.name ?? "—") as string,
          reference: (P[r.product_id]?.reference ?? null) as string | null,
          sku: (V[r.variant_id]?.sku ?? null) as string | null,
          variantLabel: V[r.variant_id] ? variantLabel(V[r.variant_id]) : null,
          storeName: (S[r.store_id]?.name ?? "—") as string,
          actorName: (A[r.actor_id]?.name ?? null) as string | null,
        })),
        total: (res.count ?? 0) as number,
        page: input.page,
        totalPages: Math.max(1, Math.ceil((res.count ?? 0) / input.limit)),
      };
    }),
});
