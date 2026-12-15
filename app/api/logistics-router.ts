import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createRouter, authedQuery, adminQuery } from "./middleware";
import { getSB } from "./queries/connection";
import { logAction } from "./queries/audit";
import { check, fetchIn, getStores, requireStore, rpc } from "./lib/helpers";
import { variantLabel } from "./product-router";

type Line = { variantId: number; productId: number; productName: string; reference: string | null; sku: string | null; label: string | null; quantity: number; unitCost?: number | null };

async function loadLines(sb: any, table: string, fk: string, ids: number[]): Promise<Record<number, Line[]>> {
  const rows = await fetchIn<any>(sb, table, "*", fk, ids);
  const prods = await fetchIn<any>(sb, "products", "id, name, reference", "id", rows.map((r) => r.product_id));
  const vars = await fetchIn<any>(sb, "product_variants", "id, sku, color_name, size", "id", rows.map((r) => r.variant_id));
  const P: Record<number, any> = Object.fromEntries(prods.map((p) => [p.id, p]));
  const V: Record<number, any> = Object.fromEntries(vars.map((v) => [v.id, v]));
  const out: Record<number, Line[]> = {};
  for (const r of rows.sort((a, b) => a.id - b.id)) {
    (out[r[fk]] ??= []).push({
      variantId: r.variant_id,
      productId: r.product_id,
      productName: P[r.product_id]?.name ?? "—",
      reference: P[r.product_id]?.reference ?? null,
      sku: V[r.variant_id]?.sku ?? null,
      label: V[r.variant_id] ? variantLabel(V[r.variant_id]) : null,
      quantity: r.quantity,
      unitCost: r.unit_cost ?? null,
    });
  }
  return out;
}

async function names(sb: any, ids: number[]) {
  const emps = await fetchIn<any>(sb, "employees", "id, name", "id", ids.filter(Boolean));
  return Object.fromEntries(emps.map((e) => [e.id, e.name])) as Record<number, string>;
}

const items = z.array(z.object({
  variantId: z.number().int(),
  quantity: z.number().int().min(1).max(100000),
  unitCost: z.number().int().min(0).optional().nullable(),
})).min(1).max(500);

export const logisticsRouter = createRouter({
  // ── Arrivals (supplier deliveries) ────────────────────────────────────────
  createReceipt: adminQuery
    .input(z.object({
      storeId: z.number(),
      supplier: z.string().trim().max(120).optional(),
      note: z.string().trim().max(300).optional(),
      items,
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const store = await requireStore(sb, input.storeId);
      const r = await rpc<{ id: number; code: string; units: number }>(sb, "create_receipt", {
        p_actor: ctx.employee.id, p_store: input.storeId, p_supplier: input.supplier ?? null,
        p_note: input.note ?? null, p_items: input.items,
      });
      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "STOCK_RECEIPT",
        description: `Arrival ${r.code} at ${store.name}: ${r.units} unit(s)${input.supplier ? ` from ${input.supplier}` : ""}`,
        storeId: input.storeId,
      });
      return r;
    }),

  receipts: adminQuery
    .input(z.object({ page: z.number().int().min(1).default(1), limit: z.number().int().min(1).max(50).default(20) }))
    .query(async ({ input }) => {
      const sb = getSB();
      const offset = (input.page - 1) * input.limit;
      const res = check(await sb.from("stock_receipts").select("*", { count: "exact" })
        .order("created_at", { ascending: false }).range(offset, offset + input.limit - 1), "Arrivals");
      const rows: any[] = res.data ?? [];
      const stores = await getStores(sb);
      const lines = await loadLines(sb, "stock_receipt_items", "receipt_id", rows.map((r) => r.id));
      const who = await names(sb, rows.map((r) => r.created_by));
      return {
        items: rows.map((r) => ({
          id: r.id as number,
          code: r.code as string,
          storeName: stores.find((s) => s.id === r.store_id)?.name ?? "—",
          supplier: (r.supplier ?? null) as string | null,
          note: (r.note ?? null) as string | null,
          createdAt: r.created_at as string,
          createdBy: who[r.created_by] ?? null,
          lines: lines[r.id] ?? [],
        })),
        total: (res.count ?? 0) as number,
        page: input.page,
        totalPages: Math.max(1, Math.ceil((res.count ?? 0) / input.limit)),
      };
    }),

  // ── Transfers (warehouse → shop, shop → shop) ─────────────────────────────
  createTransfer: adminQuery
    .input(z.object({
      fromStoreId: z.number(),
      toStoreId: z.number(),
      note: z.string().trim().max(300).optional(),
      items,
    }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const from = await requireStore(sb, input.fromStoreId);
      const to = await requireStore(sb, input.toStoreId);
      const r = await rpc<{ id: number; code: string; units: number }>(sb, "create_transfer", {
        p_actor: ctx.employee.id, p_from: from.id, p_to: to.id, p_note: input.note ?? null,
        p_items: input.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      });
      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "TRANSFER_SENT",
        description: `Transfer ${r.code}: ${r.units} unit(s) ${from.name} → ${to.name}`,
        storeId: to.id,
      });
      return r;
    }),

  /** Admin sees all; an employee sees transfers to/from their shop. */
  transfers: authedQuery
    .input(z.object({
      page: z.number().int().min(1).default(1),
      limit: z.number().int().min(1).max(50).default(20),
      status: z.enum(["IN_TRANSIT", "RECEIVED", "CANCELLED"]).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const sb = getSB();
      const offset = (input.page - 1) * input.limit;
      let q = sb.from("stock_transfers").select("*", { count: "exact" }) as any;
      if (input.status) q = q.eq("status", input.status);
      if (ctx.employee.role !== "ADMIN") {
        const sid = ctx.employee.storeId ?? -1;
        q = q.or(`to_store_id.eq.${sid},from_store_id.eq.${sid}`);
      }
      const res = check(await q.order("created_at", { ascending: false }).range(offset, offset + input.limit - 1), "Transfers");
      const rows: any[] = res.data ?? [];
      const stores = await getStores(sb);
      const storeName = (id: number) => stores.find((s) => s.id === id)?.name ?? "—";
      const lines = await loadLines(sb, "stock_transfer_items", "transfer_id", rows.map((r) => r.id));
      const who = await names(sb, rows.flatMap((r) => [r.created_by, r.received_by, r.cancelled_by]));
      const isAdmin = ctx.employee.role === "ADMIN";

      return {
        items: rows.map((r) => ({
          id: r.id as number,
          code: r.code as string,
          status: r.status as "IN_TRANSIT" | "RECEIVED" | "CANCELLED",
          fromStoreId: r.from_store_id as number,
          toStoreId: r.to_store_id as number,
          fromName: storeName(r.from_store_id),
          toName: storeName(r.to_store_id),
          note: (r.note ?? null) as string | null,
          createdAt: r.created_at as string,
          createdBy: who[r.created_by] ?? null,
          receivedAt: (r.received_at ?? null) as string | null,
          receivedBy: who[r.received_by] ?? null,
          cancelledAt: (r.cancelled_at ?? null) as string | null,
          lines: (lines[r.id] ?? []).map(({ unitCost: _c, ...l }) => l),
          canReceive: r.status === "IN_TRANSIT" && (isAdmin || r.to_store_id === ctx.employee.storeId),
          canCancel: r.status === "IN_TRANSIT" && isAdmin,
        })),
        total: (res.count ?? 0) as number,
        page: input.page,
        totalPages: Math.max(1, Math.ceil((res.count ?? 0) / input.limit)),
      };
    }),

  /** Destination shop (or admin) confirms the goods arrived. */
  receiveTransfer: authedQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const { data: t } = await sb.from("stock_transfers").select("*").eq("id", input.id).maybeSingle();
      if (!t) throw new TRPCError({ code: "NOT_FOUND", message: "Transfer not found" });
      if (ctx.employee.role !== "ADMIN" && t.to_store_id !== ctx.employee.storeId) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the destination shop can confirm this transfer" });
      }
      const r = await rpc<{ code: string }>(sb, "receive_transfer", { p_actor: ctx.employee.id, p_transfer: input.id });
      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "TRANSFER_RECEIVED", description: `Transfer ${r.code} received by ${ctx.employee.name}`,
        storeId: t.to_store_id,
      });
      return { success: true };
    }),

  cancelTransfer: adminQuery
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const sb = getSB();
      const r = await rpc<{ code: string }>(sb, "cancel_transfer", { p_actor: ctx.employee.id, p_transfer: input.id });
      await logAction({
        actorId: ctx.employee.id, actorName: ctx.employee.name, actorRole: ctx.employee.role,
        action: "TRANSFER_CANCELLED", description: `Transfer ${r.code} cancelled — stock returned to origin`,
      });
      return { success: true };
    }),
});
